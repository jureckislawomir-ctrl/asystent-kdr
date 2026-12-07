"""Wspólne narzędzia testów ekranu (Playwright, Python).

Każdy test: `python3 tools/check_X.py URL [KATALOG_ZRZUTÓW]`.
Wypisuje „OK …” / „BŁĄD …”, na końcu „Wynik: a/b” i kończy się kodem 1, gdy cokolwiek nie przeszło.
"""
import os
import re
import sys
import time
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"
OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp/kdr-zrzuty"
os.makedirs(OUT, exist_ok=True)

CHROME = "/usr/bin/google-chrome" if os.path.exists("/usr/bin/google-chrome") else None
TABLET_UA = "Mozilla/5.0 (Linux; Android 16; SM-X306B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36"
SPOLEM = ["Sygnalizatory", "Poziom powietrza", "Oświetlenie", "Łączność", "Ekwipunek", "Meldunek o wejściu"]

_results = []


def ok(cond, msg):
    _results.append(bool(cond))
    print(("OK   " if cond else "BŁĄD ") + msg, flush=True)
    return bool(cond)


def wait_ok(fn, msg, timeout=5000):
    end = time.time() + timeout / 1000
    while time.time() < end:
        try:
            if fn():
                return ok(True, msg)
        except Exception:
            pass
        time.sleep(0.1)
    return ok(False, msg)


def finish():
    print(f"\nWynik: {sum(_results)}/{len(_results)}")
    sys.exit(0 if _results and all(_results) else 1)


def launch(p, *, w=1280, h=800, touch=True, args=None):
    b = p.chromium.launch(executable_path=CHROME, args=args or [])
    ctx = b.new_context(viewport={"width": w, "height": h}, has_touch=touch, is_mobile=touch,
                        device_scale_factor=1.5 if touch else 1, user_agent=TABLET_UA if touch else None)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    return b, ctx, page, errors


def fresh_odo(page):
    """Czysta baza i ekran ODO."""
    page.goto(URL + "#/odo")
    page.wait_for_timeout(500)
    page.evaluate("new Promise(r => { const q = indexedDB.deleteDatabase('asystent-kdr'); q.onsuccess = q.onerror = q.onblocked = () => r() })")
    page.evaluate("localStorage.clear()")
    page.reload()
    page.get_by_role("button", name="Nowa rota – WEJŚCIE").wait_for()


def dlg(page):
    return page.get_by_role("dialog").last


# ---------- ciśnienia (bez klawiatury: −50 / −10 / +10 / +50) ----------
def field_value(page, i=0):
    v = dlg(page).locator(f'[data-pressure-field="{i}"] [data-value]').get_attribute("data-value")
    return int(v) if v not in (None, "") else None


def set_pressure(page, i, target):
    """Ustawia pole i na wartość target przyciskami ±. Zwraca osiągniętą wartość (może być niższa przez limit)."""
    f = dlg(page).locator(f'[data-pressure-field="{i}"]')
    for _ in range(40):
        cur = field_value(page, i)
        d = target - cur
        if d == 0:
            break
        step = 50 if abs(d) >= 50 else 10
        if abs(d) < 10:
            raise ValueError(f"cel {target} nie jest osiągalny krokiem 10 od {cur}")
        label = f": {'+' if d > 0 else '-'}{step} bar"
        btn = f.get_by_role("button", name=re.compile(re.escape(label) + "$"))
        if btn.is_disabled():
            break
        btn.click()
    return field_value(page, i)


def set_pressures(page, values):
    for i, v in enumerate(values):
        set_pressure(page, i, v)


# ---------- karta roty ----------
def card(page, label):
    return page.locator(f'article[data-rota="{label}"]')


def card_vals(page, label):
    c = card(page, label)
    n, w = c.get_attribute("data-najnizsze"), c.get_attribute("data-wycofaj")
    return (int(n) if n else None, int(w) if w else None, c.get_attribute("data-stan"))


def new_rota(page, names, pressures, spolem=True):
    btn = page.get_by_role("button", name="Nowa rota – WEJŚCIE")
    (btn if btn.count() else page.get_by_role("button", name="Rota", exact=True)).click()
    d = dlg(page)
    d.get_by_placeholder("Ratownik 1").fill(names[0])
    d.get_by_placeholder("Ratownik 2").fill(names[1])
    if spolem:
        for w in SPOLEM:
            d.get_by_role("button", name=re.compile(w)).click()
    set_pressures(page, pressures)
    d.get_by_role("button", name=re.compile("^WEJŚCIE")).click()
    page.get_by_role("dialog").wait_for(state="detached", timeout=5000)


# brak przewijania: strona, przewijane elementy, karty i okna poza ekranem, przyciski poza szerokością
OVERFLOW = """() => {
  const vh = innerHeight, vw = innerWidth, bad = []
  if (document.documentElement.scrollHeight > vh + 1) bad.push('strona przewija się: ' + document.documentElement.scrollHeight + ' > ' + vh)
  if (document.documentElement.scrollWidth > vw + 1) bad.push('strona przewija się w poziomie: ' + document.documentElement.scrollWidth + ' > ' + vw)
  for (const el of document.querySelectorAll('main button, [role=dialog] button')) {
    const r = el.getBoundingClientRect()
    if (r.width > 0 && (r.right > vw + 1 || r.left < -1)) bad.push('przycisk poza ekranem: ' + (el.innerText.trim() || el.getAttribute('aria-label')))
  }
  for (const el of document.querySelectorAll('main *, [role=dialog] *')) {
    const s = getComputedStyle(el)
    if (/(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 1 && el.clientHeight > 0)
      bad.push('przewijany element: ' + (el.getAttribute('aria-label') || el.tagName) + ' ' + el.scrollHeight + '>' + el.clientHeight)
  }
  for (const el of document.querySelectorAll('article[data-rota], [role=dialog]')) {
    const r = el.getBoundingClientRect()
    if (r.bottom > vh + 1 || r.right > vw + 1) bad.push('poza ekranem: ' + (el.dataset.rota || el.getAttribute('aria-label') || 'okno'))
  }
  return bad
}"""


def no_scroll(page):
    return page.evaluate(OVERFLOW)


__all__ = ["OVERFLOW", "no_scroll", "sync_playwright", "CHROME", "re", "URL", "OUT", "SPOLEM", "ok", "wait_ok", "finish", "launch", "fresh_odo", "dlg",
           "field_value", "set_pressure", "set_pressures", "card", "card_vals", "new_rota"]

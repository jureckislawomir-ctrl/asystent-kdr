"""Jeden ekran bez przewijania (decyzja użytkownika 27.11): tablica ODO (3 roty + RA) i okna mieszczą się
na ekranie tabletu w poziomie i w pionie. Uruchom: python3 tools/check_fit.py URL [katalog_zrzutów]"""
from e2e_common import *

SIZES = [(1280, 800), (1280, 720), (1280, 680), (800, 1280), (800, 1180)]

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

with sync_playwright() as p:
    b, ctx, page, errors = launch(p)
    fresh_odo(page)
    page.get_by_role("button", name="Wyznacz rotę asekuracyjną").click()
    dlg(page).get_by_placeholder("Ratownik 1").fill("Adam")
    dlg(page).get_by_placeholder("Ratownik 2").fill("Ola")
    dlg(page).get_by_role("button", name="WYZNACZ RA").click()
    page.wait_for_timeout(300)
    for i, names in enumerate([["Michał", "Paweł"], ["Kuba", "Tomek"], ["Ewa", "Jan"]]):
        new_rota(page, names, [300, 290 - 10 * i])
    # Rota 2 z historią (PRACA + 2 kontrole) – okno KONTROLA z pełnymi „ostatnimi odczytami”
    card(page, "Rota 2").get_by_role("button", name="PRACA", exact=True).click()
    set_pressure(page, 0, 250); dlg(page).get_by_role("button", name="ZAPISZ PRACĘ", exact=True).click()
    for v in (230, 200):
        page.get_by_role("dialog").wait_for(state="detached")
        card(page, "Rota 2").get_by_role("button", name="KONTROLA").click()
        set_pressure(page, 0, v); dlg(page).get_by_role("button", name="ZAPISZ", exact=True).click()
    page.get_by_role("dialog").wait_for(state="detached")

    for w, h in SIZES:
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_timeout(300)
        bad = page.evaluate(OVERFLOW)
        ok(not bad, f"tablica {w}×{h} bez przewijania {bad}")
        page.screenshot(path=f"{OUT}/fit-board-{w}x{h}.png")
        for name, opener in [
            ("Nowa rota", lambda: page.get_by_role("button", name="Rota", exact=True).click()),
            ("KONTROLA", lambda: card(page, "Rota 1").get_by_role("button", name="KONTROLA").click()),
            ("PRACA", lambda: card(page, "Rota 1").get_by_role("button", name="PRACA", exact=True).click()),
            ("Wyjście", lambda: card(page, "Rota 1").get_by_role("button", name="Wyjście").click()),
            ("KONTROLA z 3 odczytami", lambda: card(page, "Rota 2").get_by_role("button", name="KONTROLA").click()),
        ]:
            opener()
            page.wait_for_timeout(200)
            bad = page.evaluate(OVERFLOW)
            ok(not bad, f"okno {name} {w}×{h} bez przewijania {bad}")
            dlg(page).get_by_role("button", name="Zamknij").click()
            page.get_by_role("dialog").wait_for(state="detached")

    ok(not errors, f"brak błędów JS {errors}")
    b.close()

finish()

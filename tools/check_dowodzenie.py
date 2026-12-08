"""Krok 4 (etap 1, 0.4.0) – Tablica dowodzenia: zastępy (naklejki QR), odcinki, przydział stuknięciem, poziom kierowania,
stan osobowy, decyzja KDR, dziennik, tryb ćwiczeń, trwałość, jeden ekran. Uruchom: python3 tools/check_dowodzenie.py URL [katalog]"""
import os
import subprocess
import tempfile
from e2e_common import *

SIZES = [(1280, 800), (1280, 720), (1280, 680), (800, 1280), (800, 1180)]
TMP = tempfile.mkdtemp(prefix="kdr-dow-")
STICKER = "KDR-ZASTEP-TEST-0001"
NAMES = ["GBA 1/1", "GCBA 2/1", "SCD 1", "SLRt 1", "GBA 2/1", "SH 25 D"]


def make_sticker_video():
    png = f"{TMP}/naklejka.png"
    subprocess.run(["node", "-e", f"require('qrcode').toFile('{png}', '{STICKER}', {{ width: 600, margin: 4 }}).catch(e => (console.error(e), process.exit(1)))"], check=True)
    out = f"{TMP}/kamera.y4m"
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-loop", "1", "-t", "3", "-i", png, "-vf",
                    "scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:white,setsar=1,fps=10,format=yuv420p", out], check=True)
    return out


def db_all(page, table):
    return page.evaluate("""(t) => new Promise((res, rej) => { const q = indexedDB.open('asystent-kdr'); q.onerror = rej; q.onsuccess = () => {
        const db = q.result
        if (!db.objectStoreNames.contains(t)) { db.close(); return res(null) }
        const r = db.transaction(t).objectStore(t).getAll(); r.onsuccess = () => { db.close(); res(r.result) }; r.onerror = rej } })""", table)


def fresh(page, hash_="#/dowodzenie"):
    page.goto(URL + "#/odo")
    page.wait_for_timeout(500)
    page.evaluate("new Promise(r => { const q = indexedDB.deleteDatabase('asystent-kdr'); q.onsuccess = q.onerror = q.onblocked = () => r() })")
    page.evaluate("localStorage.clear()")
    page.goto(URL + hash_)
    page.reload()
    page.get_by_role("button", name="Rozpocznij akcję").wait_for()


def zast(page, name=None):
    sel = "article[data-zastep]" + (f'[data-nazwa="{name}"]' if name else "")
    return page.locator(sel)


def main_btn(page, name, exact=True):
    return page.locator("main").get_by_role("button", name=name, exact=exact)


def close(page):
    dlg(page).get_by_role("button", name="Zamknij").click()
    page.get_by_role("dialog").wait_for(state="detached")


def log_texts(page):
    main_btn(page, "Dziennik").click()
    dlg(page).locator("li[data-wpis]").first.wait_for()
    t = dlg(page).locator("li[data-wpis]").all_inner_texts()
    close(page)
    return t


def add_by_name(page, name):
    main_btn(page, "Dodaj zastęp").click()
    dlg(page).get_by_label("Nazwa zastępu").fill(name)
    dlg(page).get_by_role("button", name="DODAJ", exact=True).click()
    page.get_by_role("dialog").wait_for(state="detached")


def assign(page, name, kolumna):
    zast(page, name).click()
    page.get_by_role("button", name=f"Przydziel do: {kolumna}").click()


def mapa(page):
    return page.evaluate("() => [...document.querySelectorAll('article[data-zastep]')].map(a => [a.dataset.nazwa, a.dataset.odcinek]).sort()")


def kolumny(page):
    return page.evaluate("() => [...document.querySelectorAll('[data-kolumna=odcinek]')].map(k => k.dataset.nazwa)")


def tiles_in_screen(page):
    return page.evaluate("""() => { const vh = innerHeight, vw = innerWidth
        return [...document.querySelectorAll('article[data-zastep], [data-kolumna]')].filter(e => { const r = e.getBoundingClientRect(); return r.bottom > vh + 1 || r.right > vw + 1 }).map(e => e.dataset.nazwa || e.dataset.kolumna) }""")


def small_buttons(page):
    return page.evaluate("""() => [...document.querySelectorAll('main button')].map(b => { const r = b.getBoundingClientRect(); return [b.innerText.trim() || b.getAttribute('aria-label'), Math.round(r.width), Math.round(r.height)] }).filter(([, w, h]) => w > 0 && h < 48)""")


def first_line(page):
    # pierwsza linia treści raportu (część drukowana, bez przycisków Wróć/Udostępnij)
    area = page.locator("main .print-area")
    if not area.count():
        return ""
    return next((l.strip() for l in area.first.inner_text().splitlines() if l.strip()), "")


video = make_sticker_video()
with sync_playwright() as p:
    b, ctx, page, errors = launch(p, args=["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", f"--use-file-for-fake-video-capture={video}"])
    ctx.grant_permissions(["camera"])
    fresh(page)

    # ---------- brak akcji ----------
    ok(main_btn(page, "Rozpocznij akcję").count() == 1 and main_btn(page, "Rozpocznij ćwiczenie").count() == 1, "brak akcji: są „Rozpocznij akcję” i „Rozpocznij ćwiczenie”")
    ok(page.locator("[data-cwiczenie]").count() == 0, "brak akcji: pasek ćwiczenia nieobecny")
    page.goto(URL + "#/odo")
    ok(main_btn(page, "Rozpocznij ćwiczenie").count() == 1, "ODO bez akcji: jest „Rozpocznij ćwiczenie”")

    # ---------- prawdziwa akcja: nagłówek ----------
    page.goto(URL + "#/dowodzenie")
    main_btn(page, "Rozpocznij akcję").click()
    page.locator("[data-zegar-akcji]").wait_for()
    ok(page.locator("[data-cwiczenie]").count() == 0, "prawdziwa akcja: brak paska [data-cwiczenie]")
    z1 = page.locator("[data-zegar-akcji]").inner_text()
    ok(re.search(r"\d{1,2}:\d{2}", z1) is not None, f"zegar akcji pokazuje czas od początku ({z1!r})")
    page.wait_for_timeout(2300)
    ok(page.locator("[data-zegar-akcji]").inner_text() != z1, "zegar akcji idzie (zmienia się po 2 s)")
    pk = page.locator('button[aria-label^="Poziom kierowania"]')
    ok(pk.count() == 1 and "interwencyjny" in pk.inner_text().lower(), "poziom kierowania – domyślnie interwencyjny")
    for n in ["Stan osobowy", "Decyzja KDR", "Dziennik", "Zakończ akcję", "Dodaj odcinek", "Dodaj zastęp"]:
        ok(main_btn(page, n).count() == 1, f"przycisk „{n}” na tablicy")
    ok(page.locator('[data-kolumna="dyspozycja"]').count() == 1 and "Do dyspozycji" in page.locator('[data-kolumna="dyspozycja"]').inner_text(), "kolumna „Do dyspozycji”")
    ok("Ocena sytuacji za" not in page.locator("body").inner_text(), "brak minutnika „Ocena sytuacji za” (decyzja 08.12)")
    page.goto(URL + "#/odo")
    ok(main_btn(page, "Rozpocznij ćwiczenie").count() == 0 and page.locator("[data-cwiczenie]").count() == 0, "prawdziwa akcja: w ODO brak „Rozpocznij ćwiczenie” i paska")
    page.goto(URL + "#/dowodzenie")
    page.locator("[data-zegar-akcji]").wait_for()

    # ---------- odcinki ----------
    for _ in range(3):
        main_btn(page, "Dodaj odcinek").click()
    wait_ok(lambda: kolumny(page) == ["Odcinek 1", "Odcinek 2", "Odcinek 3"], f"„Dodaj odcinek” ×3 → Odcinek 1, 2, 3 {kolumny(page)}")
    page.get_by_role("button", name="Odcinek 3 – zmień nazwę").click()
    dlg(page).get_by_label("Nazwa odcinka").fill("Ratowniczy")
    dlg(page).get_by_role("button", name="ZAPISZ", exact=True).click()
    page.get_by_role("dialog").wait_for(state="detached")
    wait_ok(lambda: kolumny(page) == ["Odcinek 1", "Odcinek 2", "Ratowniczy"], "zmiana nazwy odcinka: Odcinek 3 → Ratowniczy")
    main_btn(page, "Dodaj odcinek").click()
    wait_ok(lambda: "Odcinek 4" in kolumny(page), "nowy odcinek ma numer = liczba odcinków + 1 (Odcinek 4)")
    page.get_by_role("button", name="Odcinek 4 – zmień nazwę").click()
    dlg(page).get_by_role("button", name="Usuń odcinek").click()
    if page.get_by_role("dialog").count():  # ewentualne potwierdzenie
        c = dlg(page).get_by_role("button", name=re.compile("^(TAK|USUŃ)"))
        if c.count():
            c.first.click()
    wait_ok(lambda: kolumny(page) == ["Odcinek 1", "Odcinek 2", "Ratowniczy"], "pusty odcinek można usunąć")
    ODC = ["Odcinek 1", "Odcinek 2", "Ratowniczy"]

    # ---------- zastęp z naklejki QR ----------
    main_btn(page, "Dodaj zastęp").click()
    wait_ok(lambda: dlg(page).locator("video").count() >= 1, "okno „Dodaj zastęp” ma podgląd kamery")
    wait_ok(lambda: dlg(page).get_by_text("Nowa naklejka").count() >= 1, "skan nieznanej naklejki → „Nowa naklejka”", 20000)
    dlg(page).get_by_label("Nazwa zastępu").fill(NAMES[0])
    dlg(page).get_by_role("button", name="ZAPISZ I DODAJ").click()
    page.get_by_role("dialog").wait_for(state="detached")
    wait_ok(lambda: zast(page, NAMES[0]).count() == 1 and zast(page, NAMES[0]).get_attribute("data-odcinek") == "", "zastęp z naklejki trafia do „Do dyspozycji”")
    veh = db_all(page, "vehicles") or []
    ok(any(v.get("name") == NAMES[0] and v.get("qr") for v in veh), f"naklejka zapisana w bazie (vehicles: {veh})")
    ok("na miejscu" in zast(page, NAMES[0]).inner_text(), "kafelek w dyspozycji: „na miejscu N min”")
    # ponowny skan tego samego
    main_btn(page, "Dodaj zastęp").click()
    wait_ok(lambda: dlg(page).get_by_text("już na tablicy").count() >= 1, "skan zastępu z tablicy → „już na tablicy”", 20000)
    ok(zast(page, NAMES[0]).count() == 1, "brak duplikatu po ponownym skanie")
    ok(dlg(page).get_by_role("button", name=f"Z bazy: {NAMES[0]}").count() == 0, "szybki wybór z bazy nie pokazuje zastępów już na tablicy")
    close(page)

    # ---------- pozostałe zastępy po nazwie ----------
    for n in NAMES[1:]:
        add_by_name(page, n)
    wait_ok(lambda: zast(page).count() == 6, "6 zastępów na tablicy")

    # ---------- przydział stuknięciem ----------
    zast(page, NAMES[1]).click()
    ok(zast(page, NAMES[1]).get_attribute("data-wybrany") == "1" and "WYBRANY" in zast(page, NAMES[1]).inner_text(), "wybrany kafelek: data-wybrany + tekst „WYBRANY” (nie sam kolor)")
    ok(page.get_by_role("button", name="Przydziel do: Do dyspozycji").count() == 0, "w kolumnie, w której zastęp już jest, brak przycisku przydziału")
    ok(all(page.get_by_role("button", name=f"Przydziel do: {o}").count() == 1 for o in ODC), "po wyborze w pozostałych kolumnach są przyciski „Przydziel do: …”")
    ok(main_btn(page, "Zwolnij z akcji").count() == 1 and main_btn(page, "Anuluj wybór").count() == 1, "pasek wyboru: „Zwolnij z akcji” i „Anuluj wybór”")
    main_btn(page, "Anuluj wybór").click()
    wait_ok(lambda: zast(page, NAMES[1]).get_attribute("data-wybrany") != "1", "„Anuluj wybór” zdejmuje wybór")
    plan = {NAMES[0]: ODC[0], NAMES[1]: ODC[0], NAMES[2]: ODC[1], NAMES[3]: ODC[1], NAMES[4]: ODC[2], NAMES[5]: ODC[2]}
    for n, o in plan.items():
        assign(page, n, o)
        wait_ok(lambda n=n, o=o: zast(page, n).get_attribute("data-odcinek") == o, f"przydział: {n} → {o}")
    ok("w działaniach" in zast(page, NAMES[0]).inner_text(), "po przydziale kafelek: „w działaniach N min”")
    assign(page, NAMES[0], "Do dyspozycji")
    wait_ok(lambda: zast(page, NAMES[0]).get_attribute("data-odcinek") == "", "powrót do „Do dyspozycji” stuknięciem")
    ok("na miejscu" in zast(page, NAMES[0]).inner_text(), "po powrocie do dyspozycji znów „na miejscu N min”")
    assign(page, NAMES[0], ODC[0])
    zast(page, NAMES[5]).click()
    ok(page.locator("article[data-zastep][data-wybrany='1']").count() == 1, "tylko jeden wybrany zastęp naraz")
    main_btn(page, "Anuluj wybór").click()
    L = log_texts(page)
    ok(any(NAMES[2] in t and f"→ {ODC[1]}" in t for t in L), f"dziennik: wpis przydziału „{NAMES[2]} → {ODC[1]}”")

    # ---------- zwolnienie + szybki wybór z bazy ----------
    zast(page, NAMES[0]).click()
    main_btn(page, "Zwolnij z akcji").click()
    if page.get_by_role("dialog").count():
        c = dlg(page).get_by_role("button", name=re.compile("^(TAK|ZWOLNIJ)"))
        if c.count():
            c.first.click()
    wait_ok(lambda: zast(page, NAMES[0]).count() == 0, "„Zwolnij z akcji” – zastęp znika z tablicy")
    ok(any(NAMES[0] in t and "zwolnion" in t.lower() for t in log_texts(page)), "dziennik: wpis „zwolniony”")
    main_btn(page, "Dodaj zastęp").click()
    dlg(page).get_by_role("button", name=f"Z bazy: {NAMES[0]}").wait_for()
    dlg(page).get_by_role("button", name=f"Z bazy: {NAMES[0]}").click()
    wait_ok(lambda: zast(page, NAMES[0]).count() == 1, "szybki wybór „Z bazy: …” dodaje zastęp")
    if page.get_by_role("dialog").count():
        close(page)
    assign(page, NAMES[0], ODC[0])
    wait_ok(lambda: zast(page).count() == 6 and zast(page, NAMES[0]).get_attribute("data-odcinek") == ODC[0], "znów 6 zastępów, przydzielony")

    # ---------- poziom kierowania ----------
    pk.click()
    for n in ["INTERWENCYJNY", "TAKTYCZNY", "STRATEGICZNY"]:
        ok(dlg(page).get_by_role("button", name=n).count() == 1, f"okno poziomu: przycisk {n}")
    dlg(page).get_by_role("button", name="TAKTYCZNY").click()
    wait_ok(lambda: page.get_by_text("Zgłoś zmianę poziomu kierowania do SK PSP").count() >= 1, "zmiana poziomu → przypomnienie „Zgłoś zmianę poziomu kierowania do SK PSP”")
    page.get_by_role("button", name="ROZUMIEM").click()
    page.get_by_role("dialog").wait_for(state="detached")
    ok("taktyczny" in pk.inner_text().lower(), "nagłówek pokazuje poziom: taktyczny")
    ok("taktyczn" in log_texts(page)[0].lower(), "dziennik: wpis o nowym poziomie (najnowszy na górze)")

    # ---------- stan osobowy ----------
    main_btn(page, "Stan osobowy").click()
    ok(all(dlg(page).get_by_role("button", name=f"{n}: OK").count() == 1 and dlg(page).get_by_role("button", name=f"{n}: BRAK").count() == 1 for n in NAMES),
       "stan osobowy: dla każdego z 6 zastępów „OK” i „BRAK”")
    ok(not no_scroll(page), f"stan osobowy (6 zastępów) bez przewijania {no_scroll(page)}")
    dlg(page).get_by_role("button", name=f"{NAMES[2]}: BRAK").click()
    dlg(page).get_by_role("button", name="ZAPISZ", exact=True).click()
    page.get_by_role("dialog").wait_for(state="detached")
    L = log_texts(page)
    ok(L[0].strip().startswith("Stan osobowy") or L[0].split("\n")[-1].strip().startswith("Stan osobowy") or "Stan osobowy" in L[0], "dziennik: wpis „Stan osobowy…”")
    ok(NAMES[2] in L[0], f"wpis stanu osobowego wymienia zastęp z BRAK ({NAMES[2]})")

    # ---------- decyzja KDR ----------
    n_before = len(db_all(page, "events") or [])
    main_btn(page, "Decyzja KDR").click()
    ok(dlg(page).locator("textarea").count() == 2, "decyzja: pola „Decyzja” i „Uzasadnienie”")
    dlg(page).get_by_role("button", name="ZAPISZ DECYZJĘ").click()
    page.wait_for_timeout(500)
    ok(page.get_by_role("dialog").count() == 1 and len(db_all(page, "events") or []) == n_before, "pusta decyzja: komunikat, okno otwarte, brak zapisu")
    dlg(page).get_by_label("Decyzja", exact=True).fill("Wentylacja dachu")
    dlg(page).get_by_label("Uzasadnienie").fill("Dym zalega w stropie")
    dlg(page).get_by_role("button", name="ZAPISZ DECYZJĘ").click()
    page.get_by_role("dialog").wait_for(state="detached")
    L = log_texts(page)
    ok("Decyzja KDR: Wentylacja dachu" in L[0] and "Dym zalega w stropie" in L[0], "dziennik: „Decyzja KDR: …” z uzasadnieniem")

    # ---------- ODO w tej samej akcji ----------
    page.goto(URL + "#/odo")
    page.get_by_role("button", name="Rota", exact=True).wait_for()
    new_rota(page, ["Michał", "Paweł"], [310, 300])
    acts = db_all(page, "actions") or []
    rotas = db_all(page, "rotas") or []
    ok(len(acts) == 1 and not acts[0].get("exercise") and len(rotas) == 1 and rotas[0]["actionId"] == acts[0]["id"], "rota ODO należy do prawdziwej akcji z tablicy (action.exercise ≠ true)")
    page.goto(URL + "#/dowodzenie")
    page.locator("[data-zegar-akcji]").wait_for()
    L = log_texts(page)
    ok(any("Rota 1" in t for t in L), "dziennik tablicy zawiera wpisy ODO (Rota 1)")

    # ---------- trwałość ----------
    m0, k0 = mapa(page), kolumny(page)
    page.reload()
    page.locator("[data-zegar-akcji]").wait_for()
    page.wait_for_timeout(300)
    ok(mapa(page) == m0 and kolumny(page) == k0 and len(m0) == 6, f"po przeładowaniu zastępy, odcinki i przydziały bez zmian {mapa(page)}")
    ok("taktyczny" in page.locator('button[aria-label^="Poziom kierowania"]').inner_text().lower(), "po przeładowaniu poziom kierowania zachowany")

    # ---------- jeden ekran: wszystkie rozmiary ----------
    for i in range(14):  # dziennik ≥ 12 wpisów
        if len(log_texts(page)) >= 12:
            break
        main_btn(page, "Decyzja KDR").click()
        dlg(page).get_by_label("Decyzja", exact=True).fill(f"Wpis testowy {i}")
        dlg(page).get_by_role("button", name="ZAPISZ DECYZJĘ").click()
        page.get_by_role("dialog").wait_for(state="detached")
    for w, h in SIZES:
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_timeout(250)
        bad = no_scroll(page) + tiles_in_screen(page)
        ok(not bad, f"tablica 6 zastępów / 3 odcinki {w}×{h} bez przewijania {bad}")
        sb = small_buttons(page)
        ok(not sb, f"tablica {w}×{h}: przyciski ≥ 48 px wysokości {sb}")
        page.screenshot(path=f"{OUT}/dowodzenie-{w}x{h}.png")
        for nazwa, open_ in [("Dodaj zastęp", lambda: main_btn(page, "Dodaj zastęp").click()),
                             ("Stan osobowy", lambda: main_btn(page, "Stan osobowy").click()),
                             ("Decyzja KDR", lambda: main_btn(page, "Decyzja KDR").click()),
                             ("Dziennik", lambda: main_btn(page, "Dziennik").click()),
                             ("Poziom kierowania", lambda: page.locator('button[aria-label^="Poziom kierowania"]').click())]:
            open_()
            page.wait_for_timeout(300)
            if nazwa == "Dziennik":
                nw = dlg(page).locator("li[data-wpis]").count()
                ok(nw == 12, f"dziennik: max 12 ostatnich wpisów (jest {nw})")
            bad = no_scroll(page)
            ok(not bad, f"okno „{nazwa}” {w}×{h} bez przewijania {bad}")
            close(page)
    page.set_viewport_size({"width": 1280, "height": 800})

    # ---------- zakończenie akcji z rotą w strefie ----------
    main_btn(page, "Zakończ akcję").click()
    ok(dlg(page).get_by_text("Rota 1").count() >= 1 and dlg(page).get_by_role("button", name="ZAKOŃCZ MIMO TO").count() == 1,
       "koniec akcji z rotą w strefie: ostrzeżenie z nazwą roty i „ZAKOŃCZ MIMO TO”")
    dlg(page).get_by_role("button", name="ZAKOŃCZ MIMO TO").click()
    main_btn(page, "Rozpocznij akcję").wait_for()
    ok(True, "akcja zakończona – wraca ekran „Rozpocznij akcję”")
    main_btn(page, "Rozpocznij akcję").click()
    page.locator("[data-zegar-akcji]").wait_for()
    main_btn(page, "Zakończ akcję").click()
    ok(dlg(page).get_by_role("button", name="ZAKOŃCZ AKCJĘ").count() == 1 and dlg(page).get_by_role("button", name="ZAKOŃCZ MIMO TO").count() == 0,
       "koniec akcji bez rot w strefie: samo „ZAKOŃCZ AKCJĘ”")
    dlg(page).get_by_role("button", name="ZAKOŃCZ AKCJĘ").click()
    main_btn(page, "Rozpocznij akcję").wait_for()
    real_actions = [a for a in (db_all(page, "actions") or []) if not a.get("exercise")]
    real_events = len(db_all(page, "events") or [])

    # ---------- tryb ćwiczeń ----------
    page.goto(URL + "#/odo")
    main_btn(page, "Rozpocznij ćwiczenie").click()
    page.locator("[data-cwiczenie]").first.wait_for()
    for h_, nm in [("#/odo", "ODO"), ("#/dowodzenie", "Dowodzenie"), ("#/", "Pulpit")]:
        page.goto(URL + h_)
        page.wait_for_timeout(300)
        ok(page.locator("[data-cwiczenie]").count() >= 1 and "ĆWICZENIE" in page.locator("[data-cwiczenie]").first.inner_text(), f"ćwiczenie: pasek „ĆWICZENIE” widoczny – {nm}")
    ex = [a for a in (db_all(page, "actions") or []) if a.get("exercise")]
    ok(len(ex) == 1, "ćwiczenie: akcja z exercise === true w bazie")
    page.goto(URL + "#/dowodzenie")
    main_btn(page, "Dodaj zastęp").click()
    wait_ok(lambda: page.get_by_role("dialog").count() == 0 and zast(page, NAMES[0]).count() == 1, "ćwiczenie: znana naklejka dodaje zastęp od razu, bez pytania", 20000)
    add_by_name(page, "Zastęp ćw. 2")
    main_btn(page, "Dodaj odcinek").click()
    assign(page, "Zastęp ćw. 2", "Odcinek 1")
    wait_ok(lambda: zast(page, "Zastęp ćw. 2").get_attribute("data-odcinek") == "Odcinek 1", "ćwiczenie: odcinek i przydział działają")
    ok(main_btn(page, "Zakończ akcję").count() == 0 and page.get_by_role("button", name="Zakończ ćwiczenie", exact=True).count() >= 1, "ćwiczenie: „Zakończ ćwiczenie” (pasek ćwiczenia) zamiast „Zakończ akcję”")
    page.goto(URL + "#/odo")
    new_rota(page, ["Ćw A", "Ćw B"], [300, 300])
    ex = [a for a in (db_all(page, "actions") or []) if a.get("exercise")]
    exr = [r for r in (db_all(page, "rotas") or []) if ex and r["actionId"] == ex[0]["id"]]
    ok(len(ex) == 1 and len(exr) == 1, "rota ODO w ćwiczeniu należy do akcji ćwiczebnej")
    page.get_by_role("button", name="Raport").click()
    wait_ok(lambda: "ĆWICZENIE" in first_line(page), f"raport ODO ćwiczenia: pierwsza linia „ĆWICZENIE” ({first_line(page)!r})")
    page.get_by_role("button", name="Wróć").click()
    page.goto(URL + "#/dowodzenie")
    exid = ex[0]["id"]
    page.get_by_role("button", name="Zakończ ćwiczenie", exact=True).click()
    dlg(page).get_by_role("button", name="TAK – ZAKOŃCZ I USUŃ DANE ĆWICZENIA").click()
    page.get_by_role("dialog").wait_for(state="detached")
    wait_ok(lambda: page.locator("[data-cwiczenie]").count() == 0, "po zakończeniu ćwiczenia pasek znika")
    left = {t: [r for r in (db_all(page, t) or []) if r.get("actionId") == exid] for t in ["rotas", "events", "units", "sectors"]}
    ok(not any((a["id"] == exid) for a in (db_all(page, "actions") or [])) and not any(left.values()), f"dane ćwiczenia usunięte z bazy (actions, rotas, events, units, sectors) {left}")
    ok(len([a for a in (db_all(page, "actions") or []) if not a.get("exercise")]) == len(real_actions) and len(db_all(page, "events") or []) == real_events,
       "prawdziwe akcje i ich dziennik nietknięte po usunięciu ćwiczenia")
    # historia ODO dostępna dopiero bez trwającej akcji/ćwiczenia (w trakcie przycisk „Zakończ”)
    page.goto(URL + "#/odo")
    page.get_by_role("button", name="Historia").click()
    page.wait_for_timeout(400)
    ok(page.locator("main li").count() == len(real_actions) and "Ćw A" not in page.locator("main").inner_text(), "historia ODO bez danych ćwiczenia")
    ok(not errors, f"brak błędów JS {errors}")
    b.close()

finish()

"""Symulacja akcji ODO wg zasad z CLAUDE.md (wersja 0.2.16+):
3 roty + RA, WYCOFAJ od najniższych ciśnień, PRACA na żywo w nagłówku, alarm kontroli, blokada dotyku,
„nie dopuść do gwizdka” bez okna decyzji, decyzja KDR po osiągnięciu WYCOFAJ, limit (ciśnienie nie rośnie),
wyjście, ręczne Wycofanie, WEJŚCIE RA, offline, dziennik, raport, tryb nocny, pion.
Uruchom: python3 tools/check_odo.py URL [katalog_zrzutów]"""
from datetime import datetime
from e2e_common import *

with sync_playwright() as p:
    b, ctx, page, errors = launch(p)
    page.add_init_script("""window.__notifAsked = 0; if (window.Notification) { Notification.requestPermission = () => { window.__notifAsked++; return Promise.resolve('default'); }; }""")
    page.clock.install(time=datetime(2026, 11, 26, 12, 45, 0))
    page.goto(URL)
    page.wait_for_function("navigator.serviceWorker && navigator.serviceWorker.ready.then(() => true)")
    fresh_odo(page)
    page.wait_for_function("!!navigator.serviceWorker.controller")
    page.screenshot(path=f"{OUT}/odo-empty.png")

    # RA przed wejściem
    page.get_by_role("button", name="Wyznacz rotę asekuracyjną").click()
    dlg(page).get_by_placeholder("Ratownik 1").fill("Adam")
    dlg(page).get_by_placeholder("Ratownik 2").fill("Ola")
    dlg(page).get_by_role("button", name="WYZNACZ RA").click()
    page.wait_for_timeout(300)

    # WEJŚCIE startuje od 300 bar, bez klawiatury
    page.get_by_role("button", name="Rota", exact=True).click()
    ok(field_value(page, 0) == 300 and field_value(page, 1) == 300, "WEJŚCIE: pola startują od 300 bar")
    ok(dlg(page).get_by_role("button", name="1", exact=True).count() == 0, "brak klawiatury numerycznej")
    dlg(page).get_by_role("button", name="Zamknij").click()

    new_rota(page, ["Michał", "Paweł"], [310, 300])
    ok(card(page, "Rota 1").get_attribute("data-plakietka") == "W STREFIE" and card(page, "Rota 1").get_by_text("W STREFIE", exact=True).count() == 1, "po WEJŚCIU plakietka „W STREFIE”")
    new_rota(page, ["Kuba", "Tomek"], [300, 300])
    page.get_by_role("button", name="Rota", exact=True).click()
    dlg(page).get_by_placeholder("Ratownik 1").fill("Ewa")
    dlg(page).get_by_placeholder("Ratownik 2").fill("Jan")
    set_pressures(page, [290, 260])
    ok(dlg(page).get_by_role("button", name="WEJŚCIE (SPOŁEM niepełne)").count() == 1, "przycisk sygnalizuje niepełne SPOŁEM")
    dlg(page).get_by_role("button", name=re.compile("^WEJŚCIE")).click()
    page.get_by_role("dialog").wait_for(state="detached")

    ok(page.evaluate("window.__notifAsked") == 0, "zapis roty nie pyta o zgodę na powiadomienia")
    strefa = lambda: page.locator("[data-w-strefie]").get_attribute("data-w-strefie") if page.locator("[data-w-strefie]").count() else None
    ok(strefa() == "6", f"„W strefie: 6 os.” – 3 roty po 2, RA w gotowości się nie liczy ({strefa()})")
    ok(page.get_by_label("W strefie: 6 os.").count() == 1, "licznik osób w pasku ODO z opisem")
    ok(card_vals(page, "Rota 1")[:2] == (300, 180), f"Rota 1 310/300 bez PRACY → NAJNIŻSZE 300, WYCOFAJ 180 {card_vals(page, 'Rota 1')}")
    ok(card_vals(page, "Rota 3")[:2] == (260, 160), f"Rota 3 290/260 → WYCOFAJ 160 {card_vals(page, 'Rota 3')}")
    page.screenshot(path=f"{OUT}/odo-board-day.png")

    # szybkie stukanie – żadne stuknięcie nie może zginąć
    page.get_by_role("button", name="Rota", exact=True).click()
    page.evaluate("""() => { const f = [...document.querySelectorAll('[role=dialog]')].pop().querySelector('[data-pressure-field="0"]');
        const b = [...f.querySelectorAll('button')].find((x) => x.getAttribute('aria-label').endsWith(': +10 bar'));
        for (let i = 0; i < 5; i++) b.click(); }""")
    page.wait_for_timeout(100)
    ok(field_value(page, 0) == 350, f"5 szybkich stuknięć +10 → 350 ({field_value(page, 0)})")
    dlg(page).get_by_role("button", name="Zamknij").click()

    # +3 min: PRACA roty 1 – nagłówek przelicza WYCOFAJ na bieżąco
    page.clock.fast_forward("03:00")
    card(page, "Rota 1").get_by_role("button", name="PRACA", exact=True).click()
    ok(field_value(page, 0) == 300, "PRACA startuje od najniższego WEJŚCIA (300)")
    ok(dlg(page).get_by_label("WYCOFAJ 60 bar").count() == 1, "PRACA = WEJŚCIE → nagłówek WYCOFAJ 60 (rezerwa)")
    ok(dlg(page).get_by_role("button", name="ZAPISZ PRACĘ (bez zmian)").count() == 1, "przycisk „ZAPISZ PRACĘ (bez zmian)”")
    set_pressure(page, 0, 250)
    ok(dlg(page).get_by_label("WYCOFAJ 110 bar").count() == 1, "PRACA 250 → nagłówek WYCOFAJ 110 na żywo")
    dlg(page).get_by_role("button", name="ZAPISZ PRACĘ").click()
    wait_ok(lambda: card_vals(page, "Rota 1")[:2] == (250, 110), "karta Roty 1: NAJNIŻSZE 250, WYCOFAJ 110 (przykład WSZP)")
    ok(card(page, "Rota 1").get_by_text("PRACA", exact=True).count() == 1 and card(page, "Rota 1").get_by_text("W STREFIE", exact=True).count() == 0, "po zapisaniu PRACY plakietka „PRACA” zamiast „W STREFIE” (07.12)")
    ok(card(page, "Rota 2").get_attribute("data-plakietka") == "W STREFIE", "rota bez PRACY nadal „W STREFIE”")

    # +2:05 → alarm kontroli rot 2 i 3 (WEJŚCIE 12:45 + 5 min)
    page.clock.fast_forward("02:05")
    alarm = page.get_by_role("alertdialog")
    wait_ok(lambda: alarm.count() == 1 and "Rota 2" in alarm.inner_text() and "Rota 3" in alarm.inner_text(), "alarm kontroli dla rot 2 i 3 po 5 min")
    page.screenshot(path=f"{OUT}/odo-alarm.png")
    alarm.locator("div", has_text="Rota 3").last.get_by_role("button", name="Odłóż 1 min").click()
    page.get_by_role("alertdialog").get_by_role("button", name="WPISZ KONTROLĘ").first.click()
    ok(dlg(page).inner_text().startswith("Kontrola ciśnienia – Rota 2"), "z alarmu otwiera się kontrola Roty 2")
    ok(field_value(page, 0) == 300, "kontrola startuje od ostatniego najniższego (300)")
    ok("12:45 WEJŚCIE 300" in dlg(page).locator("[data-ostatnie-odczyty]").inner_text(), "KONTROLA: ostatnie odczyty – WEJŚCIE 12:45 300")
    ok(dlg(page).get_by_role("button", name="ZAPISZ (bez zmian)").count() == 1, "przycisk „ZAPISZ (bez zmian)”")
    set_pressure(page, 0, 250)
    dlg(page).get_by_role("button", name="ZAPISZ", exact=True).click()
    wait_ok(lambda: page.get_by_role("alertdialog").count() == 0, "po kontroli Roty 2 i odłożeniu Roty 3 brak alarmu")

    # limit: ciśnienie nie może wzrosnąć
    card(page, "Rota 2").get_by_role("button", name="KONTROLA").click()
    plus = dlg(page).locator('[data-pressure-field="0"]').get_by_role("button", name=re.compile(r": \+10 bar$"))
    ok(plus.is_disabled() and dlg(page).get_by_text(re.compile("Maksimum: ostatnio wpisane 250")).count() == 1, "+10 zablokowane na ostatnim odczycie (250)")
    dlg(page).get_by_role("button", name="Zamknij").click()

    # blokada dotyku, +1:10 → alarm Roty 3 nad blokadą
    page.get_by_role("button", name=re.compile("Zablokuj dotyk")).click()
    page.clock.fast_forward("01:10")
    wait_ok(lambda: page.get_by_role("alertdialog").count() == 1, "alarm widoczny przy blokadzie dotyku")
    page.screenshot(path=f"{OUT}/odo-alarm-locked.png")
    page.get_by_role("alertdialog").get_by_role("button", name="WPISZ KONTROLĘ").click()
    ok(page.get_by_role("dialog", name="Ekran zablokowany").count() == 0, "WPISZ KONTROLĘ zdejmuje blokadę")
    set_pressure(page, 0, 200)
    dlg(page).get_by_role("button", name="ZAPISZ", exact=True).click()
    page.wait_for_timeout(300)

    # Rota 1: 120 przy WYCOFAJ 110 → tylko ostrzeżenie, bez okna decyzji
    card(page, "Rota 1").get_by_role("button", name="KONTROLA").click()
    last = dlg(page).locator("[data-ostatnie-odczyty]").inner_text()
    ok("WEJŚCIE 300" in last and "12:48 PRACA 250" in last, f"KONTROLA: ostatnie odczyty z PRACĄ 12:48 ({last})")
    set_pressure(page, 0, 120)
    ok(dlg(page).get_by_text(re.compile("NIE DOPUŚĆ DO GWIZDKA")).count() >= 1, "okno kontroli: 120/110 → „NIE DOPUŚĆ DO GWIZDKA”")
    dlg(page).get_by_role("button", name="ZAPISZ", exact=True).click()
    wait_ok(lambda: page.get_by_role("dialog").count() == 0, "blisko WYCOFAJ – bez okna decyzji")
    ok(card_vals(page, "Rota 1")[2] == "near" and card(page, "Rota 1").get_by_text("NIE DOPUŚĆ DO GWIZDKA").count() == 1, "karta: ostrzeżenie tekstem, nie tylko kolorem")

    # Rota 1: 110 = WYCOFAJ → decyzja KDR, kontynuacja z powodem
    page.clock.fast_forward("02:00")
    card(page, "Rota 1").get_by_role("button", name="KONTROLA").click()
    last = dlg(page).locator("[data-ostatnie-odczyty]").inner_text()
    ok("PRACA 250" in last and "kontrola 120" in last and last.count("bar") == 0 and len([x for x in ["WEJŚCIE", "PRACA", "kontrola"] if x in last]) == 3,
       f"KONTROLA: 3 ostatnie odczyty (WEJŚCIE, PRACA, kontrola 120) ({last})")
    set_pressure(page, 0, 110)
    dlg(page).get_by_role("button", name="ZAPISZ", exact=True).click()
    wait_ok(lambda: "Decyzja KDR – Rota 1" in dlg(page).inner_text(), "110/110 → okno decyzji KDR")
    page.screenshot(path=f"{OUT}/odo-decision.png")
    dlg(page).get_by_role("button", name="Kontynuacja poniżej WYCOFAJ…").click()
    dlg(page).get_by_role("button", name="Wentylacja / poprawa widoczności").click()
    page.wait_for_timeout(300)

    # wyjście Roty 1 – po jednym polu na ratownika
    card(page, "Rota 1").get_by_role("button", name="Wyjście").click()
    ok(dlg(page).locator("[data-pressure-field]").count() == 2, "wyjście: osobne pole dla każdego ratownika")
    set_pressures(page, [100, 90])
    dlg(page).get_by_role("button", name="ZAPISZ WYJŚCIE").click()
    wait_ok(lambda: page.locator('section[aria-label="Wyszły ze strefy"]').get_by_text("Rota 1").count() >= 1 and page.get_by_role("dialog").count() == 0,
            "Rota 1 w pasku „Wyszły:”")
    ok(strefa() == "4", f"po wyjściu Roty 1 w strefie 4 os. ({strefa()})")

    # ręczne Wycofanie Roty 2 bez wpisu ciśnienia (nie czeka na wpis)
    card(page, "Rota 2").get_by_role("button", name=re.compile("Wycofanie")).click()
    ok(dlg(page).inner_text().startswith("Wycofanie roty – Rota 2"), "okno ręcznego Wycofania")
    dlg(page).get_by_role("button", name="WYCOFANIE ROTY").click()
    wait_ok(lambda: page.get_by_role("dialog").count() == 0, "Wycofanie zapisane bez wpisu ciśnienia")
    ok(card(page, "Rota 2").get_attribute("data-plakietka") == "WYCOFUJE SIĘ", "po Wycofaniu plakietka „WYCOFUJE SIĘ”")

    # WEJŚCIE RA
    page.locator("article", has_text="W GOTOWOŚCI").get_by_role("button", name="WEJŚCIE RA").click()
    for w in SPOLEM:
        dlg(page).get_by_role("button", name=re.compile(w)).click()
    dlg(page).get_by_role("button", name="WEJŚCIE RA").click()
    wait_ok(lambda: page.get_by_text("NIEWYZNACZONA").count() == 1, "po wejściu RA przypomnienie o nowej RA")
    ok(strefa() == "6", f"po WEJŚCIU RA w strefie 6 os. (wycofująca się Rota 2 nadal w strefie) ({strefa()})")

    # offline + przeładowanie: dane zostają
    ctx.set_offline(True)
    page.reload()
    page.wait_for_timeout(800)
    ok(card(page, "Rota 2").count() == 1 and page.locator('section[aria-label="Wyszły ze strefy"]').get_by_text("Rota 1").count() >= 1,
       "po przeładowaniu offline roty i historia zostały")
    ctx.set_offline(False)

    page.goto(URL)
    page.wait_for_timeout(800)
    ok(page.evaluate("location.hash") == "#/odo", "po ponownym uruchomieniu wraca do ODO")

    # dziennik
    page.get_by_role("button", name="Dziennik").click()
    page.get_by_text("Dziennik kontroli ODO").wait_for()
    page.wait_for_timeout(500)
    journal = page.locator("main").inner_text()
    for frag in ["KONTYNUACJA PONIŻEJ WYCOFAJ", "Wentylacja", "odłożona o 1 min", "SPOŁEM niepełne", "PRACA", "WYJŚCIE", "WYCOFANIE", "WEJŚCIE ROTY ASEKURACYJNEJ"]:
        ok(frag in journal, f"dziennik zawiera: {frag}")
    page.screenshot(path=f"{OUT}/odo-journal.png", full_page=True)
    page.get_by_role("button", name="Tablica").click()

    # raport
    page.get_by_role("button", name="Raport").click()
    wait_ok(lambda: "Michał" in page.locator("main").inner_text() and "Kontrola" in page.locator("main").inner_text(), "raport z rotami i kontrolami")
    page.get_by_role("button", name="Wróć").click()

    # tryb nocny, pion, cele dotykowe
    page.get_by_role("button", name="Przełącz na tryb nocny").click()
    page.screenshot(path=f"{OUT}/odo-board-night.png")
    page.set_viewport_size({"width": 800, "height": 1280})
    page.screenshot(path=f"{OUT}/odo-board-portrait.png")
    small = page.evaluate("""() => [...document.querySelectorAll('button')]
        .map(b => { const r = b.getBoundingClientRect(); return [b.innerText.trim() || b.getAttribute('aria-label'), Math.round(r.width), Math.round(r.height)] })
        .filter(([, w, h]) => w > 0 && (w < 48 || h < 48))""")
    ok(not small, f"przyciski ≥ 48 px {small}")
    ok(not errors, f"brak błędów JS {errors}")
    b.close()

finish()

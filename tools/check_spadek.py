"""Ostrzeżenie o szybszym spadku ciśnienia (decyzja użytkownika 07.12, 0.2.20): w oknie KONTROLA obok ZAPISZ,
na żywo, gdy tempo spadku od ostatniego odczytu ≥ 1,5× tempa z poprzedniego odcinka. Okno bez przewijania.
Uruchom: python3 tools/check_spadek.py URL [katalog_zrzutów]"""
from datetime import datetime
from e2e_common import *

SIZES = [(1280, 800), (1280, 720), (1280, 680), (800, 1280), (800, 1180)]

with sync_playwright() as p:
    b, ctx, page, errors = launch(p)
    page.clock.install(time=datetime(2026, 12, 7, 12, 45, 0))
    fresh_odo(page)
    new_rota(page, ["Kuba", "Tomek"], [300, 300])
    warn = lambda: dlg(page).locator("[data-szybszy-spadek]")

    # pierwsza kontrola: tylko WEJŚCIE – nie ma z czym porównać
    page.clock.fast_forward("05:00")
    wait_ok(lambda: page.get_by_role("alertdialog").count() == 1, "po 5 min alarm kontroli")
    page.get_by_role("alertdialog").get_by_role("button", name="WPISZ KONTROLĘ").click()
    set_pressure(page, 0, 250)
    ok(warn().count() == 0, "1. kontrola (brak poprzedniego odcinka) – bez ostrzeżenia")
    dlg(page).get_by_role("button", name="ZAPISZ", exact=True).click()
    page.get_by_role("dialog").wait_for(state="detached")

    # +4 min: 300→250 w 5 min = 10 bar/min
    page.clock.fast_forward("04:00")
    card(page, "Rota 1").get_by_role("button", name="KONTROLA").click()
    ok(warn().count() == 0, "przed zmianą ciśnienia – bez ostrzeżenia")
    set_pressure(page, 0, 200)
    ok(warn().count() == 0, "250→200 w 4 min = 1,25× – bez ostrzeżenia")
    set_pressure(page, 0, 180)
    ok(warn().count() == 1 and float(warn().get_attribute("data-szybszy-spadek")) >= 1.5, "250→180 w 4 min ≈ 1,75× – ostrzeżenie na żywo (granicę 1,5× sprawdza test logiki)")
    ok(re.search(r"Spada \d,\d× szybciej niż poprzednio", warn().inner_text() if warn().count() else ""), f"treść ostrzeżenia ({warn().inner_text() if warn().count() else '—'})")
    ok(warn().locator("svg").count() >= 1, "ostrzeżenie z ikoną, nie samym kolorem")
    footer_btn = dlg(page).get_by_role("button", name="ZAPISZ", exact=True)
    wb, bb = warn().bounding_box(), footer_btn.bounding_box()
    ok(abs((wb["y"] + wb["height"] / 2) - (bb["y"] + bb["height"] / 2)) < bb["height"] and wb["x"] < bb["x"], "ostrzeżenie obok przycisku ZAPISZ (po lewej, w tej samej linii)")

    for w, h in SIZES:
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_timeout(200)
        bad = no_scroll(page)
        ok(not bad and warn().is_visible() and footer_btn.is_visible(), f"KONTROLA z ostrzeżeniem {w}×{h} bez przewijania {bad}")
        page.screenshot(path=f"{OUT}/spadek-{w}x{h}.png")
    page.set_viewport_size({"width": 1280, "height": 800})

    set_pressure(page, 0, 200)
    ok(warn().count() == 0, "powrót do 200 – ostrzeżenie znika")
    dlg(page).get_by_role("button", name="ZAPISZ", exact=True).click()
    page.get_by_role("dialog").wait_for(state="detached")
    ok(card(page, "Rota 1").locator("[data-szybszy-spadek]").count() == 0 and page.get_by_text("szybciej niż poprzednio").count() == 0,
       "na karcie roty brak ostrzeżenia (tylko w oknie KONTROLA)")
    ok(not errors, f"brak błędów JS {errors}")
    b.close()

finish()

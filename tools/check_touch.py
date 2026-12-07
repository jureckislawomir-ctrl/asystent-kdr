"""Obsługa dotykiem jak na tablecie (zdarzenia dotyku, nie myszy): nowa rota, przyciski ±, WEJŚCIE, kontrola.
Uruchom: python3 tools/check_touch.py URL"""
from e2e_common import *

with sync_playwright() as p:
    b, ctx, page, errors = launch(p)
    fresh_odo(page)
    page.get_by_role("button", name="Nowa rota – WEJŚCIE").tap()
    d = dlg(page)
    d.get_by_placeholder("Ratownik 1").tap(); page.keyboard.type("Michał")
    d.get_by_placeholder("Ratownik 2").tap(); page.keyboard.type("Paweł")
    f0 = d.locator('[data-pressure-field="0"]')
    f0.get_by_role("button", name=re.compile(r": \+10 bar$")).tap()
    f1 = d.locator('[data-pressure-field="1"]')
    f1.get_by_role("button", name=re.compile(r": -50 bar$")).tap()
    ok(field_value(page, 0) == 310 and field_value(page, 1) == 250, f"stuknięcia ± zmieniają ciśnienia ({field_value(page, 0)}/{field_value(page, 1)})")
    d.get_by_role("button", name=re.compile("^WEJŚCIE")).tap()
    wait_ok(lambda: page.get_by_role("dialog").count() == 0, "WEJŚCIE stuknięciem zapisuje i zamyka okno")
    ok(card_vals(page, "Rota 1")[:2] == (250, 155), f"karta Roty 1: najniższe 250, WYCOFAJ 155 {card_vals(page, 'Rota 1')}")
    card(page, "Rota 1").get_by_role("button", name="KONTROLA").tap()
    dlg(page).locator('[data-pressure-field="0"]').get_by_role("button", name=re.compile(r": -10 bar$")).tap()
    dlg(page).get_by_role("button", name="ZAPISZ", exact=True).tap()
    wait_ok(lambda: card_vals(page, "Rota 1")[0] == 240, "kontrola stuknięciem: najniższe 240")
    ok(not errors, f"brak błędów JS {errors}")
    b.close()

finish()

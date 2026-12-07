"""PRACA (0.2.15/0.2.16): nagłówek „WYCOFAJ X” = wartość, która zostanie zapisana, przeliczana na bieżąco.
5 scenariuszy wg CLAUDE.md. Uruchom: python3 tools/check_praca.py URL"""
from e2e_common import *


def head(page):
    return dlg(page).locator('[aria-label^="WYCOFAJ "]').first.get_attribute("aria-label")


with sync_playwright() as p:
    b, ctx, page, errors = launch(p)
    fresh_odo(page)

    # 1. PRACA bez zmian (= najniższe WEJŚCIE) → WYCOFAJ = rezerwa, ostrzeżenie, zapis nie zablokowany
    new_rota(page, ["A", "B"], [300, 300])
    card(page, "Rota 1").get_by_role("button", name="PRACA", exact=True).click()
    ok(head(page) == "WYCOFAJ 60 bar", f"1. PRACA = WEJŚCIE → nagłówek {head(page)}")
    ok(dlg(page).get_by_text(re.compile("PRACA = WEJŚCIE → WYCOFAJ = rezerwa")).count() == 1, "1. ostrzeżenie „PRACA = WEJŚCIE → WYCOFAJ = rezerwa”")
    btn = dlg(page).get_by_role("button", name="ZAPISZ PRACĘ (bez zmian)")
    ok(btn.count() == 1 and btn.is_enabled(), "1. „ZAPISZ PRACĘ (bez zmian)” aktywny")

    # 2. zmiana ± przelicza nagłówek i podpowiedź na bieżąco (każdy krok)
    seq = []
    for target in [290, 280, 250, 200]:
        set_pressure(page, 0, target)
        seq.append((target, head(page)))
    exp = [(290, "WYCOFAJ 70 bar"), (280, "WYCOFAJ 80 bar"), (250, "WYCOFAJ 110 bar"), (200, "WYCOFAJ 160 bar")]
    ok(seq == exp, f"2. nagłówek na żywo {seq}")
    ok(dlg(page).get_by_text(re.compile("WYCOFAJ roty: 160 bar")).count() == 1, "2. podpowiedź = nagłówek (160)")

    # 3. zapis: karta i dziennik pokazują tę samą wartość co nagłówek
    set_pressure(page, 0, 250)
    dlg(page).get_by_role("button", name="ZAPISZ PRACĘ", exact=True).click()
    wait_ok(lambda: card_vals(page, "Rota 1")[:2] == (250, 110), f"3. karta po zapisie 250 / 110 {card_vals(page, 'Rota 1')}")

    # 4. WYCOFAJ od NAJNIŻSZEGO WEJŚCIA (310/300, PRACA 250 → 110)
    new_rota(page, ["C", "D"], [310, 300])
    card(page, "Rota 2").get_by_role("button", name="PRACA", exact=True).click()
    set_pressure(page, 0, 250)
    ok(head(page) == "WYCOFAJ 110 bar", f"4. WEJŚCIE 310/300, PRACA 250 → {head(page)}")
    dlg(page).get_by_role("button", name="ZAPISZ PRACĘ", exact=True).click()
    wait_ok(lambda: card_vals(page, "Rota 2")[:2] == (250, 110), "4. karta Roty 2: 250 / 110")

    # 5. PRACA nie może przekroczyć najniższego WEJŚCIA (+10 zablokowane)
    new_rota(page, ["E", "F"], [280, 300])
    card(page, "Rota 3").get_by_role("button", name="PRACA", exact=True).click()
    reached = set_pressure(page, 0, 300)
    ok(reached == 280, f"5. PRACA ograniczona do najniższego WEJŚCIA 280 (osiągnięto {reached})")
    ok(dlg(page).locator('[data-pressure-field="0"]').get_by_role("button", name=re.compile(r": \+10 bar$")).is_disabled(), "5. +10 zablokowane")
    dlg(page).get_by_role("button", name="Zamknij").click()

    ok(not errors, f"brak błędów JS {errors}")
    b.close()

finish()

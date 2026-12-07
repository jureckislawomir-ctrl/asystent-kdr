# Wersja 0.3.0 – Krok 2B: przekazanie kontroli ODO kodem QR (offline)
Status: GOTOWE DO TESTU NA TABLECIE (dwa tablety)
Rundy poprawek: 4/5 · verify: handover 23/23, WSZP 115/115, qr 35/35, odo 53/53, fit 31/31, robust 17/17, praca 11/11, bateria 5/5, dotyk 5/5 · niezależny tester: OK, luki w testach uzupełnione
Co zrobiono:
- Tablet A: ikona QR w pasku ODO → „Przekaż kontrolę” → duży kod (przy dłuższej akcji kilka kodów, zmieniają się same co 1,5 s) → PRZEKAZANO → TAK – akcja zakończona, w historii „PRZEKAZANA (QR)”.
- Tablet B (bez akcji): „Przejmij kontrolę z innego tabletu (QR)” → aparat → podsumowanie → PRZEJMIJ: roty, odczyty, dziennik i ustawienia akcji z A; minutniki od prawdziwych godzin.
- Błędy wyłapane przez testy i poprawione: przycięty gęsty kod QR (przekazanie stawało na „1 z 2”), „Zakończ” poza ekranem przy 1280×800.
Sprawdź na tablecie: zaktualizuj OBA tablety; w trybie samolotowym A: 3 roty + RA, kilka kontroli → Przekaż; B: Przejmij → skan (także w słońcu / z ~30–50 cm) → PRZEJMIJ; porównaj karty; A: PRZEKAZANO.
Do decyzji: założenia z CLAUDE.md (Krok 2B) – czy A ma kończyć akcję dopiero po PRZEKAZANO; czy przejęcie ma być zablokowane przy trwającej akcji na B.

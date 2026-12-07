# Wersja 0.2.21 – usunięte ostrzeżenie o szybszym spadku; stabilniejszy test odporności
Status: GOTOWE DO TESTU NA TABLECIE
Rundy poprawek: 1/5 (check_robust zawodził raz na kilka przebiegów pod obciążeniem – sztywne czasy oczekiwania zamienione na czekanie z limitem, warunki bez zmian) · verify ×2: logika 115/115, odo 53/53, robust 17/17, fit 31/31, praca 11/11, bateria 5/5, dotyk 5/5
Co zrobiono:
- Usunięte ostrzeżenie „Spada X× szybciej…” z okna KONTROLA (decyzja 07.12) wraz z logiką i testem check_spadek.
- Diagnoza: dlaczego alarm nie przebija się przez inne aplikacje – opis w CLAUDE.md (rozdz. 3, Krok 2).
Sprawdź na tablecie: w pasku ODO – czy jest pomarańczowy przycisk z przekreślonym dzwonkiem („Powiadomienia”). Jeśli tak, powiadomienia są wyłączone.
Do decyzji: sposób na alarm w tle (powiadomienia / dźwięk podtrzymujący / Capacitor).

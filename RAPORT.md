# Wersja 0.2.20 – ostrzeżenie o szybszym spadku ciśnienia (≥ 1,5×) w oknie KONTROLA
Status: GOTOWE DO TESTU NA TABLECIE
Rundy poprawek: 3/5 (wszystkie w nowym teście: alarm po 5 min, granica 1,49×, okno decyzji przy 180 – aplikacja za każdym razem działała dobrze) · verify: logika 121/121, odo 53/53, fit 31/31, spadek 16/16, robust 17/17, praca 11/11, bateria 5/5, dotyk 5/5
Co zrobiono:
- Obok ZAPISZ w oknie KONTROLA: „Spada X× szybciej niż poprzednio – sprawdź wysiłek roty i szczelność sprzętu”, na żywo przy zmianie ±.
- Próg 1,5×: tempo od ostatniego odczytu do ustawianej wartości vs tempo poprzedniego odcinka (najniższe w rocie).
- Bez ostrzeżenia: pierwsza kontrola (brak poprzedniego odcinka), brak spadku, odcinek < 1 min. Nie blokuje zapisu, nie ma go na karcie.
- Okno z ostrzeżeniem mieści się bez przewijania na 5 rozmiarach (poziom i pion).
Sprawdź na tablecie: rota → kontrola po ~5 min (np. 250) → kontrola po ~4 min, schodź −10: ostrzeżenie pojawia się od ok. 190 i znika po powrocie wyżej.
Do decyzji: brak

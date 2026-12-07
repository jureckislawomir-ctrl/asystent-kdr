# Wersja 0.2.17 – zestaw agentów i naprawione testy (bez zmian w działaniu aplikacji)
Status: GOTOWE – Krok 2 nadal czeka na test na tablecie i „ZATWIERDZAM KROK 2”
Rundy poprawek: 0/5 · verify: logika 115/115, odo 42/42, robust 17/17, fit 26/26, praca 11/11, bateria 5/5, dotyk 5/5
Co zrobiono:
- Testy ekranu przepisane na wpis ciśnień przyciskami ± (od 0.2.13 nie działały – szukały klawiatury) i na aktualne zasady WYCOFAJ.
- check_fit, check_praca, check_battery odtworzone w repozytorium (wcześniej leżały poza nim i zaginęły).
- `npm run verify` – jedno polecenie sprawdza wszystko i pokazuje tylko błędy; bramka nie wypuszcza agenta z czerwonymi testami.
- Subagent „tester” (.claude/agents/tester.md) i zasady pętli w CLAUDE.md (rozdz. 6).
- Karta roty ma ukryte atrybuty data-* dla testów – na ekranie nic się nie zmienia.
Sprawdź na tablecie: nic nowego – aplikacja pokaże „Dostępna nowa wersja”, zaktualizuj, kiedy nie ma akcji.
Do decyzji: brak

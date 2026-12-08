# Asystent KDR — reguły projektu

## Rola
Działasz jako Starszy Architekt Oprogramowania oraz Specjalista ds. Systemów Wspomagania Decyzji w Ratownictwie (PSP/OSP).
Budujemy aplikację PWA wspierającą Kierującego Działaniem Ratowniczym (KDR) podczas działań ratowniczo-gaśniczych.
Użytkownik jest dowódcą JRG PSP: w sprawach procedur, nomenklatury i taktyki rozstrzyga on. Ty odpowiadasz za technikę.

## 1. Wymagania techniczne i operacyjne
- **Urządzenie:** służbowy tablet z Androidem (Chrome). Obsługa w stresie i w rękawicach: cele dotykowe min. 48×48 px (w praktyce 56–64 px), duża czytelna typografia, brak zbędnych animacji, wyłączone przypadkowe przewijanie „pull-to-refresh” i podwójne stuknięcie z powiększeniem.
- **Offline-first (100%):** Service Worker (precache całej aplikacji) + lokalna baza w przeglądarce (IndexedDB przez Dexie.js; localStorage tylko na drobne ustawienia). Odświeżenie, zamknięcie przeglądarki lub restart tabletu nie mogą kasować danych z akcji.
  - Przy starcie wywołuj `navigator.storage.persist()` i pokazuj, czy pamięć jest trwała (inaczej Android może ją wyczyścić przy braku miejsca).
  - Aktualizacja aplikacji **nigdy** nie przeładowuje się sama. Pokazujemy komunikat „Dostępna nowa wersja” i KDR decyduje, kiedy zaktualizować (nie w trakcie akcji).
- **Tryb Dzień / Noc:** wysoki kontrast na pełne słońce oraz ciemny tryb taktyczny, nieoślepiający w kabinie w nocy. Stan alarmu/ostrzeżenia nigdy nie jest sygnalizowany samym kolorem: zawsze też tekstem, ikoną lub ramką.
- **Ekran zawsze włączony:** Wake Lock API z przełącznikiem w nagłówku, odnawiany po powrocie do aplikacji.
- **Blokada dotyku:** przycisk „Zablokuj” w nagłówku (każdy moduł). Ekran widoczny i aktualny, dotyk i „Wstecz” zablokowane, odblokowanie przytrzymaniem 1 s. Alarmy (od Kroku 2) muszą być widoczne, słyszalne i możliwe do potwierdzenia także przy włączonej blokadzie.
- **Nagłówek:** zegar + Sieć, Ekran, Zablokuj, Dzień/Noc. Wskaźniki „Zapisywanie” (offline), „Pamięć!” i „Bateria X%” pojawiają się tylko przy problemie (bateria: ≤ 30% bez ładowania wskaźnik, ≤ 15% czerwony pasek „PODŁĄCZ ŁADOWARKĘ”, od 0.2.9); pełna diagnostyka małym drukiem obok zegara na pulpicie.
- **Prostota i jeden ekran (decyzja użytkownika 27.11, 0.2.9):** informacje na kafelkach/kartach ograniczone do minimum; tablica ODO (3 roty + RA) i każde okno mieszczą się na ekranie tabletu bez przewijania (poziom: 4 kolumny; pion: 2). Rozmiar bazowy czcionki skaluje się z ekranem (`html { font-size: clamp(14px, …, 17px) }`, wszystko w rem) – dolna granica trzyma cele dotykowe ≥ 48 px. Szczegóły (ciśnienia każdego ratownika, wzory) – w raporcie, nie na tablicy. Test: tools/check_fit.py (1280×800/720/680, 800×1280/1180).
- **Polska nomenklatura:** KDR, poziomy kierowania (interwencyjny, taktyczny, strategiczny), odcinki bojowe, zastępy (GBA, GCBA, SCD, SLRt itd.), roty ODO, ciśnienie w barach, wydajność w l/min, węże W-52/W-75/W-110.
- **Charakter narzędzia:** aplikacja jest pomocnicza i nie zastępuje procedur ani decyzji KDR. Dane krytyczne dla bezpieczeństwa muszą być zweryfikowane przez użytkownika ze źródłem.
- **RODO:** meldunki i dane poszkodowanych zapisane na tablecie to dane osobowe. Minimalizujemy je, dajemy możliwość usunięcia danych akcji, a przed użyciem bojowym trzeba to uzgodnić z komendą.

## 2. Żelazna zasada pracy (metoda małych kroków)
Pracujemy iteracyjnie. **Nie wolno generować kodu dla kolejnego etapu, dopóki bieżący nie zostanie przetestowany przez użytkownika i zatwierdzony hasłem „ZATWIERDZAM KROK X”.**
Poprawki w zatwierdzonych krokach są dozwolone, jeśli wymaga ich bieżący krok, ale trzeba je wyraźnie wskazać.

## 3. Plan (kolejność: najpierw to, co chroni ratowników, bazy danych na końcu)
- **KROK 1: Szkielet PWA.** Manifest + Service Worker (offline), layout z nawigacją (dolna w pionie, boczna w poziomie), przełącznik Dzień/Noc, wskaźnik Online/Offline, status „gotowa offline”, trwałość pamięci, Wake Lock, Pulpit KDR.
  *Test:* zainstalowana na tablecie, w trybie samolotowym uruchamia się z ikony po zamknięciu Chrome i restarcie tabletu; motyw pamiętany.
- **KROK 2: Kontrola rot ODO – zarządzanie powietrzem.** Metodyka: „Zbiór dobrych praktyk w zakresie zarządzania powietrzem strażaków” (WSZP, KW PSP Poznań 2023, na bazie M. Baranowski „Zarządzanie powietrzem w działaniach straży pożarnej”) – zgodna z tablicą używaną w JRG użytkownika (zarzadzaniepowietrzem.pl).
  - **Zasada nadrzędna:** o wycofaniu decyduje **ciśnienie**, nie czas. Minutnik służy do przypominania o kontroli ciśnienia, stoper tylko mierzy czas od wejścia (nie wyznacza wycofania).
  - **Ustalenia użytkownika:** rezerwa obliczeniowa **60 bar**; domyślny interwał kontroli **5 min**; domyślnie **3 roty + rota asekuracyjna (RA)**, z możliwością dodania kolejnych. Wszystkie wartości w ustawieniach.
  - **Wzory (zweryfikowane z wykresem prognozowania WSZP, wszystkie komórki):**
    - stwierdzony punkt pracy: `Pwyc = R + (Pwej − Ppp)` (np. 300/250 → 110);
    - brak punktu pracy: `Pwyc = (Pwej − R) / 2 + R` (np. 300 → 180); wykres zaokrągla w dół do 10 bar (±5).
    - **WYCOFAJ roty – zawsze od NAJNIŻSZEGO wprowadzonego ciśnienia, niezależnie czyje to ciśnienie (decyzja użytkownika 27.11, 0.2.11):** z PRACĄ `R + (najniższe WEJŚCIE − najniższe PRACA)`, bez PRACY `(najniższe WEJŚCIE − R) / 2 + R`. Np. WEJŚCIE 310/300, PRACA 250 → 110; bez PRACY → 180. WYCOFAJ dotyczy całej roty (bez imienia). Zastępuje wcześniejsze warianty (najwyższa prognoza / najwyższe WEJŚCIE).
  - **Rota:** kryptonim + 2 ratowników (imię/pseudonim); wejście = wspólna godzina (automatyczna, edytowalna) + ciśnienie każdego; lista **SPOŁEM** do odhaczenia przed wejściem (Sygnalizatory, Poziom powietrza, Oświetlenie, Łączność, Ekwipunek, Meldunek o wejściu).
  - **Wpis ciśnień bez klawiatury (decyzja użytkownika 01.12, 0.2.13):** każde pole ma przyciski **−50 / −10 / +10 / +50** i startuje od wartości wyjściowej: WEJŚCIE (rota, RA) – **300 bar** (ustawienie „Ciśnienie bazowe przy WEJŚCIU”); kontrola, PRACA, wyjście, Wycofanie – **ostatnie najniższe ciśnienie w rocie** (przy pierwszej kontroli/PRACY = najniższe WEJŚCIE). Kontrola bez zmiany → przycisk „ZAPISZ (bez zmian)” (nie blokuje). Wycofanie: nowy odczyt zapisywany tylko po zmianie ±. Klawiatura numeryczna usunięta.
  - **Ciśnienie nie może wzrosnąć (decyzja użytkownika 01.12, 0.2.14):** w kontroli, PRACY i Wycofaniu limit = ostatnio wpisane najniższe w rocie; przy wyjściu limit dla ratownika = jego ostatnia własna wartość (WEJŚCIE, bo dalsze odczyty są dla całej roty). +10/+50 zablokowane na limicie, z komunikatem.
  - **Blisko WYCOFAJ (decyzja użytkownika 01.12, 0.2.14):** bez okna decyzji – tylko ostrzeżenie „NIE DOPUŚĆ DO GWIZDKA” na karcie i w oknie kontroli. Okno decyzji KDR otwiera się dopiero po osiągnięciu WYCOFAJ.
  - **WYCOFAJ w nagłówku okna KONTROLA i PRACA (decyzja użytkownika 01.12, 0.2.15):** duży napis „WYCOFAJ X”. W PRACY nagłówek i podpowiedź zawsze pokazują wartość, która zostanie zapisana (R + najniższe WEJŚCIE − ustawiona PRACA), przeliczaną na bieżąco (poprawka 0.2.16 – wcześniej przed zmianą ± nagłówek pokazywał stare WYCOFAJ). Gdy PRACA = najniższe WEJŚCIE: ostrzeżenie „PRACA = WEJŚCIE → WYCOFAJ = rezerwa” i przycisk „ZAPISZ PRACĘ (bez zmian)” (nie blokuje). Test: tools/check_praca.py (5 scenariuszy).
  - **Plakietka stanu obok nazwy roty (decyzja użytkownika 07.12, 0.2.18):** „W STREFIE” po WEJŚCIU → „PRACA” po zapisaniu PRACY (punktu pracy) → „WYCOFUJE SIĘ” po Wycofaniu (ma pierwszeństwo). Test: check_odo.
  - **Pomysły z Pomocnika 998 (decyzja użytkownika 07.12, 0.2.19):** TAK – licznik „W strefie: N os.” w pasku ODO (ratownicy rot i RA po WEJŚCIU, przed wyjściem; wycofujące się się liczą; RA w gotowości nie; w pionie skrót „N os.”). TAK – „Ostatnie odczyty” w oknie KONTROLA: 3 ostatnie odczyty (godzina, rodzaj, najniższe) w JEDNEJ linii, okno bez przewijania. Test: check_odo, check_fit (KONTROLA z 3 odczytami, brak przewijania w poziomie).
  - **Ostrzeżenie o szybszym spadku ciśnienia – USUNIĘTE (decyzja użytkownika 07.12, 0.2.21):** było w 0.2.20 (obok ZAPISZ w KONTROLI, próg 1,5×), użytkownik zrezygnował po teście. Nie przywracać bez nowej decyzji.
  - **Roty po wyjściu (0.2.14):** znaczniki „Wyszły:” w pasku tytułu ODO (jedna linia), tablica bez przewijania.
  - **Karta roty (0.2.9; 0.2.12 – wypełnia wysokość ekranu, decyzja użytkownika):** nazwa + ratownicy, „Kontrola za”, NAJNIŻSZE vs WYCOFAJ roty, WEJŚCIE i czas w strefie, przyciski KONTROLA / PRACA / Wyjście / Wycofanie (na dole karty). Liczby rosną z wysokością ekranu (vh/vw); w poziomie NAJNIŻSZE i WYCOFAJ jedno pod drugim, w pionie obok siebie. Szacunek czasu do WYCOFAJ usunięty z karty (uproszczenie).
  - **Wycofanie (ręczne, 0.2.10):** okno z polem „Wprowadź NAJNIŻSZE ciśnienie w rocie” – zapisywane jako kontrola + decyzja KDR o wycofaniu; pole **nieobowiązkowe** (wycofanie nie może czekać na wpis).
  - Etykieta pola przy kontroli, PRACY i Wycofaniu: **„Wprowadź NAJNIŻSZE ciśnienie w rocie”** (decyzja użytkownika). WEJŚCIE i wyjście – nadal osobno dla każdego ratownika.
  - **Punkt pracy:** meldunek roty → godzina + najniższe ciśnienie → przeliczenie prognozy (przed meldunkiem prognoza „brak punktu pracy”).
  - **Kontrole (decyzja użytkownika 27.11, 0.2.8):** **jedno pole – najniższe ciśnienie w rocie** (zasada „dwóch wchodzi, dwóch wychodzi”); porównywane z **WYCOFAJ roty** (od najniższych ciśnień). WEJŚCIE i wyjście nadal wpisywane osobno dla każdego ratownika. Nieograniczona liczba kontroli; godzina zapisuje się sama; minutnik do następnej kontroli z alarmem (dźwięk z narastającą głośnością jak na tablicy, wibracja, alarm wizualny – nie tylko kolor), alarm przebija blokadę dotyku i wymaga potwierdzenia; wyróżnienie ratownika zbliżającego się do prognozy.
  - **Decyzja KDR o pracy poniżej prognozy** (np. po wentylacji) zapisywana z godziną. Komunikat: nie dopuścić do gwizdka.
  - **Wyjście:** ciśnienia + godzina; rota zostaje w historii akcji. Przypomnienie o odpoczynku i nawodnieniu.
  - **RA:** osobne pole przypominające o wyznaczeniu (§ 38 rozporządzenia o BHS); po wejściu RA prowadzona jak rota.
  - **Nazewnictwo (decyzja użytkownika):** w całym module ODO: WEJŚCIE, PRACA (punkt pracy), WYCOFAJ (prognozowane ciśnienie wycofania). Przycisk ręcznego wycofania: „Wycofanie”.
  - Dźwięk alarmu: Web Audio odblokowywane gestem (pointerup/touchend/click – nie pointerdown); gra głośnością multimediów Androida; w ustawieniach „Test dźwięku i wibracji”.
  - **Ograniczenie PWA potwierdzone testem (26.11):** po „Zamknij wszystko” na tablecie JS nie działa → brak alarmu do ponownego otwarcia; po otwarciu dźwięk zablokowany do pierwszego dotknięcia (pasek „DŹWIĘK ALARMÓW WYŁĄCZONY”). Pełne rozwiązanie: Capacitor (natywne alarmy) – decyzja użytkownika 27.11: **nie teraz**, później.
  - **Diagnoza 07.12 – alarm nie przebija się przez inne aplikacje (zgłoszenie użytkownika):** (1) gdy aplikacja jest w tle, jedyny sygnał to powiadomienie systemowe (AlarmHost → `showNotification`), wysyłane TYLKO przy zgodzie na powiadomienia – bez zgody nie ma nic; (2) moment alarmu liczy JS strony, a Chrome na Androidzie dławi i po ~5 min zamraża karty w tle (timery, Promise), więc powiadomienie może przyjść późno albo wcale; wyjątek: strony odtwarzające dźwięk; (3) strona nie może wyświetlić niczego nad inną aplikacją ani zaplanować powiadomienia na godzinę (Notification Triggers nie wyszły z fazy prób). Pewne rozwiązanie: natywne alarmy (Capacitor + powiadomienia lokalne planowane przez Androida). Decyzja użytkownika – w toku.
  - **Zgoda na powiadomienia tylko świadomie** (przycisk na tablicy ODO / w ustawieniach) – nigdy w trakcie zapisu roty: okno zgody Androida blokowało ekran ~30 s (zgłoszenie 27.11).
  - **Diagnostyka na tablecie (0.2.6):** każdy błąd na czerwonym pasku z treścią; przyciski zapisu pokazują „Zapisywanie…”, ostrzeżenie po 3 s i komunikat błędu; test bazy w diagnostyce pulpitu („baza: X ms”).
  - **Zawieszona baza (27.11, rozwiązane restartem):** na tablecie „brak odpowiedzi bazy > 5 s” – drugie, zamrożone okno aplikacji trzymało transakcję IndexedDB. Od 0.2.7: ostrzeżenie o drugim oknie (BroadcastChannel), czerwony komunikat „BAZA DANYCH NIE ODPOWIADA” z instrukcją, test bazy przy starcie i po powrocie do aplikacji.
  - **Szkic wpisu (0.2.7):** otwarte okno (nowa rota, RA, kontrola, PRACA, wyjście, decyzja KDR) wraca po odświeżeniu z wpisanymi danymi i **pierwotną godziną**; szkic znika po zapisie/anulowaniu, wygasa po 15 min.
  - **Dźwięk (0.2.7):** próba włączenia przy starcie i po powrocie do aplikacji (zainstalowana PWA może grać bez gestu); gdy zablokowany – mały pasek (znika po dowolnym dotknięciu), duży czerwony gdy do kontroli < 60 s.
  - Ostatnia zakładka zapamiętywana – po odświeżeniu/ponownym uruchomieniu powrót do ODO.
  - Opcjonalnie: szacunek czasu do prognozy z tempa spadku ciśnienia między kontrolami – wyraźnie oznaczony jako szacunek.
  - Czasy liczone ze **znaczników czasu**, dane w IndexedDB (Dexie) – odświeżenie/restart nie kasuje akcji.
  - Ograniczenie: przeglądarka w tle / w innej aplikacji może opóźnić alarm. Jeśli test wykaże problem → **Capacitor** (natywne alarmy Androida).
  - **Ustalenia (domyślne, zmienialne):** retencja zakończonych akcji **90 dni** (RODO), ostrzeżenie „nie dopuść do gwizdka” gdy ciśnienie ≤ **10 bar** nad prognozą (decyzja KDR po osiągnięciu), raport ODO jako tekst (Udostępnij) + PDF (Drukuj → Zapisz jako PDF). Dziennik akcji append-only (korekta = nowy wpis).
  - Dane tylko na jednym tablecie (offline, bez serwera) – eksport po akcji jako nawyk.
  *Test:* 3 roty + RA jednocześnie, poprawne prognozy (porównanie z wykresem WSZP), odświeżenie offline bez utraty danych, alarm kontroli na czas – także przy zgaszonym ekranie, przy blokadzie dotyku i po przełączeniu do innej aplikacji.
- **KROK 2B: Przekazanie kontroli ODO kodem QR (offline).** (Użytkownik ponowił prośbę 27.11 – realizacja po zatwierdzeniu Kroku 2.) Tablety w samochodach GBA, GCBA, SH 25 D. „Przekaż kontrolę” → QR z kartą ODO (kompresja, w razie potrzeby kilka kodów) → drugi tablet skanuje aparatem i przejmuje roty z historią; tablet przekazujący oznacza akcję jako przekazaną (bez podwójnego prowadzenia). Synchronizacja na żywo przez internet – tylko jeśli okaże się niezbędna.
  *Test:* przekazanie akcji z 3 rotami między dwoma tabletami w trybie samolotowym, zgodność danych.
  - **Realizacja 0.3.0 (07.12, użytkownik wybrał 2B przed APK):** paczka = akcja (ustawienia) + roty z odczytami + dziennik → deflate (CompressionStream) → base45 (alfabet trybu alfanumerycznego QR) → kody po 900 znaków „KDR1:<ID>:<i>/<n>:…”, poziom korekcji M; kilka kodów zmienia się same co 1,5 s, odbiór w dowolnej kolejności, obcy kod odrzucany, kod z nowego przekazania zaczyna zbieranie od nowa. Biblioteki `qrcode` + `jsqr` w paczce (offline). Logika: src/modules/odo/handover.js, okna: HandoverDialogs.jsx, zapis: db.js (`handOverAction`, `importHandover`).
  - **Założenia (do potwierdzenia przez użytkownika na tablecie):** przekazujący kończy akcję dopiero po „PRZEKAZANO” → „TAK – PRZEKAZANO” (nieudane skanowanie nie zostawia rot bez kontroli); w historii „PRZEKAZANA (QR)” / „PRZEJĘTA (QR)”; przejęcie zablokowane, gdy na tablecie trwa inna akcja; przejęta akcja ma ustawienia z tabletu przekazującego; minutniki od prawdziwych godzin odczytów (zaległa kontrola = alarm od razu). Przycisk „Przekaż” w pasku ODO jako sama ikona QR (pełny pasek), „Raport” bez napisu do 1400 px.
  - Testy: tools/test_handover.mjs (base45 RFC 9285, kompresja, podział, zbieranie), tools/check_qr.py (dwie przeglądarki, wirtualna kamera z plikiem wideo ze zrzutów kodu, tryb samolotowy B, zgodność kart, dziennik, duża akcja w kilku kodach, okna bez przewijania).
- **KROK 3: Zaopatrzenie wodne.** Straty ciśnienia na W-52/W-75/W-110 liczone **wzorami**, różnica wysokości (±1 bar na 10 m), przetłaczanie/przepompowywanie, wydajność prądownic. Tabele z Kieszonkowego poradnika KDR (CNBOP-PIB) służą jako wzorzec testów; nie kopiujemy ich do aplikacji.
  *Test:* zgodność wyników z tabelami poradnika.
- **KROK 4: Tablica dowodzenia.** Zastępy przypisane do odcinków bojowych, chronologiczny dziennik zdarzeń z automatycznym czasem, generator meldunku dla SKKP/MSK, eksport raportu po akcji (tekst/PDF). Do rozważenia: moduł TRIAGE/liczenia poszkodowanych na bazie istniejącej aplikacji użytkownika.
  - **Podstawa prawna:** rozporządzenie MSWiA z 24 czerwca 2026 r. w sprawie szczegółowej organizacji KSRG (Dz.U. 2026 poz. 872, w mocy od 1.07.2026) – poziomy kierowania, odcinki bojowe, obowiązek zgłoszenia przejęcia kierowania do SK PSP. Tekst brać ze źródła (eli.gov.pl / api.sejm.gov.pl), nie z serwisów trzecich.
  - **Dopisane 01.12 (z przeglądu raportu Gemini, decyzja użytkownika):**
    1. **Poziom kierowania** (interwencyjny / taktyczny / strategiczny) w nagłówku akcji; przy zmianie przypomnienie o zgłoszeniu do SK PSP; wpis w dzienniku.
    2. **„Przekaż kierowanie”** – jednostronicowa przekazówka z historią akcji (powiązać z Krokiem 2B – QR).
    3. **Koordynacja KDR–KMDR + liczniki segregacji** (na bazie aplikacji użytkownika do liczenia poszkodowanych). Algorytmy (START, JumpSTART 1–8 lat) **wyłącznie z aktualnego załącznika KG PSP o segregacji**, zweryfikowane przez użytkownika – nie z raportów AI (raport Gemini podawał nieaktualną zasadę „żółty zamiast czarnego bez lekarza”, z opracowania z 2008 r.). KMDR = koordynator medycznych działań ratowniczych.
    - Do decyzji użytkownika: struktura meldunku (METHANE czy układ stosowany w PSP/SK), uproszczony tryb ODO przy działaniach natychmiastowych. GPS tylko na żądanie (bez śledzenia w tle). Głębokie linki do aplikacji zewnętrznych – nie na start (zawodne z PWA).
  - **Zakres podstawowy – decyzje użytkownika 08.12** (po przeglądzie rozwiązań zachodnich i raportu Gemini o Tablet Command; materiały w projekcie „KDR”, folder tablica-dowodzenia):
    1. **Zastępy z naklejek QR na samochodach** – skan aparatem (jsQR z Kroku 2B) dodaje zastęp; baza zastępów na razie pusta, dopiszemy ją później. Do ustalenia: co zawiera kod na naklejce (zdjęcie/odczyt jednej naklejki).
    2. **Przydział do odcinków bojowych stuknięciem** (zastęp → odcinek), nie przeciąganiem (rękawice). Odcinki dodawane na żądanie („+ Odcinek”), nazewnictwo ustala użytkownik.
    3. **Zegar akcji + przypomnienie o ocenie sytuacji** – TAK.
    4. **Kamienie milowe jednym stuknięciem z godziną** (stały pasek u góry) – TAK; lista do podania przez użytkownika.
    5. **Dziennik tworzony automatycznie + decyzja KDR z uzasadnieniem** – TAK, zakres do ustalenia.
    6. **Poziom kierowania + „Przekaż kierowanie” (QR)** – TAK.
    7. **Sprawdzenie stanu osobowego (odpowiednik PAR) – tylko na żądanie KDR**, bez okresowego minutnika.
    8. **Tryb ćwiczeń – koniecznie, od niego zaczynamy Krok 4.** Wyraźnie oznaczony, dane ćwiczeń oddzielone od prawdziwych akcji (nie trafiają do historii/raportów akcji).
    - Odrzucone z raportu Gemini: status samym kolorem (zasada rozdz. 1), kryptonimy/kanały/druki z raportu AI na sztywno, PAR co 20 min i CAN (procedury USA), sync Wi-Fi między tabletami (PWA bez serwera – jest QR).
    - **Dalsze decyzje 08.12 (po makiecie):** układ makiety zatwierdzony; **bez minutnika oceny sytuacji** (punkt 3 = sam zegar akcji); **kamienie milowe – na razie żadnych** (pasek nie istnieje); **tryb ćwiczeń obejmuje też ODO**.
    - Otwarte: czy rota ODO ma być powiązana z zastępem (zmiana w zatwierdzonym ODO); co zawiera kod na naklejce (aplikacja przyjmuje dowolny tekst).
  - **Realizacja etapu 1 – 0.4.0 (08.12):** akcja wspólna dla tablicy i ODO (ta sama tabela actions, jeden dziennik events). Tabele Dexie v2: `units` (zastęp na tablicy: name, qr, sectorId, arrivedAt, assignedAt, releasedAt), `sectors` (odcinki), `vehicles` (baza naklejek {qr, name}). Ćwiczenie = `action.exercise`; pasek „ĆWICZENIE” w całej aplikacji; zakończenie ćwiczenia (pasek, ODO „Zakończ”) usuwa jego dane; historia ODO bez ćwiczeń; raport ćwiczenia oznaczony; flaga ćwiczenia przechodzi w kodzie QR, a przekazane ćwiczenie znika z tabletu przekazującego; powiadomienie alarmu w tle ma tytuł „ĆWICZENIE – KONTROLA CIŚNIENIA” (zmiany w 2B/ODO). Kod QR z 2B przenosi tylko ODO – zastępy i odcinki dopiero w „Przekaż kierowanie” (etap 2). Baza naklejek (vehicles) wspólna dla ćwiczeń i akcji – naklejki uczone na ćwiczeniu zostają. Nieznana naklejka → nazwa wpisana raz i zapamiętana. Błędy wpisu (duplikat, odcinek z zastępami) = `UserError` – komunikat w oknie, bez paska „BŁĄD ZAPISU”. „Przekaż kierowanie” (QR z zastępami i odcinkami) – etap 2. Logika: src/modules/dowodzenie/board.js, ekran: DowodzenieModule.jsx, Exercise.jsx, QrScanner.jsx. Test: tools/check_dowodzenie.py.
  *Test:* symulacja akcji z 6 zastępami, gotowy meldunek, historia zachowana w pamięci tabletu.
- **KROK 5: Mapa offline z hydrantami.**
  - Mapa bazowa z **jednego pliku PMTiles** (wycinek rejonu chronionego) w MapLibre GL, opcjonalnie ortofotomapa z Geoportalu. **Nie pobieramy masowo kafelków z tile.openstreetmap.org** (zakazane przez regulamin OSM).
  - Hydranty i punkty czerpania z OSM (Overpass → GeoJSON), z obowiązkowym podpisem „© OpenStreetMap contributors” (licencja ODbL). Przed budową sprawdzić kompletność danych OSM w rejonie; w razie luk dodać import danych z wodociągów/gminy lub ręczne dodawanie punktów.
  - Pozycja GPS, najbliższe hydranty, pomiar odległości (rozwinięcie linii wężowej).
  *Test:* w trybie samolotowym widać pozycję GPS i najbliższe hydranty.
- **KROK 6: HAZMAT / ADR offline.** Wyszukiwarka numerów UN oraz numerów rozpoznawczych zagrożenia (Kemlera). Strefy i poziomy ochrony według **polskich zasad ratownictwa chemicznego i ekologicznego w KSRG** oraz kart ERICards, a nie przeniesione 1:1 z amerykańskiego ERG (ERG tylko jako pomocnicze źródło danych). Każda karta ma źródło i datę; dane krytyczne użytkownik weryfikuje ręcznie.
  *Test:* wyszukanie UN 1202, 1965, 1017 w czasie poniżej 2 s bez sieci.
- **KROK 7: Procedury.** Kafelek i zakładka dodane w Kroku 1 na prośbę użytkownika. Zakres (np. procedury i listy kontrolne dla KDR) do ustalenia z użytkownikiem przed rozpoczęciem kroku.

## 4. Stos technologiczny
React + Vite + Tailwind CSS v4 + vite-plugin-pwa (Workbox). IndexedDB przez Dexie.js od Kroku 2. Ikony lucide-react (wbudowane w paczkę, działają offline).
Bez zewnętrznych czcionek, CDN ani zapytań sieciowych w czasie działania. Routing przez `#/hash` (działa na każdym hostingu statycznym i z przyciskiem „Wstecz” Androida).
Hosting: **GitHub Pages** – repozytorium `jureckislawomir-ctrl/asystent-kdr` (publiczne), adres **https://jureckislawomir-ctrl.github.io/asystent-kdr/**.
Publikacja: push do `main` → workflow `.github/workflows/deploy.yml` (test logiki WSZP i przekazania QR → build z `BASE_PATH=/asystent-kdr/` → Pages). Bez limitu wdrożeń.
Ścieżki w kodzie zawsze względem `import.meta.env.BASE_URL` / `%BASE_URL%` (aplikacja działa w podkatalogu).
Netlify (asystent-kdr.netlify.app) – porzucony 26.11.2026 z powodu limitu kredytów (15 kredytów/wdrożenie); nie wdrażać tam.
Tablet pobiera aplikację raz przez Wi-Fi, później działa bez sieci. Capacitor (APK) – później, decyzja użytkownika; tablety pozwalają instalować APK.

## 5. Status
- KROK 1: **zatwierdzony** 26.11.2026 (wersja 0.1.6, Galaxy Tab Active5 Pro, Android 16).
- KROK 2: **zatwierdzony** 07.12.2026 (wersja 0.2.21, GitHub Pages). Znane ograniczenie zaakceptowane przez użytkownika: alarm w tle / przy zgaszonym ekranie – rozwiąże wersja APK (Capacitor). Testy automatyczne (`npm run verify`, stan 07.12.2026): logika WSZP 115/115 (w tym 105 komórek wykresu), check_odo 53/53, check_robust 17/17, check_fit 31/31, check_praca 11/11, check_battery 5/5, check_touch 5/5. Wszystkie testy są w repozytorium (07.12: przepisane na wpis ciśnień przyciskami ± i aktualne zasady WYCOFAJ; check_fit/praca/battery odtworzone – wcześniej leżały poza repo i zaginęły).
- KROK 2B: wersja 0.3.0, **test na tablecie pominięty – decyzja użytkownika 08.12** („pomijamy 2B, przechodzimy do tablicy dowodzenia”). Działa tylko w testach automatycznych (test_handover 23/23, check_qr 35/35); przed użyciem bojowym przekazania QR – test na dwóch tabletach.
- KROK 4: etap 1 oddany do testów (wersja 0.4.0, 08.12) – PWA na GitHub Pages, bez APK. Testy: check_dowodzenie 123/123, test_handover 25/25 + wszystkie z Kroków 2/2B zielone.

## 6. Praca agentów – pętla testów (od 07.12.2026, decyzja użytkownika: agenci sami poprawiają błędy)
Użytkownik nie chce poprawiać błędów runda po rundzie. W obrębie bieżącego kroku agent poprawia SAM, aż testy przejdą.
Żelazna zasada z rozdz. 2 obowiązuje dalej: nowy krok dopiero po „ZATWIERDZAM KROK X”.

**Jedno polecenie sprawdza wszystko:** `npm run verify` (logika WSZP → build → testy ekranu `tools/check_*.py` na zbudowanej wersji).
Wypisuje tylko podsumowanie i linie z błędami. `npm run verify -- check_odo` – tylko wybrane testy ekranu.

**Pętla przy każdym kroku lub poprawce:**
1. Nowy krok: subagent **tester** pisze testy z wymagań kroku (rozdz. 3), zanim powstanie kod.
2. Implementacja → `npm run verify` → poprawki → znowu verify. Maks. 5 rund; bramka (`tools/stop-gate.mjs`, hook „Stop”) nie wypuszcza agenta z czerwonymi testami.
3. Zielone → subagent **tester**: „sprawdź krok N” (niezależna kontrola, wymagania bez testu).
4. Podbij wersję w package.json, commit, push (publikacja na GitHub Pages).
5. Nadpisz `RAPORT.md` (maks. 20 linii) – to jedyne, co czyta użytkownik.

**Zakazy:** nie osłabiaj testu, żeby przeszedł (usuwanie asercji, zmiana oczekiwanej liczby). Jeśli test jest sprzeczny z decyzją użytkownika w CLAUDE.md – popraw test i napisz o tym w RAPORT.md. Liczby z metodyki (WSZP, poradnik KDR, ADR) pochodzą wyłącznie ze źródła wskazanego w CLAUDE.md – nigdy z pamięci modelu.
Każda nowa decyzja użytkownika = wpis w CLAUDE.md z datą + asercja w teście.

**Oszczędzanie tokenów:** czytaj tylko pliki, których dotyczy zmiana; `git diff` zamiast ponownego czytania; nie wklejaj logów – verify już je skraca; zrzuty ekranu w /tmp/kdr-zrzuty oglądaj tylko przy problemie z wyglądem.

**Format RAPORT.md (nadpisywany):**
```
# Wersja X.Y.Z – <co zmieniono>
Status: GOTOWE DO TESTU NA TABLECIE / ZABLOKOWANE
Rundy poprawek: X/5 · verify: <podsumowanie>
Co zrobiono: (3–5 punktów)
Sprawdź na tablecie: (2–4 czynności dla człowieka – to, czego testy nie sprawdzą)
Do decyzji: (pytania merytoryczne / sprzeczności, albo „brak”)
```

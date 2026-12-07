"""Krok 2B – przekazanie kontroli ODO kodem QR między dwoma tabletami (dwie osobne przeglądarki).
Tablet A pokazuje kod → zrzut kodu → wirtualna kamera tabletu B (plik wideo) → B skanuje w trybie samolotowym,
przejmuje roty z historią → zgodność danych → A potwierdza PRZEKAZANO i kończy akcję. Także: duża akcja (kilka kodów),
blokada przy trwającej akcji, okna bez przewijania. Uruchom: python3 tools/check_qr.py URL [katalog_zrzutów]"""
import os
import subprocess
import tempfile
from e2e_common import *

SIZES = [(1280, 800), (1280, 720), (1280, 680), (800, 1280), (800, 1180)]
TMP = tempfile.mkdtemp(prefix="kdr-qr-")


def capture_codes(page):
    """Zrzuty wszystkich kodów QR z okna „Przekaż” (przy kilku kodach czeka, aż przewiną się wszystkie)."""
    box = dlg(page).locator("[data-qr-kod]")
    page.wait_for_function("() => (document.querySelector('[data-qr-kod]')?.dataset.qrKod || '').includes('/')")
    n = int(box.get_attribute("data-qr-kod").split("/")[1])
    shots = {}
    for _ in range(n * 20):
        k = int(box.get_attribute("data-qr-kod").split("/")[0])
        if k not in shots:
            page.wait_for_timeout(150)
            shots[k] = f"{TMP}/kod-{len(os.listdir(TMP))}-{k}.png"
            box.screenshot(path=shots[k])
        if len(shots) == n:
            break
        page.wait_for_timeout(250)
    return n, [shots[k] for k in sorted(shots)]


def make_video(pngs):
    """Plik .y4m dla wirtualnej kamery Chrome: każdy kod przez 1,5 s, białe tło 1280×720."""
    out = f"{TMP}/kamera-{len(os.listdir(TMP))}.y4m"
    args = ["ffmpeg", "-loglevel", "error", "-y"]
    for p in pngs:
        args += ["-loop", "1", "-t", "1.5", "-i", p]
    flt = "".join(f"[{i}:v]scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:white,setsar=1,fps=10[v{i}];" for i in range(len(pngs)))
    flt += "".join(f"[v{i}]" for i in range(len(pngs))) + f"concat=n={len(pngs)}:v=1:a=0,format=yuv420p[out]"
    subprocess.run(args + ["-filter_complex", flt, "-map", "[out]", out], check=True)
    return out


def tablet_b(p, video):
    b = p.chromium.launch(executable_path=CHROME, args=["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", f"--use-file-for-fake-video-capture={video}"])
    ctx = b.new_context(viewport={"width": 1280, "height": 800}, has_touch=True, permissions=["camera"])
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL)
    page.wait_for_function("navigator.serviceWorker && navigator.serviceWorker.ready.then(() => true)")
    fresh_odo(page)
    page.evaluate("localStorage.setItem('kdr.odo.settings', JSON.stringify({ reserve: 50 }))")  # B ma inną rezerwę domyślną
    ctx.set_offline(True)  # tryb samolotowy
    page.reload()
    page.get_by_role("button", name="Nowa rota – WEJŚCIE").wait_for()
    return b, ctx, page, errors


def scan_and_take(page, n):
    page.get_by_role("button", name="Przejmij kontrolę z innego tabletu (QR)").click()
    wait_ok(lambda: dlg(page).locator("[data-przejecie-podsumowanie]").count() == 1, f"B: kod{'y' if n > 1 else ''} odczytan{'e' if n > 1 else 'y'} aparatem ({n}) w trybie samolotowym", 30000)
    summary = dlg(page).locator("[data-przejecie-podsumowanie]").inner_text() if dlg(page).count() else ""
    dlg(page).get_by_role("button", name="PRZEJMIJ").click()
    page.get_by_role("dialog").wait_for(state="detached", timeout=10000)
    return summary


def board(page):
    return page.evaluate("""() => [...document.querySelectorAll('article[data-rota]')].map(a => [a.dataset.rota, a.dataset.najnizsze, a.dataset.wycofaj, a.dataset.plakietka])""")


with sync_playwright() as p:
    # ---------- tablet A: akcja 3 roty + RA ----------
    bA, ctxA, A, errA = launch(p)
    fresh_odo(A)
    A.get_by_role("button", name="Przejmij kontrolę", exact=True).wait_for()
    A.get_by_role("button", name="Wyznacz rotę asekuracyjną").click()
    dlg(A).get_by_placeholder("Ratownik 1").fill("Adam")
    dlg(A).get_by_placeholder("Ratownik 2").fill("Ola")
    dlg(A).get_by_role("button", name="WYZNACZ RA").click()
    A.wait_for_timeout(300)
    new_rota(A, ["Michał", "Paweł"], [310, 300])
    new_rota(A, ["Kuba", "Tomek"], [300, 300])
    new_rota(A, ["Ewa", "Jan"], [290, 260], spolem=False)
    card(A, "Rota 1").get_by_role("button", name="PRACA", exact=True).click()
    set_pressure(A, 0, 250)
    dlg(A).get_by_role("button", name="ZAPISZ PRACĘ", exact=True).click()
    A.get_by_role("dialog").wait_for(state="detached")
    card(A, "Rota 2").get_by_role("button", name="KONTROLA").click()
    set_pressure(A, 0, 260)
    dlg(A).get_by_role("button", name="ZAPISZ", exact=True).click()
    A.get_by_role("dialog").wait_for(state="detached")
    before = board(A)

    A.get_by_role("button", name="Przekaż kontrolę", exact=True).click()
    n, pngs = capture_codes(A)
    ok(n <= 2, f"A: początek akcji (3 roty + RA, PRACA, kontrola) – {n} kod(y) QR")
    for w, h in SIZES:
        A.set_viewport_size({"width": w, "height": h})
        A.wait_for_timeout(200)
        bad = no_scroll(A)
        ok(not bad and dlg(A).locator("canvas").is_visible() and dlg(A).get_by_role("button", name="PRZEKAZANO").is_visible(),
           f"A: okno „Przekaż” {w}×{h} bez przewijania {bad}")
        A.screenshot(path=f"{OUT}/qr-przekaz-{w}x{h}.png")
    A.set_viewport_size({"width": 1280, "height": 800})

    # ---------- tablet B: skan, podsumowanie, przejęcie ----------
    bB, ctxB, B, errB = tablet_b(p, make_video(pngs))
    for w, h in SIZES:
        B.get_by_role("button", name="Przejmij kontrolę z innego tabletu (QR)").click()
        B.set_viewport_size({"width": w, "height": h})
        B.wait_for_timeout(200)
        ok(not no_scroll(B), f"B: okno „Przejmij” {w}×{h} bez przewijania {no_scroll(B)}")
        dlg(B).get_by_role("button", name="Zamknij").click()
        B.get_by_role("dialog").wait_for(state="detached")
    B.set_viewport_size({"width": 1280, "height": 800})
    summary = scan_and_take(B, n)
    ok("Roty: 3 + RA" in summary and "w strefie: 6 os." in summary and "Rezerwa 60 bar" in summary, f"B: podsumowanie przed przejęciem ({summary!r})")
    wait_ok(lambda: board(B) == before, f"B: roty identyczne jak na A – nazwy, NAJNIŻSZE, WYCOFAJ, plakietki\n     A={before}", 8000)
    if board(B) != before:
        print(f"     B={board(B)}")
    ok(B.locator("[data-w-strefie]").get_attribute("data-w-strefie") == "6", "B: licznik „W strefie: 6 os.”")
    ok(card(B, "Rota 1").get_attribute("data-wycofaj") == "110", "B (rezerwa domyślna 50): przejęta akcja liczy WYCOFAJ z ustawień A – rezerwa 60 → 110")
    B.reload()
    wait_ok(lambda: board(B) == before, "B: po przeładowaniu w trybie samolotowym przejęte roty zostają", 8000)
    ok(card(B, "Rota 1").get_by_text("Michał · Paweł").count() == 1, "B: ratownicy z polskimi znakami")
    B.get_by_role("button", name="Dziennik").click()
    B.get_by_text("Dziennik kontroli ODO").wait_for()
    B.wait_for_timeout(300)
    j = B.locator("main").inner_text()
    for frag in ["PRZEJĘCIE KONTROLI ODO", "PRACA", "kontrola: 260", "SPOŁEM niepełne", "Wyznaczono rotę asekuracyjną"]:
        ok(frag in j, f"B: dziennik zawiera historię z A: {frag}")
    B.get_by_role("button", name="Tablica").click()
    card(B, "Rota 2").get_by_role("button", name="KONTROLA").click()
    ok(field_value(B, 0) == 260 and "kontrola 260" in dlg(B).locator("[data-ostatnie-odczyty]").inner_text(), "B: dalsza kontrola Roty 2 startuje od 260 (ostatnie odczyty z A)")
    dlg(B).get_by_role("button", name="Zamknij").click()

    # blokada – na B trwa już akcja
    ok(B.get_by_role("button", name="Przejmij kontrolę", exact=True).count() == 0 and B.get_by_role("button", name="Przekaż kontrolę", exact=True).count() == 1,
       "B: przy trwającej akcji jest „Przekaż”, nie ma „Przejmij”")

    # ---------- A: PRZEKAZANO → akcja zakończona, bez podwójnego prowadzenia ----------
    dlg(A).get_by_role("button", name="PRZEKAZANO").click()
    dlg(A).get_by_role("button", name="TAK – PRZEKAZANO").click()
    wait_ok(lambda: A.get_by_text("Brak aktywnej kontroli ODO.").count() == 1 and A.locator("article[data-rota]").count() == 0, "A: po PRZEKAZANO brak rot na tablicy (koniec podwójnego prowadzenia)")
    A.get_by_role("button", name="Historia").click()
    wait_ok(lambda: A.locator('[data-historia="przekazana"]').count() == 1, "A: w historii akcja oznaczona „PRZEKAZANA (QR)”")
    A.locator('[data-historia="przekazana"]').click()
    wait_ok(lambda: "PRZEKAZANIE KONTROLI ODO" in A.locator("main").inner_text(), "A: raport akcji zawiera wpis „PRZEKAZANIE KONTROLI ODO”")
    A.get_by_role("button", name="Wróć").click()
    A.get_by_role("button", name="Tablica").click()
    ok(not errA and not errB, f"brak błędów JS {errA + errB}")
    bB.close()

    # ---------- obcy kod QR w oknie skanera ----------
    obcy = f"{TMP}/obcy.png"
    subprocess.run(["node", "-e", f"require('qrcode').toFile('{obcy}', 'https://example.com/menu', {{ width: 600, margin: 4 }}).catch(e => (console.error(e), process.exit(1)))"], check=True)
    bB, ctxB, B, errB = tablet_b(p, make_video([obcy]))
    B.get_by_role("button", name="Przejmij kontrolę z innego tabletu (QR)").click()
    wait_ok(lambda: dlg(B).get_by_text("To nie jest kod przekazania Asystenta KDR.").count() == 1, "B: obcy kod QR – komunikat, bez przejęcia", 20000)
    ok(dlg(B).locator("[data-przejecie-podsumowanie]").count() == 0 and B.locator("article[data-rota]").count() == 0, "B: po obcym kodzie brak podsumowania i rot")
    bB.close()

    # ---------- duża akcja: kilka kodów QR ----------
    fresh_odo(A)
    A.evaluate("""() => new Promise((res, rej) => { const q = indexedDB.open('asystent-kdr'); q.onerror = rej; q.onsuccess = () => {
        const db = q.result, tx = db.transaction(['actions', 'rotas', 'events'], 'readwrite'), t0 = Date.now() - 40 * 60000;
        tx.objectStore('actions').add({ startedAt: t0, endedAt: null, settings: { reserve: 60, intervalMin: 5, marginBar: 10 } }).onsuccess = (e) => {
          const aid = e.target.result;
          for (let k = 0; k < 6; k++) {
            const rd = [{ type: 'entry', at: t0 + k * 60000, p: [300, 300 - k * 10] }];
            for (let j = 1; j <= 30; j++) rd.push({ type: 'check', at: t0 + k * 60000 + j * 60000, p: [300 - k * 10 - j * 4] });
            tx.objectStore('rotas').add({ actionId: aid, kind: 'rota', label: 'Rota ' + (k + 1), members: ['Ratownik ' + (2 * k + 1), 'Ratownik ' + (2 * k + 2)], spolem: {}, status: 'in', createdAt: t0 + k, snoozeUntil: Date.now() + 30 * 60000, readings: rd });
            for (let j = 1; j <= 30; j++) tx.objectStore('events').add({ actionId: aid, rotaId: null, at: t0 + j * 60000 + k, type: 'check', text: 'Rota ' + (k + 1) + ' (Ratownik ' + (2 * k + 1) + ', Ratownik ' + (2 * k + 2) + ') – kontrola: ' + (300 - k * 10 - j * 4) + ' bar (najniższe w rocie). Nr ' + (j * 7919 + k * 104729) % 100000 + '.' });
          }
        };
        tx.oncomplete = () => (db.close(), res()); tx.onerror = rej; } })""")
    A.reload()
    A.locator('article[data-rota="Rota 6"]').wait_for()
    before = board(A)
    A.get_by_role("button", name="Przekaż kontrolę", exact=True).click()
    n, pngs = capture_codes(A)
    ok(n >= 2, f"A: duża akcja (6 rot × 31 odczytów) → {n} kody QR zmieniające się same")
    bB, ctxB, B, errB = tablet_b(p, make_video(pngs))
    scan_and_take(B, n)
    wait_ok(lambda: board(B) == before and len(before) == 6, f"B: duża akcja z {n} kodów identyczna jak na A (6 rot × 31 odczytów)", 8000)
    ok(not errB, f"brak błędów JS {errB}")
    bB.close()
    bA.close()

finish()

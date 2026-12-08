// Krok 2B – test logiki przekazania kodem QR (base45, kompresja, podział na kody, zbieranie, zgodność danych).
// Uruchom: node tools/test_handover.mjs
import { base45Encode, base45Decode, packAction, unpackAction, encodeHandover, parseChunk, createCollector, decodeHandover, summarize } from '../src/modules/odo/handover.js'

let ok = 0
let fail = 0
const check = (c, msg) => (c ? ok++ : (fail++, console.log('BŁĄD: ' + msg)))
const te = new TextEncoder()
const td = new TextDecoder()

// base45 – wektory z RFC 9285
check(base45Encode(te.encode('AB')) === 'BB8', 'base45: AB → BB8')
check(base45Encode(te.encode('Hello!!')) === '%69 VD92EX0', 'base45: Hello!! → %69 VD92EX0')
check(base45Encode(te.encode('base-45')) === 'UJCLQE7W581', 'base45: base-45 → UJCLQE7W581')
check(td.decode(base45Decode('QED8WEX0')) === 'ietf!', 'base45: QED8WEX0 → ietf!')
let threw = false
try { base45Decode('GGW') } catch { threw = true }
check(threw, 'base45: GGW (> 0xFFFF) → błąd')
const rnd = Uint8Array.from({ length: 1001 }, (_, i) => (i * 97 + 13) % 256)
check(base45Decode(base45Encode(rnd)).every((b, i) => b === rnd[i]), 'base45: 1001 bajtów tam i z powrotem')

// akcja z 3 rotami + RA, PRACA, kontrole, wyjście, decyzja
const t0 = Date.UTC(2026, 11, 7, 11, 0)
const M = 60_000
const action = { id: 7, startedAt: t0, endedAt: null, settings: { reserve: 60, intervalMin: 5, marginBar: 10 } }
const rotas = [
  { id: 11, actionId: 7, kind: 'rota', label: 'Rota 1', members: ['Michał', 'Paweł'], spolem: { S: 1, P: 1 }, status: 'in', createdAt: t0, snoozeUntil: null,
    readings: [{ type: 'entry', at: t0, p: [310, 300] }, { type: 'workpoint', at: t0 + 3 * M, p: [250] }, { type: 'check', at: t0 + 8 * M, p: [200] }] },
  { id: 12, actionId: 7, kind: 'rota', label: 'Rota 2', members: ['Kuba', 'Tomek'], spolem: {}, status: 'withdrawing', createdAt: t0 + M, snoozeUntil: t0 + 7 * M,
    readings: [{ type: 'entry', at: t0 + M, p: [300, 300] }, { type: 'check', at: t0 + 6 * M, p: [240] }] },
  { id: 13, actionId: 7, kind: 'rota', label: 'Rota 3', members: ['Ewa', 'Jan'], spolem: {}, status: 'out', createdAt: t0 + 2 * M, exitAt: t0 + 9 * M, snoozeUntil: null,
    readings: [{ type: 'entry', at: t0 + 2 * M, p: [290, 260] }, { type: 'exit', at: t0 + 9 * M, p: [150, 140] }] },
  { id: 14, actionId: 7, kind: 'ra', label: 'RA', members: ['Adam', 'Ola'], spolem: null, status: 'standby', createdAt: t0, snoozeUntil: null, readings: [] },
]
const events = [
  { id: 1, actionId: 7, rotaId: null, at: t0, type: 'action_start', text: 'Rozpoczęcie kontroli ODO. Rezerwa 60 bar, kontrola co 5 min.' },
  { id: 2, actionId: 7, rotaId: 11, at: t0, type: 'entry', text: 'Rota 1 (Michał, Paweł) – WEJŚCIE: 310 / 300 bar. WYCOFAJ roty (bez PRACY): 180 bar. SPOŁEM niepełne – brak: O, Ł, E, M.' },
  { id: 3, actionId: 7, rotaId: 12, at: t0 + 6 * M, type: 'decision_withdraw', text: 'Rota 2 – DECYZJA KDR: WYCOFANIE ROTY.' },
  { id: 4, actionId: 7, rotaId: 13, at: t0 + 9 * M, type: 'exit', text: 'Rota 3 – WYJŚCIE: 150 / 140 bar.' },
  { id: 5, actionId: -1, rotaId: null, at: t0, type: 'probe', text: '' },
]
const pack = packAction({ action, rotas, events, handedAt: t0 + 10 * M })
const codes = await encodeHandover(pack)
check(codes.length === 1, `typowa akcja (3 roty + RA) mieści się w 1 kodzie (${codes.length}, ${codes[0].length} znaków)`)
check(/^KDR1:[0-9A-Z]{4}:1\/1:[0-9A-Z $%*+\-./:]+$/.test(codes[0]), 'kod tylko ze znaków trybu alfanumerycznego QR')

const col = createCollector()
const st = col.add(codes[0])
check(st.complete, 'jeden kod → komplet')
const back = await decodeHandover(col.data())
const u = unpackAction(back)
check(JSON.stringify(u.rotas.map((r) => r.readings)) === JSON.stringify(rotas.map((r) => r.readings)), 'odczyty wszystkich rot identyczne po przekazaniu')
check(u.rotas.map((r) => r.status).join() === 'in,withdrawing,out,standby', 'statusy rot zachowane')
check(u.rotas[1].snoozeUntil === t0 + 7 * M && u.rotas[2].exitAt === t0 + 9 * M, 'odłożenie kontroli i godzina wyjścia zachowane')
check(u.rotas[0].members.join() === 'Michał,Paweł' && u.rotas[0].label === 'Rota 1', 'nazwy rot i ratowników (polskie znaki) zachowane')
check(u.action.settings.reserve === 60 && u.action.settings.intervalMin === 5 && u.action.startedAt === t0, 'ustawienia akcji i początek zachowane')
check(u.events.length === 4 && u.events[1].rotaIndex === 0 && u.events[2].rotaIndex === 1 && u.events[0].rotaIndex === null, 'dziennik (bez wpisów technicznych) z powiązaniem do rot')
check(u.events[1].text === events[1].text, 'treść dziennika identyczna')
check(!u.action.exercise, 'prawdziwa akcja nie staje się ćwiczeniem po przekazaniu')
// Krok 4 (0.4.0): ćwiczenie przekazane kodem QR zostaje ćwiczeniem (poza historią prawdziwych akcji)
const colX = createCollector()
for (const c of await encodeHandover(packAction({ action: { ...action, exercise: true }, rotas, events, handedAt: t0 }))) colX.add(c)
check(unpackAction(await decodeHandover(colX.data())).action.exercise === true, 'ćwiczenie przekazane kodem QR zostaje ćwiczeniem')
const s = summarize(back)

check(s.rotas === 3 && s.ra === 1 && s.inZone === 4 && s.labels.join() === 'Rota 1,Rota 2', `podsumowanie: 3 roty + RA, 4 os. w strefie (${JSON.stringify(s)})`)

// duża akcja → kilka kodów, zbieranie w dowolnej kolejności, z powtórzeniami i obcym kodem
const big = { ...pack, r: Array.from({ length: 8 }, (_, k) => ({ ...pack.r[0], l: `Rota ${k + 1}`, rd: Array.from({ length: 25 }, (_, j) => ['check', t0 + j * M + k * 7919, [300 - j * 7 - k]]) })),
  e: Array.from({ length: 160 }, (_, j) => [j % 8, t0 + j * 37_000, 'check', `Rota ${(j % 8) + 1} (Ratownik ${j}, Ratownik ${j + 1}) – kontrola: ${300 - j} bar (najniższe w rocie). Wpis nr ${j * 7919 % 1000}.`]) }
const many = await encodeHandover(big)
check(many.length >= 2, `duża akcja → ${many.length} kody`)
const c2 = createCollector()
check(c2.add('https://example.com').foreign, 'obcy kod QR rozpoznany i pominięty')
for (const k of [...many.keys()].reverse()) c2.add(many[k])
c2.add(many[0])
check(c2.add(many[many.length - 1]).complete, 'kody w odwrotnej kolejności i powtórzone → komplet')
check(JSON.stringify(await decodeHandover(c2.data())) === JSON.stringify(big), 'duża akcja identyczna po złożeniu kodów')
const c3 = createCollector()
c3.add(many[0])
const other = await encodeHandover(big)
const st3 = c3.add(other[1] ?? other[0])
check(st3.have.length === 1 && st3.id !== parseChunk(many[0]).id, 'kod z nowego przekazania (inne ID) → zbieranie od nowa')
check(parseChunk('KDR1:ABCD:3/2:XX') === null, 'kod z numerem większym niż liczba kodów odrzucony')

console.log(`Wynik: ${ok} poprawnych, ${fail} błędów`)
process.exit(fail ? 1 : 0)

// Krok 2B: przekazanie kontroli ODO kodem QR między tabletami – bez sieci.
// Paczka: JSON akcji (ustawienia, roty z odczytami, dziennik) → deflate → base45 (alfabet trybu
// alfanumerycznego QR, ~3% narzutu zamiast 33% przy base64) → kody po CHUNK znaków.
// Każdy kod: „KDR1:<ID>:<i>/<n>:<dane>” – tablet przejmujący zbiera kody w dowolnej kolejności.

export const CHUNK = 900 // znaków base45 na kod – QR ok. wersji 20 (poziom korekcji M), czytelny z ekranu tabletu
const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:'
const HEADER = /^KDR1:([0-9A-Z]{4}):(\d{1,3})\/(\d{1,3}):([\s\S]*)$/

// ---------- base45 (RFC 9285) ----------
export function base45Encode(bytes) {
  let out = ''
  for (let i = 0; i < bytes.length; i += 2) {
    if (i + 1 < bytes.length) {
      let n = bytes[i] * 256 + bytes[i + 1]
      const c = n % 45
      n = (n - c) / 45
      const d = n % 45
      const e = (n - d) / 45
      out += ALPHABET[c] + ALPHABET[d] + ALPHABET[e]
    } else {
      const n = bytes[i]
      out += ALPHABET[n % 45] + ALPHABET[Math.floor(n / 45)]
    }
  }
  return out
}

export function base45Decode(str) {
  const v = [...str].map((ch) => {
    const k = ALPHABET.indexOf(ch)
    if (k < 0) throw new Error(`niedozwolony znak w kodzie: „${ch}”`)
    return k
  })
  const out = []
  for (let i = 0; i < v.length; i += 3) {
    if (i + 2 < v.length) {
      const n = v[i] + v[i + 1] * 45 + v[i + 2] * 2025
      if (n > 0xffff) throw new Error('uszkodzony kod (base45)')
      out.push(n >> 8, n & 0xff)
    } else if (i + 1 < v.length) {
      const n = v[i] + v[i + 1] * 45
      if (n > 0xff) throw new Error('uszkodzony kod (base45)')
      out.push(n)
    } else throw new Error('uszkodzony kod (długość)')
  }
  return new Uint8Array(out)
}

// ---------- kompresja (wbudowana w Chrome i Node – bez bibliotek) ----------
async function pipe(bytes, stream) {
  const res = new Response(new Blob([bytes]).stream().pipeThrough(stream))
  return new Uint8Array(await res.arrayBuffer())
}
const deflate = (bytes) => pipe(bytes, new CompressionStream('deflate-raw'))
const inflate = (bytes) => pipe(bytes, new DecompressionStream('deflate-raw'))

// ---------- paczka akcji ----------
/** Z rekordów bazy robi paczkę bez lokalnych identyfikatorów (na drugim tablecie powstaną nowe). */
export function packAction({ action, rotas, events, handedAt = Date.now() }) {
  const idx = new Map(rotas.map((r, i) => [r.id, i]))
  return {
    v: 1,
    at: handedAt,
    a: { s: action.startedAt, set: action.settings ?? {}, ...(action.exercise ? { x: 1 } : {}) },
    r: rotas.map((r) => ({
      k: r.kind, l: r.label, m: r.members, sp: r.spolem ?? null, st: r.status,
      c: r.createdAt, x: r.exitAt ?? null, sn: r.snoozeUntil ?? null,
      rd: r.readings.map((d) => [d.type, d.at, d.p]),
    })),
    e: events
      .filter((e) => e.type !== 'probe')
      .map((e) => [e.rotaId == null ? null : idx.get(e.rotaId) ?? null, e.at, e.type, e.text]),
  }
}

/** Odwrotność packAction – rekordy gotowe do zapisu (bez actionId/id). */
export function unpackAction(p) {
  if (p?.v !== 1 || !p.a || !Array.isArray(p.r) || !Array.isArray(p.e)) throw new Error('to nie jest kod przekazania Asystenta KDR')
  return {
    handedAt: p.at,
    action: { startedAt: p.a.s, settings: p.a.set, ...(p.a.x ? { exercise: true } : {}) },
    rotas: p.r.map((r) => ({
      kind: r.k, label: r.l, members: r.m, spolem: r.sp, status: r.st, createdAt: r.c,
      ...(r.x != null ? { exitAt: r.x } : {}), snoozeUntil: r.sn,
      readings: r.rd.map(([type, at, pr]) => ({ type, at, p: pr })),
    })),
    events: p.e.map(([rotaIndex, at, type, text]) => ({ rotaIndex, at, type, text })),
  }
}

const newId = () => Array.from({ length: 4 }, () => '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'[Math.floor(Math.random() * 36)]).join('')

/** Paczka → lista tekstów do kodów QR. */
export async function encodeHandover(pack, chunk = CHUNK) {
  const data = base45Encode(await deflate(new TextEncoder().encode(JSON.stringify(pack))))
  const id = newId()
  const n = Math.max(1, Math.ceil(data.length / chunk))
  return Array.from({ length: n }, (_, i) => `KDR1:${id}:${i + 1}/${n}:${data.slice(i * chunk, (i + 1) * chunk)}`)
}

/** Jeden zeskanowany tekst → { id, i, n, data } albo null (obcy kod). */
export function parseChunk(text) {
  const m = HEADER.exec(text ?? '')
  if (!m) return null
  const i = Number(m[2])
  const n = Number(m[3])
  if (!(i >= 1 && i <= n)) return null
  return { id: m[1], i, n, data: m[4] }
}

/**
 * Zbieracz kodów: add(text) zwraca stan { id, n, have: [numery], complete, foreign, other }.
 * Kod z innego przekazania (inne ID) zaczyna zbieranie od nowa – ważny jest ostatnio pokazany zestaw.
 */
export function createCollector() {
  let id = null
  let n = 0
  let parts = new Map()
  return {
    add(text) {
      const c = parseChunk(text)
      if (!c) return { id, n, have: [...parts.keys()].sort((a, b) => a - b), complete: false, foreign: true }
      if (c.id !== id || c.n !== n) {
        id = c.id
        n = c.n
        parts = new Map()
      }
      parts.set(c.i, c.data)
      return { id, n, have: [...parts.keys()].sort((a, b) => a - b), complete: parts.size === n, foreign: false }
    },
    data() {
      if (parts.size !== n || !n) return null
      return Array.from({ length: n }, (_, k) => parts.get(k + 1)).join('')
    },
  }
}

/** Złożone dane (base45) → paczka. */
export async function decodeHandover(data) {
  const json = new TextDecoder().decode(await inflate(base45Decode(data)))
  return JSON.parse(json)
}

/** Krótkie podsumowanie do okna potwierdzenia. */
export function summarize(p) {
  const u = unpackAction(p)
  const act = u.rotas.filter((r) => r.status === 'in' || r.status === 'withdrawing')
  return {
    handedAt: u.handedAt,
    rotas: u.rotas.filter((r) => r.kind === 'rota').length,
    ra: u.rotas.filter((r) => r.kind === 'ra').length,
    inZone: act.reduce((s, r) => s + r.members.length, 0),
    labels: act.map((r) => r.label),
    events: u.events.length,
    settings: u.action.settings,
  }
}

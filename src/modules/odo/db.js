import Dexie from 'dexie'
import { readSetting, writeSetting } from '../../lib/storage'
import { DEFAULT_SETTINGS, joinP, fmtDuration, fmtHM, rotaPrognosis } from './logic'

// Baza w pamięci tabletu (IndexedDB). Dziennik (events) jest tylko dopisywany – korekta = nowy wpis.
export const db = new Dexie('asystent-kdr')
db.version(1).stores({
  actions: '++id, startedAt, endedAt',
  rotas: '++id, actionId, status',
  events: '++id, actionId, at',
})
// Krok 4 (0.4.0): tablica dowodzenia – zastępy i odcinki akcji, baza zastępów (naklejki QR)
db.version(2).stores({
  units: '++id, actionId',
  sectors: '++id, actionId',
  vehicles: '++id, &qr',
})

// ---------- błędy zapisu: zawsze głośno, nigdy po cichu ----------
const errorListeners = new Set()
export const onStorageError = (fn) => (errorListeners.add(fn), () => errorListeners.delete(fn))
/** Błąd wpisu (np. duplikat) – komunikat w oknie, bez czerwonego paska „BŁĄD ZAPISU DANYCH”. */
export class UserError extends Error {}
export async function safe(fn) {
  try {
    return await fn()
  } catch (e) {
    if (e instanceof UserError) throw e
    console.error('[ODO] błąd zapisu', e)
    errorListeners.forEach((l) => l(e))
    throw e
  }
}

// ---------- test bazy przy starcie (diagnostyka) ----------
const withTimeout = (p, ms) =>
  Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`brak odpowiedzi bazy (>${ms / 1000} s)`)), ms))])

export async function dbHealth() {
  const t0 = performance.now()
  try {
    await withTimeout(
      db.transaction('rw', db.events, async () => {
        const id = await db.events.add({ actionId: -1, rotaId: null, at: Date.now(), type: 'probe', text: '' })
        await db.events.delete(id)
      }),
      5000,
    )
    return { ok: true, ms: Math.round(performance.now() - t0) }
  } catch (e) {
    return { ok: false, error: e?.message || String(e) }
  }
}

db.on('blocked', () => errorListeners.forEach((l) => l(new Error('Baza zablokowana przez inne okno aplikacji – zamknij pozostałe okna/karty Asystenta KDR.'))))

// ---------- ustawienia ----------
export const getDefaultSettings = () => ({ ...DEFAULT_SETTINGS, ...readSetting('odo.settings', {}) })
export const saveDefaultSettings = (s) => writeSetting('odo.settings', s)
export const actionSettings = (action) =>
  action ? { ...getDefaultSettings(), ...action.settings } : getDefaultSettings()

// ---------- akcja ----------
export async function getActiveAction() {
  return db.actions.filter((a) => !a.endedAt).first()
}

/** Nowa akcja z tablicy dowodzenia lub ćwiczenie (exercise – dane poza historią, usuwane po zakończeniu). */
export const startAction = ({ exercise = false } = {}) =>
  safe(() =>
    db.transaction('rw', db.actions, db.events, async () => {
      if (await getActiveAction()) throw new UserError('Trwa już akcja lub ćwiczenie – zakończ je najpierw.')
      const now = Date.now()
      const s = getDefaultSettings()
      const settings = { reserve: s.reserve, intervalMin: s.intervalMin, marginBar: s.marginBar }
      const id = await db.actions.add({ startedAt: now, endedAt: null, settings, level: 'interwencyjny', ...(exercise ? { exercise: true } : {}) })
      await log(id, null, 'action_start', exercise ? 'Rozpoczęcie ĆWICZENIA.' : 'Rozpoczęcie akcji.', now)
      return id
    }),
  )

async function ensureActiveAction() {
  const existing = await getActiveAction()
  if (existing) return existing
  const now = Date.now()
  const s = getDefaultSettings()
  const settings = { reserve: s.reserve, intervalMin: s.intervalMin, marginBar: s.marginBar }
  const id = await db.actions.add({ startedAt: now, endedAt: null, settings })
  await db.events.add({
    actionId: id, rotaId: null, at: now, type: 'action_start',
    text: `Rozpoczęcie kontroli ODO. Rezerwa ${settings.reserve} bar, kontrola co ${settings.intervalMin} min.`,
  })
  return db.actions.get(id)
}

export const log = (actionId, rotaId, type, text, at = Date.now()) => db.events.add({ actionId, rotaId, at, type, text })

const who = (rota) => {
  const names = rota.members.filter(Boolean).join(', ')
  return `${rota.label}${names ? ` (${names})` : ''}`
}

const SPOLEM_KEYS = ['S', 'P', 'O', 'Ł', 'E', 'M']
const spolemText = (sp) => {
  const missing = SPOLEM_KEYS.filter((k) => !sp?.[k])
  return missing.length ? `SPOŁEM niepełne – brak: ${missing.join(', ')}` : 'SPOŁEM: komplet'
}

// ---------- roty ----------
export const createRota = ({ label, members, spolem, pressures, at }) =>
  safe(() =>
    db.transaction('rw', db.actions, db.rotas, db.events, async () => {
      const action = await ensureActiveAction()
      const rota = {
        actionId: action.id, kind: 'rota', label, members, spolem, status: 'in',
        createdAt: Date.now(), readings: [{ type: 'entry', at, p: pressures }], snoozeUntil: null,
      }
      const id = await db.rotas.add(rota)
      await log(action.id, id, 'entry',
        `${who(rota)} – WEJŚCIE: ${joinP(pressures)} bar. WYCOFAJ roty (bez PRACY): ${rotaPrognosis(rota, action.settings.reserve)} bar. ${spolemText(spolem)}.`, at)
      return id
    }),
  )

export const assignRA = ({ label, members }) =>
  safe(() =>
    db.transaction('rw', db.actions, db.rotas, db.events, async () => {
      const action = await ensureActiveAction()
      const rota = {
        actionId: action.id, kind: 'ra', label, members, spolem: null, status: 'standby',
        createdAt: Date.now(), readings: [], snoozeUntil: null,
      }
      const id = await db.rotas.add(rota)
      await log(action.id, id, 'ra_assign', `Wyznaczono rotę asekuracyjną: ${who(rota)}.`)
      return id
    }),
  )

export const enterRA = (rotaId, { spolem, pressures, at }) =>
  safe(() =>
    db.transaction('rw', db.actions, db.rotas, db.events, async () => {
      const rota = await db.rotas.get(rotaId)
      const action = await db.actions.get(rota.actionId)
      rota.status = 'in'
      rota.spolem = spolem
      rota.readings.push({ type: 'entry', at, p: pressures })
      await db.rotas.put(rota)
      await log(rota.actionId, rotaId, 'entry',
        `${who(rota)} – WEJŚCIE ROTY ASEKURACYJNEJ: ${joinP(pressures)} bar. WYCOFAJ roty (bez PRACY): ${rotaPrognosis(rota, action.settings.reserve)} bar. ${spolemText(spolem)}. Wyznacz nową rotę asekuracyjną.`, at)
    }),
  )

export const addReading = (rotaId, type, pressures, at) =>
  safe(() =>
    db.transaction('rw', db.actions, db.rotas, db.events, async () => {
      const rota = await db.rotas.get(rotaId)
      const action = await db.actions.get(rota.actionId)
      rota.readings.push({ type, at, p: pressures })
      rota.snoozeUntil = null
      await db.rotas.put(rota)
      if (type === 'workpoint') {
        // WYCOFAJ roty = R + (najniższe WEJŚCIE − najniższe PRACA)
        await log(rota.actionId, rotaId, 'workpoint',
          `${who(rota)} – PRACA: ${joinP(pressures)} bar (najniższe w rocie). WYCOFAJ roty: ${rotaPrognosis(rota, action.settings.reserve)} bar.`, at)
      } else {
        await log(rota.actionId, rotaId, 'check', `${who(rota)} – kontrola: ${joinP(pressures)} bar${pressures.length === 1 ? ' (najniższe w rocie)' : ''}.`, at)
      }
    }),
  )

export const exitRota = (rotaId, pressures, at) =>
  safe(() =>
    db.transaction('rw', db.rotas, db.events, async () => {
      const rota = await db.rotas.get(rotaId)
      const entry = rota.readings.find((r) => r.type === 'entry')
      rota.readings.push({ type: 'exit', at, p: pressures })
      rota.status = 'out'
      rota.exitAt = at
      rota.snoozeUntil = null
      await db.rotas.put(rota)
      const dur = entry ? `, w strefie ${fmtDuration(at - entry.at)}` : ''
      await log(rota.actionId, rotaId, 'exit',
        `${who(rota)} – WYJŚCIE: ${joinP(pressures)} bar${dur}. Odpoczynek i nawodnienie przed kolejnym WEJŚCIEM.`, at)
    }),
  )

/** Decyzja KDR: 'withdraw' (wycofanie), 'continue' (kontynuacja poniżej WYCOFAJ), 'informed' (blisko WYCOFAJ, rota poinformowana). */
export const recordDecision = (rotaId, kind, detail) =>
  safe(() =>
    db.transaction('rw', db.rotas, db.events, async () => {
      const rota = await db.rotas.get(rotaId)
      if (kind === 'withdraw' && rota.status === 'in') {
        rota.status = 'withdrawing'
        await db.rotas.put(rota)
      }
      const text = {
        withdraw: `${who(rota)} – DECYZJA KDR: WYCOFANIE ROTY.${detail ? ` ${detail}` : ''}`,
        continue: `${who(rota)} – DECYZJA KDR: KONTYNUACJA PONIŻEJ WYCOFAJ. ${detail}`,
        informed: `${who(rota)} – blisko WYCOFAJ, rota poinformowana. ${detail}`,
      }[kind]
      await log(rota.actionId, rotaId, `decision_${kind}`, text)
    }),
  )

export const snoozeCheck = (rotaId, minutes = 1) =>
  safe(() =>
    db.transaction('rw', db.rotas, db.events, async () => {
      const rota = await db.rotas.get(rotaId)
      rota.snoozeUntil = Date.now() + minutes * 60_000
      await db.rotas.put(rota)
      await log(rota.actionId, rotaId, 'snooze', `${who(rota)} – kontrola odłożona o ${minutes} min.`)
    }),
  )

export const removeStandbyRA = (rotaId) =>
  safe(() =>
    db.transaction('rw', db.rotas, db.events, async () => {
      const rota = await db.rotas.get(rotaId)
      if (rota?.status !== 'standby') return
      await db.rotas.delete(rotaId)
      await log(rota.actionId, null, 'ra_remove', `Odwołano rotę asekuracyjną: ${who(rota)}.`)
    }),
  )

export const updateActionSettings = (actionId, settings) =>
  safe(async () => {
    saveDefaultSettings({ ...getDefaultSettings(), ...settings })
    if (!actionId) return
    await db.transaction('rw', db.actions, db.events, async () => {
      await db.actions.update(actionId, { settings })
      await log(actionId, null, 'settings',
        `Zmiana ustawień: rezerwa ${settings.reserve} bar, kontrola co ${settings.intervalMin} min, ostrzeżenie ${settings.marginBar} bar nad WYCOFAJ${settings.basePressure ? `, ciśnienie bazowe ${settings.basePressure} bar` : ""}.`)
    })
  })

export const endAction = async (actionId) => {
  // ćwiczenie nie trafia do historii – po zakończeniu dane są usuwane (decyzja użytkownika 08.12)
  if ((await db.actions.get(actionId))?.exercise) return deleteAction(actionId)
  return endRealAction(actionId)
}

const endRealAction = (actionId) =>
  safe(() =>
    db.transaction('rw', db.actions, db.events, async () => {
      const now = Date.now()
      await db.actions.update(actionId, { endedAt: now })
      await log(actionId, null, 'action_end', 'Zakończenie kontroli ODO.', now)
    }),
  )

export const deleteAction = (actionId) =>
  safe(() =>
    db.transaction('rw', db.actions, db.rotas, db.events, db.units, db.sectors, async () => {
      await db.rotas.where('actionId').equals(actionId).delete()
      await db.units.where('actionId').equals(actionId).delete()
      await db.sectors.where('actionId').equals(actionId).delete()
      await db.events.where('actionId').equals(actionId).delete()
      await db.actions.delete(actionId)
    }),
  )

/** Usuwa zakończone akcje starsze niż `days` dni (RODO). */
export async function purgeOldActions(days) {
  const limit = Date.now() - days * 86_400_000
  const old = await db.actions.filter((a) => (a.endedAt && a.endedAt < limit) || (a.exercise && a.endedAt)).toArray()
  for (const a of old) await deleteAction(a.id)
  return old.length
}

// ---------- Krok 2B: przekazanie kontroli kodem QR ----------
/** Tablet przekazujący: po potwierdzeniu przejęcia akcja kończy się jako przekazana (bez podwójnego prowadzenia). */
export const handOverAction = async (actionId, handedAt = Date.now()) => {
  // ćwiczenie nie zostaje na tablecie przekazującym (dane szkoleniowe poza historią)
  if ((await db.actions.get(actionId))?.exercise) return deleteAction(actionId)
  return handOverReal(actionId, handedAt)
}
const handOverReal = (actionId, handedAt) =>
  safe(() =>
    db.transaction('rw', db.actions, db.events, async () => {
      await db.actions.update(actionId, { endedAt: handedAt, handedOverAt: handedAt })
      await log(actionId, null, 'handover_out', 'PRZEKAZANIE KONTROLI ODO kodem QR na inny tablet – dalsze prowadzenie rot na tablecie przejmującym.', handedAt)
    }),
  )

/** Tablet przejmujący: nowa akcja z rotami, odczytami i dziennikiem z paczki. Zablokowane, gdy trwa inna akcja. */
export const importHandover = (u) =>
  safe(() =>
    db.transaction('rw', db.actions, db.rotas, db.events, async () => {
      if (await getActiveAction()) throw new UserError('Na tym tablecie trwa akcja lub ćwiczenie – zakończ je przed przejęciem.')
      const now = Date.now()
      const actionId = await db.actions.add({ startedAt: u.action.startedAt, endedAt: null, settings: u.action.settings, handedInAt: now, handedAt: u.handedAt, ...(u.action.exercise ? { exercise: true } : {}) })
      const ids = []
      for (const r of u.rotas) ids.push(await db.rotas.add({ ...r, actionId }))
      for (const e of u.events) {
        await db.events.add({ actionId, rotaId: e.rotaIndex == null ? null : ids[e.rotaIndex] ?? null, at: e.at, type: e.type, text: e.text })
      }
      const act = u.rotas.filter((r) => r.status === 'in' || r.status === 'withdrawing').map((r) => r.label)
      await log(actionId, null, 'handover_in',
        `PRZEJĘCIE KONTROLI ODO kodem QR (przekazano ${fmtHM(u.handedAt)}). W strefie: ${act.length ? act.join(', ') : 'brak rot'}.`, now)
      return actionId
    }),
  )

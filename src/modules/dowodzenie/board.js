// Krok 4: tablica dowodzenia – zapis zastępów, odcinków i wpisów dziennika (ta sama akcja i dziennik co ODO).
import { db, safe, log, UserError } from '../odo/db'

export const LEVELS = ['interwencyjny', 'taktyczny', 'strategiczny']
export const DISPO = 'Do dyspozycji'

const sectorName = async (sectorId) => (sectorId ? (await db.sectors.get(sectorId))?.name ?? '?' : DISPO)
const norm = (s) => s.trim().replace(/\s+/g, ' ')

// ---------- baza zastępów (naklejki QR) ----------
export const findVehicle = (qr) => db.vehicles.where('qr').equals(qr).first()

/** Zastęp na tablicy. qr – treść naklejki (opcjonalnie); remember – zapisz nową naklejkę w bazie. */
export const addUnit = (actionId, { name, qr = null, remember = false }) =>
  safe(() =>
    db.transaction('rw', db.units, db.vehicles, db.events, async () => {
      const n = norm(name)
      if (!n) throw new UserError('Podaj nazwę zastępu.')
      const onBoard = await db.units.where('actionId').equals(actionId).filter((u) => !u.releasedAt).toArray()
      if (onBoard.some((u) => (qr && u.qr === qr) || u.name.toLowerCase() === n.toLowerCase()))
        throw new UserError(`${n} jest już na tablicy.`)
      if (qr && remember && !(await findVehicle(qr))) await db.vehicles.add({ qr, name: n })
      const now = Date.now()
      const id = await db.units.add({ actionId, name: n, qr, sectorId: null, arrivedAt: now, assignedAt: null, releasedAt: null })
      await log(actionId, null, 'unit_arrived', `${n} – na miejscu, do dyspozycji.`, now)
      return id
    }),
  )

export const assignUnit = (unitId, sectorId) =>
  safe(() =>
    db.transaction('rw', db.units, db.sectors, db.events, async () => {
      const u = await db.units.get(unitId)
      if (!u || u.sectorId === sectorId) return
      const now = Date.now()
      await db.units.update(unitId, { sectorId, assignedAt: sectorId ? now : null })
      await log(u.actionId, null, 'unit_assigned', `${u.name} → ${await sectorName(sectorId)}`, now)
    }),
  )

export const releaseUnit = (unitId) =>
  safe(() =>
    db.transaction('rw', db.units, db.events, async () => {
      const u = await db.units.get(unitId)
      if (!u) return
      const now = Date.now()
      await db.units.update(unitId, { releasedAt: now })
      await log(u.actionId, null, 'unit_released', `${u.name} – zwolniony z akcji.`, now)
    }),
  )

// ---------- odcinki bojowe ----------
export const addSector = (actionId) =>
  safe(() =>
    db.transaction('rw', db.sectors, db.events, async () => {
      const all = await db.sectors.where('actionId').equals(actionId).toArray()
      const name = `Odcinek ${all.length + 1}`
      await db.sectors.add({ actionId, name, createdAt: Date.now() })
      await log(actionId, null, 'sector_added', `Utworzono: ${name}.`)
    }),
  )

export const renameSector = (sectorId, name) =>
  safe(() =>
    db.transaction('rw', db.sectors, db.events, async () => {
      const s = await db.sectors.get(sectorId)
      const n = norm(name)
      if (!s || !n || n === s.name) return
      await db.sectors.update(sectorId, { name: n })
      await log(s.actionId, null, 'sector_renamed', `${s.name} – nowa nazwa: ${n}.`)
    }),
  )

export const removeSector = (sectorId) =>
  safe(() =>
    db.transaction('rw', db.sectors, db.units, db.events, async () => {
      const s = await db.sectors.get(sectorId)
      if (!s) return
      const busy = await db.units.filter((u) => u.sectorId === sectorId && !u.releasedAt).count()
      if (busy) throw new UserError('Na odcinku są zastępy – przydziel je najpierw gdzie indziej.')
      await db.sectors.delete(sectorId)
      await log(s.actionId, null, 'sector_removed', `Usunięto: ${s.name}.`)
    }),
  )

// ---------- poziom kierowania, stan osobowy, decyzja KDR ----------
export const setLevel = (actionId, level) =>
  safe(() =>
    db.transaction('rw', db.actions, db.events, async () => {
      await db.actions.update(actionId, { level })
      await log(actionId, null, 'level', `Poziom kierowania: ${level.toUpperCase()}.`)
    }),
  )

/** marks: [{ name, state: 'ok' | 'brak' | null }] */
export const logPersonnel = (actionId, marks) => {
  const ok = marks.filter((m) => m.state === 'ok').map((m) => m.name)
  const brak = marks.filter((m) => m.state === 'brak').map((m) => m.name)
  const none = marks.filter((m) => !m.state).map((m) => m.name)
  const parts = [
    brak.length ? `BRAK – ${brak.join(', ')}` : null,
    ok.length ? `OK – ${ok.join(', ')}` : null,
    none.length ? `nie sprawdzono – ${none.join(', ')}` : null,
  ].filter(Boolean)
  return safe(() => log(actionId, null, 'personnel', `Stan osobowy: ${parts.join('; ')}.`))
}

export const logDecision = (actionId, decision, reason) =>
  safe(() => log(actionId, null, 'kdr_decision', `Decyzja KDR: ${norm(decision)}${norm(reason) ? `. Uzasadnienie: ${norm(reason)}` : ''}.`))

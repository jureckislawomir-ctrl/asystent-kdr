// Krok 4, etap 1: tablica dowodzenia – zastępy (naklejki QR), odcinki bojowe, przydział stuknięciem,
// zegar akcji, poziom kierowania, stan osobowy na żądanie, decyzja KDR, dziennik. Tryb ćwiczeń (decyzje użytkownika 08.12).
import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ClipboardList, Plus, Pencil, UserCheck, Gavel, ScrollText, Flag, GraduationCap, Siren, X, TriangleAlert, Layers } from 'lucide-react'
import { Btn, Dialog } from '../../components/ui'
import { useClock } from '../../hooks/useClock'
import { useOdo } from '../odo/OdoContext'
import { db, startAction, endAction } from '../odo/db'
import { ACTIVE_STATUSES, fmtHM } from '../odo/logic'
import QrScanner from './QrScanner'
import {
  LEVELS, DISPO, findVehicle, addUnit, assignUnit, releaseUnit, addSector, renameSector, removeSector, setLevel, logPersonnel, logDecision,
} from './board'

const fmtClock = (ms) => {
  const t = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(t / 3600)
  const mm = String(Math.floor((t % 3600) / 60)).padStart(2, '0')
  const ss = String(t % 60).padStart(2, '0')
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}
const mins = (now, at) => Math.max(0, Math.floor((now - at) / 60000))
const errText = (e) => e?.message || String(e)

export default function DowodzenieModule() {
  const { action } = useOdo()
  if (action === null) return null
  if (!action) return <NoAction />
  return <Board action={action} key={action.id} />
}

function NoAction() {
  const [err, setErr] = useState(null)
  const start = (exercise) => async () => {
    try {
      setErr(null)
      await startAction({ exercise })
    } catch (e) {
      setErr(errText(e))
    }
  }
  return (
    <div className="flex flex-col gap-4 p-4">
      <h1 className="flex items-center gap-2 text-2xl font-black">
        <ClipboardList size={30} /> Tablica dowodzenia
      </h1>
      <p className="text-xl font-black">Brak trwającej akcji.</p>
      <div className="flex flex-wrap gap-3">
        <Btn variant="primary" className="min-h-16 text-xl" onClick={start(false)}>
          <Siren size={26} /> Rozpocznij akcję
        </Btn>
        <Btn className="min-h-16 text-xl" onClick={start(true)}>
          <GraduationCap size={26} /> Rozpocznij ćwiczenie
        </Btn>
      </div>
      <p className="text-muted">Ćwiczenie obejmuje też ODO. Jego dane nie trafiają do historii i są usuwane po zakończeniu.</p>
      {err && <p role="alert" className="font-bold text-alarm">{err}</p>}
    </div>
  )
}

function Board({ action }) {
  const { rotas } = useOdo()
  const now = useClock().getTime()
  const units = useLiveQuery(() => db.units.where('actionId').equals(action.id).filter((u) => !u.releasedAt).sortBy('arrivedAt'), [action.id], [])
  const sectors = useLiveQuery(() => db.sectors.where('actionId').equals(action.id).sortBy('createdAt'), [action.id], [])
  const [selId, setSelId] = useState(null)
  const [dlg, setDlg] = useState(null) // { type, ... }
  const [err, setErr] = useState(null)
  const sel = units.find((u) => u.id === selId) ?? null
  const level = action.level || LEVELS[0]
  const lbl = (t) => <span className="hidden lg:inline">{t}</span>

  const run = (fn) => async () => {
    try {
      setErr(null)
      await fn()
    } catch (e) {
      setErr(errText(e))
    }
  }
  const assignTo = (sectorId) => run(async () => (await assignUnit(sel.id, sectorId), setSelId(null)))

  const cols = [{ id: null, name: DISPO }, ...sectors.map((s) => ({ id: s.id, name: s.name }))]

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 p-2">
      <div className="no-print flex min-h-14 items-center gap-2">
        {sel ? (
          <>
            <p className="mr-auto min-w-0 truncate text-xl font-black">
              Wybrany: {sel.name} <span className="font-bold text-muted">– stuknij kolumnę</span>
            </p>
            <Btn variant="warn" onClick={run(async () => (await releaseUnit(sel.id), setSelId(null)))}>
              <X size={22} /> Zwolnij z akcji
            </Btn>
            <Btn onClick={() => setSelId(null)}>Anuluj wybór</Btn>
          </>
        ) : (
          <>
            <h1 className="flex shrink-0 items-center gap-2 text-xl font-black">
              <ClipboardList size={26} /> <span className="hidden xl:inline">Dowodzenie</span>
            </h1>
            <span className="tabular flex shrink-0 items-center gap-1 rounded-lg border-2 border-line px-2 py-1 text-lg font-black">
              <span className="hidden text-base font-bold text-muted sm:inline">Akcja</span>
              <span data-zegar-akcji>{fmtClock(now - action.startedAt)}</span>
            </span>
            <Btn className="mr-auto" onClick={() => setDlg({ type: 'level' })} aria-label={`Poziom kierowania: ${level}`}>
              <Layers size={22} /> <span className="hidden sm:inline">{level}</span>
            </Btn>
            <Btn onClick={() => setDlg({ type: 'personnel' })} aria-label="Stan osobowy">
              <UserCheck size={22} /> {lbl('Stan osobowy')}
            </Btn>
            <Btn onClick={() => setDlg({ type: 'decision' })} aria-label="Decyzja KDR">
              <Gavel size={22} /> {lbl('Decyzja KDR')}
            </Btn>
            <Btn onClick={() => setDlg({ type: 'journal' })} aria-label="Dziennik">
              <ScrollText size={22} /> {lbl('Dziennik')}
            </Btn>
            {!action.exercise && (
              <Btn variant="warn" onClick={() => setDlg({ type: 'end' })} aria-label="Zakończ akcję">
                <Flag size={22} /> {lbl('Zakończ')}
              </Btn>
            )}
          </>
        )}
      </div>
      {err && (
        <p role="alert" className="flex items-center gap-2 font-bold text-alarm">
          <TriangleAlert size={22} /> {err}
        </p>
      )}

      <div
        style={{ '--cols': cols.length }}
        className="grid min-h-0 flex-1 auto-rows-[minmax(min-content,1fr)] grid-cols-2 gap-2 landscape:grid-cols-[repeat(var(--cols),minmax(0,1fr))_7rem]"
      >
        {cols.map((c) => {
          const list = units.filter((u) => (u.sectorId ?? null) === c.id)
          const dispo = c.id === null
          return (
            <section
              key={c.id ?? 'dispo'}
              data-kolumna={dispo ? 'dyspozycja' : 'odcinek'}
              data-nazwa={c.name}
              className={`flex min-w-0 flex-col gap-2 rounded-xl border-2 border-line bg-surface p-2 ${dispo ? 'col-span-2 landscape:col-span-1' : ''}`}
            >
              {dispo ? (
                <h2 className="flex min-h-14 items-center justify-between gap-2 px-1 text-lg font-black">
                  {DISPO} <span className="tabular text-muted">{list.length}</span>
                </h2>
              ) : (
                <button
                  type="button"
                  onClick={() => setDlg({ type: 'sector', sector: sectors.find((s) => s.id === c.id), empty: list.length === 0 })}
                  aria-label={`${c.name} – zmień nazwę`}
                  className="flex min-h-14 items-center justify-between gap-2 rounded-lg px-1 text-left text-lg font-black active:bg-fg active:text-bg"
                >
                  <span className="min-w-0 truncate">{c.name}</span>
                  <span className="flex shrink-0 items-center gap-1 text-muted">
                    <span className="tabular">{list.length}</span> <Pencil size={18} />
                  </span>
                </button>
              )}
              {sel && (sel.sectorId ?? null) !== c.id && (
                <button
                  type="button"
                  onClick={assignTo(c.id)}
                  aria-label={`Przydziel do: ${c.name}`}
                  className="min-h-14 rounded-lg border-2 border-dashed border-accent text-lg font-black text-accent active:bg-fg active:text-bg"
                >
                  Przydziel tutaj
                </button>
              )}
              <div className={`grid content-start gap-2 ${dispo ? 'grid-cols-2 landscape:grid-cols-1' : ''}`}>
                {list.map((u) => (
                  <UnitTile key={u.id} unit={u} now={now} selected={u.id === selId} sectorName={dispo ? '' : c.name}
                    onClick={() => setSelId(u.id === selId ? null : u.id)} />
                ))}
              </div>
              {dispo && (
                <Btn className="mt-auto" onClick={() => setDlg({ type: 'addUnit' })} aria-label="Dodaj zastęp">
                  <Plus size={22} /> Zastęp
                </Btn>
              )}
            </section>
          )
        })}
        <button
          type="button"
          onClick={run(() => addSector(action.id))}
          aria-label="Dodaj odcinek"
          className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-line text-lg font-bold active:bg-fg active:text-bg"
        >
          <Plus size={26} /> Odcinek
        </button>
      </div>

      {dlg?.type === 'addUnit' && <AddUnitDialog action={action} units={units} onClose={() => setDlg(null)} />}
      {dlg?.type === 'sector' && <SectorDialog sector={dlg.sector} empty={dlg.empty} onClose={() => setDlg(null)} />}
      {dlg?.type === 'level' && <LevelDialog action={action} level={level} onClose={() => setDlg(null)} />}
      {dlg?.type === 'personnel' && <PersonnelDialog action={action} units={units} sectors={sectors} onClose={() => setDlg(null)} />}
      {dlg?.type === 'decision' && <DecisionDialog action={action} onClose={() => setDlg(null)} />}
      {dlg?.type === 'journal' && <JournalDialog action={action} onClose={() => setDlg(null)} />}
      {dlg?.type === 'end' && <EndDialog action={action} rotas={rotas} onClose={() => setDlg(null)} />}
    </div>
  )
}

function UnitTile({ unit, now, selected, sectorName, onClick }) {
  const status = unit.sectorId ? `w działaniach ${mins(now, unit.assignedAt)} min` : `na miejscu ${mins(now, unit.arrivedAt)} min`
  return (
    <article data-zastep data-nazwa={unit.name} data-odcinek={sectorName} data-wybrany={selected ? '1' : undefined}>
      <button
        type="button"
        onClick={onClick}
        aria-pressed={selected}
        className={`flex min-h-14 w-full flex-col justify-center rounded-lg px-2 py-1 text-left active:bg-fg active:text-bg ${
          selected ? 'border-4 border-accent bg-bg' : 'border-2 border-line bg-bg'
        }`}
      >
        <span className="w-full truncate text-lg leading-tight font-black">{unit.name}</span>
        <span className="tabular w-full truncate text-sm font-bold text-muted">
          {selected && <span className="text-accent">WYBRANY · </span>}
          {status}
        </span>
      </button>
    </article>
  )
}

// ---------- okna ----------
function AddUnitDialog({ action, units, onClose }) {
  const vehicles = useLiveQuery(() => db.vehicles.toArray(), [], [])
  const [name, setName] = useState('')
  const [newQr, setNewQr] = useState(null) // nieznana naklejka – czeka na nazwę
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const last = useRef({ code: null, at: 0 })
  const onBoard = new Set(units.map((u) => u.name.toLowerCase()))
  const quick = vehicles.filter((v) => !onBoard.has(v.name.toLowerCase())).slice(0, 8)

  const add = async (data) => {
    setBusy(true)
    try {
      await addUnit(action.id, data)
      onClose()
    } catch (e) {
      setMsg(errText(e))
    } finally {
      setBusy(false)
    }
  }

  const onCode = async (code) => {
    const t = Date.now()
    if (busy || newQr || (code === last.current.code && t - last.current.at < 3000)) return
    last.current = { code, at: t }
    const v = await findVehicle(code)
    if (v) return add({ name: v.name, qr: code })
    setMsg(null)
    setName('')
    setNewQr(code)
  }

  return (
    <Dialog title="Dodaj zastęp" onClose={onClose} wide>
      <div className="grid gap-3 landscape:grid-cols-2">
        <QrScanner onCode={onCode} paused={!!newQr || busy} className="h-[28vh] landscape:h-[46vh]" />
        <div className="flex flex-col gap-3">
          {newQr ? (
            <p className="rounded-lg border-2 border-accent px-3 py-2 text-lg font-black text-accent">
              Nowa naklejka – podaj nazwę zastępu. Zapamiętam ją dla tej naklejki.
            </p>
          ) : (
            <p className="text-lg font-bold">Skieruj aparat na naklejkę QR albo wpisz nazwę.</p>
          )}
          <label className="flex flex-col gap-1 text-lg font-bold">
            Nazwa zastępu
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="off"
              placeholder="np. GBA JRG 2"
              className="min-h-14 rounded-lg border-2 border-line bg-surface px-3 text-xl"
            />
          </label>
          {newQr ? (
            <div className="flex flex-wrap gap-2">
              <Btn variant="primary" disabled={busy} onClick={() => add({ name, qr: newQr, remember: true })}>
                ZAPISZ I DODAJ
              </Btn>
              <Btn onClick={() => (setNewQr(null), setMsg(null))}>Skanuj ponownie</Btn>
            </div>
          ) : (
            <Btn variant="primary" disabled={busy} onClick={() => add({ name })}>
              DODAJ
            </Btn>
          )}
          {msg && (
            <p role="alert" className="flex items-center gap-2 text-lg font-black text-warn">
              <TriangleAlert size={24} /> {msg}
            </p>
          )}
          {!newQr && quick.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {quick.map((v) => (
                <Btn key={v.id} className="min-h-12 text-base" disabled={busy} onClick={() => add({ name: v.name, qr: v.qr })} aria-label={`Z bazy: ${v.name}`}>
                  {v.name}
                </Btn>
              ))}
            </div>
          )}
        </div>
      </div>
    </Dialog>
  )
}

function SectorDialog({ sector, empty, onClose }) {
  const [name, setName] = useState(sector.name)
  const [err, setErr] = useState(null)
  const go = (fn) => async () => {
    try {
      await fn()
      onClose()
    } catch (e) {
      setErr(errText(e))
    }
  }
  return (
    <Dialog
      title={sector.name}
      onClose={onClose}
      footer={
        <>
          {empty && (
            <Btn variant="warn" className="mr-auto" onClick={go(() => removeSector(sector.id))}>
              Usuń odcinek
            </Btn>
          )}
          <Btn variant="primary" onClick={go(() => renameSector(sector.id, name))}>
            ZAPISZ
          </Btn>
        </>
      }
    >
      <label className="flex flex-col gap-1 text-lg font-bold">
        Nazwa odcinka
        <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off"
          className="min-h-14 rounded-lg border-2 border-line bg-surface px-3 text-xl" />
      </label>
      {err && <p role="alert" className="mt-2 font-bold text-alarm">{err}</p>}
    </Dialog>
  )
}

function LevelDialog({ action, level, onClose }) {
  const [changed, setChanged] = useState(null)
  if (changed)
    return (
      <Dialog title="Poziom kierowania" footer={<Btn variant="primary" onClick={onClose}>ROZUMIEM</Btn>}>
        <p className="text-2xl font-black">Nowy poziom: {changed.toUpperCase()}</p>
        <p className="mt-3 flex items-center gap-2 rounded-lg border-4 border-warn px-3 py-2 text-xl font-black text-warn">
          <TriangleAlert size={28} /> Zgłoś zmianę poziomu kierowania do SK PSP
        </p>
      </Dialog>
    )
  return (
    <Dialog title="Poziom kierowania" onClose={onClose}>
      <div className="grid gap-3">
        {LEVELS.map((l) => (
          <Btn key={l} variant={l === level ? 'primary' : 'default'} aria-pressed={l === level} className="min-h-16 text-xl"
            onClick={async () => (l === level ? onClose() : (await setLevel(action.id, l), setChanged(l)))}>
            {l.toUpperCase()} {l === level && <span className="text-base">(obecny)</span>}
          </Btn>
        ))}
      </div>
    </Dialog>
  )
}

function PersonnelDialog({ action, units, sectors, onClose }) {
  const [marks, setMarks] = useState({})
  const sname = (u) => (u.sectorId ? sectors.find((s) => s.id === u.sectorId)?.name : DISPO)
  const save = async () => {
    await logPersonnel(action.id, units.map((u) => ({ name: u.name, state: marks[u.id] ?? null })))
    onClose()
  }
  return (
    <Dialog title="Stan osobowy" onClose={onClose} wide footer={units.length > 0 && <Btn variant="primary" onClick={save}>ZAPISZ</Btn>}>
      {units.length === 0 && <p className="text-lg">Brak zastępów na tablicy.</p>}
      <ul className="grid gap-2 landscape:grid-cols-2">
        {units.map((u) => {
          const m = marks[u.id]
          return (
            <li key={u.id} className={`flex items-center gap-2 rounded-lg border-2 px-2 py-1 ${m === 'brak' ? 'border-alarm' : 'border-line'}`}>
              <span className="mr-auto min-w-0">
                <span className="block truncate text-lg font-black">{u.name}</span>
                <span className="block truncate text-sm text-muted">{sname(u)}</span>
              </span>
              <Btn className="min-h-12 px-3" variant={m === 'ok' ? 'primary' : 'default'} aria-pressed={m === 'ok'} aria-label={`${u.name}: OK`}
                onClick={() => setMarks({ ...marks, [u.id]: 'ok' })}>
                OK
              </Btn>
              <Btn className={`min-h-12 px-3 ${m === 'brak' ? 'border-alarm text-alarm' : ''}`} aria-pressed={m === 'brak'} aria-label={`${u.name}: BRAK`}
                onClick={() => setMarks({ ...marks, [u.id]: 'brak' })}>
                {m === 'brak' && <TriangleAlert size={20} />} BRAK
              </Btn>
            </li>
          )
        })}
      </ul>
    </Dialog>
  )
}

function DecisionDialog({ action, onClose }) {
  const [decision, setDecision] = useState('')
  const [reason, setReason] = useState('')
  const [err, setErr] = useState(null)
  const save = async () => {
    if (!decision.trim()) return setErr('Wpisz treść decyzji.')
    await logDecision(action.id, decision, reason)
    onClose()
  }
  const area = 'rounded-lg border-2 border-line bg-surface px-3 py-2 text-xl'
  return (
    <Dialog title="Decyzja KDR" onClose={onClose} footer={<Btn variant="primary" onClick={save}>ZAPISZ DECYZJĘ</Btn>}>
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-lg font-bold">
          Decyzja
          <textarea rows={2} value={decision} onChange={(e) => (setDecision(e.target.value), setErr(null))} className={area} />
        </label>
        <label className="flex flex-col gap-1 text-lg font-bold">
          Uzasadnienie
          <textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} className={area} />
        </label>
        {err && <p role="alert" className="font-bold text-alarm">{err}</p>}
        <p className="text-sm text-muted">Godzina zapisze się sama.</p>
      </div>
    </Dialog>
  )
}

function JournalDialog({ action, onClose }) {
  const events = useLiveQuery(
    () => db.events.where('actionId').equals(action.id).filter((e) => e.type !== 'probe').reverse().sortBy('at'),
    [action.id],
    [],
  )
  const shown = events.slice(0, 12)
  return (
    <Dialog title="Dziennik akcji" onClose={onClose} wide>
      <ul className="flex flex-col gap-1">
        {shown.map((e) => (
          <li key={e.id} data-wpis className="flex gap-3 truncate border-b border-line py-0.5 text-base">
            <span className="tabular shrink-0 font-black">{fmtHM(e.at)}</span>
            <span className={`truncate ${e.type === 'kdr_decision' || e.text.includes('BRAK') ? 'font-black' : ''}`}>{e.text}</span>
          </li>
        ))}
      </ul>
      {events.length > shown.length && (
        <p className="mt-2 text-sm text-muted">Pokazano 12 ostatnich z {events.length} wpisów. Pełny dziennik – w raporcie ODO.</p>
      )}
    </Dialog>
  )
}

function EndDialog({ action, rotas, onClose }) {
  const inZone = rotas.filter((r) => ACTIVE_STATUSES.includes(r.status))
  return (
    <Dialog
      title="Zakończyć akcję?"
      onClose={onClose}
      footer={
        <Btn variant="primary" onClick={async () => (await endAction(action.id), onClose())}>
          {inZone.length ? 'ZAKOŃCZ MIMO TO' : 'ZAKOŃCZ AKCJĘ'}
        </Btn>
      }
    >
      {inZone.length ? (
        <p className="flex items-center gap-2 text-xl font-black text-alarm">
          <TriangleAlert size={28} /> W strefie są jeszcze roty ODO: {inZone.map((r) => r.label).join(', ')}.
        </p>
      ) : (
        <p className="text-lg">Akcja (tablica i ODO) trafi do historii, skąd wygenerujesz raport.</p>
      )}
    </Dialog>
  )
}

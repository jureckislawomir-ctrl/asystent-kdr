// Krok 2B: okna „Przekaż kontrolę” (kod QR) i „Przejmij kontrolę” (skaner aparatem). Wszystko offline.
import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import jsQR from 'jsqr'
import { QrCode, ScanLine, TriangleAlert, Check } from 'lucide-react'
import { Btn, Dialog } from '../../components/ui'
import { useOdo } from './OdoContext'
import { db, handOverAction, importHandover } from './db'
import { packAction, encodeHandover, createCollector, decodeHandover, unpackAction, summarize } from './handover'
import { ACTIVE_STATUSES, fmtHM } from './logic'

const QR_BOX = 'aspect-square w-[min(56vh,84vw)] landscape:w-[min(60vh,44vw)]'
const CYCLE_MS = 1500

// ---------- tablet przekazujący ----------
export function HandoverOutDialog() {
  const { action, rotas, close } = useOdo()
  const [codes, setCodes] = useState(null)
  const [error, setError] = useState(null)
  const [k, setK] = useState(0)
  const [confirm, setConfirm] = useState(false)
  const canvas = useRef(null)

  // paczka liczona z aktualnych danych – każda zmiana rot (np. kontrola z alarmu) daje nowy kod
  useEffect(() => {
    if (!action) return
    let alive = true
    ;(async () => {
      try {
        const events = await db.events.where('actionId').equals(action.id).sortBy('at')
        const list = await encodeHandover(packAction({ action, rotas, events }))
        if (alive) (setCodes(list), setK(0))
      } catch (e) {
        if (alive) setError(e?.message || String(e))
      }
    })()
    return () => {
      alive = false
    }
  }, [action, rotas])

  // kilka kodów – pokazywane po kolei w pętli, drugi tablet zbiera je w dowolnej kolejności
  useEffect(() => {
    if (!codes || codes.length < 2) return
    const t = setInterval(() => setK((x) => (x + 1) % codes.length), CYCLE_MS)
    return () => clearInterval(t)
  }, [codes])

  useEffect(() => {
    if (!codes || !canvas.current) return
    const c = canvas.current
    QRCode.toCanvas(c, [{ data: codes[k], mode: 'alphanumeric' }], { errorCorrectionLevel: 'M', margin: 4, scale: 8 })
      .then(() => {
        // biblioteka wpisuje stały rozmiar w px – kod ma wypełnić całe pole (inaczej gęsty kod jest przycięty)
        c.style.width = '100%'
        c.style.height = '100%'
      })
      .catch((e) => setError(e?.message || String(e)))
  }, [codes, k])

  if (!action) return null
  const inZone = rotas.filter((r) => ACTIVE_STATUSES.includes(r.status))

  return (
    <Dialog
      wide
      title="Przekaż kontrolę ODO"
      onClose={close}
      footer={
        confirm ? (
          <>
            <p className="mr-auto flex items-center gap-2 text-lg font-black text-warn">
              <TriangleAlert size={24} className="shrink-0" /> Drugi tablet pokazuje roty? Tu kontrola się zakończy.
            </p>
            <Btn onClick={() => setConfirm(false)}>Wróć</Btn>
            <Btn variant="primary" className="text-xl" onClick={async () => (await handOverAction(action.id), close())}>
              TAK – PRZEKAZANO
            </Btn>
          </>
        ) : (
          <Btn variant="primary" className="min-w-56 text-xl" disabled={!codes} onClick={() => setConfirm(true)}>
            PRZEKAZANO
          </Btn>
        )
      }
    >
      <div className="flex flex-col items-center gap-4 landscape:flex-row landscape:items-start">
        <div className={`${QR_BOX} shrink-0 overflow-hidden rounded-lg bg-white p-1`} data-qr-kod={codes ? `${k + 1}/${codes.length}` : ''}>
          {codes ? (
            <canvas ref={canvas} className="h-full w-full" style={{ imageRendering: 'pixelated' }} aria-label={`Kod QR przekazania ${k + 1} z ${codes.length}`} />
          ) : (
            <p className="p-4 text-lg text-black">{error ? `Błąd: ${error}` : 'Przygotowuję kod…'}</p>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-3 text-lg">
          {codes && codes.length > 1 && (
            <p className="tabular text-2xl font-black">
              Kod {k + 1} z {codes.length} <span className="text-base font-bold text-muted">– zmienia się sam co {String(CYCLE_MS / 1000).replace('.', ',')} s</span>
            </p>
          )}
          <ol className="flex list-decimal flex-col gap-1 pl-6">
            <li>Na drugim tablecie: ODO → <b>Przejmij</b>.</li>
            <li>Skieruj aparat na ten kod{codes && codes.length > 1 ? ' i trzymaj, aż zbierze wszystkie' : ''}.</li>
            <li>Gdy drugi tablet pokaże roty – stuknij <b>PRZEKAZANO</b>.</li>
          </ol>
          <p className="text-muted">
            Roty: {rotas.filter((r) => r.kind === 'rota').length}, w strefie: {inZone.reduce((n, r) => n + r.members.length, 0)} os. Działa bez internetu.
          </p>
        </div>
      </div>
    </Dialog>
  )
}

// ---------- tablet przejmujący ----------
export function HandoverInDialog() {
  const { action, close } = useOdo()
  const [phase, setPhase] = useState(action ? 'blocked' : 'scan') // scan | confirm | blocked | error
  const [progress, setProgress] = useState(null)
  const [error, setError] = useState(null)
  const [found, setFound] = useState(null) // { unpacked, summary }
  const video = useRef(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (phase !== 'scan') return
    let stream
    let timer
    let alive = true
    const collector = createCollector()
    const frame = document.createElement('canvas')
    const ctx = frame.getContext('2d', { willReadFrequently: true })
    ;(async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
        if (!alive) return
        video.current.srcObject = stream
        await video.current.play().catch(() => {})
        timer = setInterval(async () => {
          const v = video.current
          if (!v || !v.videoWidth) return
          const scale = Math.min(1, 960 / v.videoWidth)
          frame.width = Math.round(v.videoWidth * scale)
          frame.height = Math.round(v.videoHeight * scale)
          ctx.drawImage(v, 0, 0, frame.width, frame.height)
          const img = ctx.getImageData(0, 0, frame.width, frame.height)
          const hit = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })
          if (!hit) return
          const st = collector.add(hit.data)
          if (st.foreign) return setError('To nie jest kod przekazania Asystenta KDR.')
          setError(null)
          setProgress({ n: st.n, have: st.have })
          if (!st.complete) return
          clearInterval(timer)
          try {
            const pack = await decodeHandover(collector.data())
            if (alive) (setFound({ unpacked: unpackAction(pack), summary: summarize(pack) }), setPhase('confirm'))
          } catch (e) {
            if (alive) (setError(`Nie udało się odczytać danych: ${e?.message || e}`), setPhase('error'))
          }
        }, 200)
      } catch (e) {
        if (alive) {
          setError(e?.name === 'NotAllowedError' ? 'Brak dostępu do aparatu – zezwól w ustawieniach strony w Chrome.' : `Aparat niedostępny: ${e?.message || e}`)
          setPhase('error')
        }
      }
    })()
    return () => {
      alive = false
      clearInterval(timer)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [phase])

  const take = async () => {
    setBusy(true)
    try {
      await importHandover(found.unpacked)
      close()
    } catch (e) {
      setError(e?.message || String(e))
      setBusy(false)
    }
  }

  const s = found?.summary
  return (
    <Dialog
      wide
      title="Przejmij kontrolę ODO"
      onClose={close}
      footer={
        phase === 'confirm' ? (
          <>
            <Btn onClick={() => (setFound(null), setProgress(null), setPhase('scan'))}>Skanuj ponownie</Btn>
            <Btn variant="primary" className="min-w-56 text-xl" disabled={busy} onClick={take}>
              {busy ? 'Zapisywanie…' : 'PRZEJMIJ'}
            </Btn>
          </>
        ) : phase === 'error' ? (
          <Btn onClick={() => (setError(null), setProgress(null), setPhase('scan'))}>Spróbuj ponownie</Btn>
        ) : null
      }
    >
      {phase === 'blocked' && (
        <p className="flex items-start gap-2 rounded-lg border-2 border-warn px-3 py-2 text-xl font-black text-warn" role="alert">
          <TriangleAlert size={28} className="shrink-0" /> Na tym tablecie trwa kontrola ODO. Zakończ ją, zanim przejmiesz roty z innego tabletu – inaczej dwie akcje by się pomieszały.
        </p>
      )}

      {phase === 'scan' && (
        <div className="flex flex-col items-center gap-3 landscape:flex-row landscape:items-start">
          <video ref={video} playsInline muted className={`${QR_BOX} shrink-0 rounded-lg bg-black object-cover`} />
          <div className="flex min-w-0 flex-col gap-3 text-lg">
            <p className="flex items-center gap-2 text-xl font-black">
              <ScanLine size={26} /> Skieruj aparat na kod QR na tablecie przekazującym.
            </p>
            <p className="tabular text-2xl font-black" data-qr-postep={progress ? `${progress.have.length}/${progress.n}` : '0'}>
              {progress ? `Zeskanowano ${progress.have.length} z ${progress.n}` : 'Szukam kodu…'}
            </p>
            {error && <p className="font-bold text-warn">{error}</p>}
          </div>
        </div>
      )}

      {phase === 'confirm' && s && (
        <div className="flex flex-col gap-3 text-lg" data-przejecie-podsumowanie>
          <p className="flex items-center gap-2 text-2xl font-black">
            <Check size={28} /> Kod odczytany – przekazano o {fmtHM(s.handedAt)}
          </p>
          <ul className="tabular flex flex-col gap-1">
            <li>
              Roty: <b>{s.rotas}</b>
              {s.ra ? ' + RA' : ''} · w strefie: <b>{s.inZone} os.</b>
              {s.labels.length ? ` (${s.labels.join(', ')})` : ''}
            </li>
            <li>
              Rezerwa {s.settings.reserve} bar · kontrola co {s.settings.intervalMin} min · wpisów w dzienniku: {s.events}
            </li>
          </ul>
          <p className="text-muted">Po przejęciu minutniki kontroli liczą się od prawdziwych godzin odczytów – zaległa kontrola od razu włączy alarm.</p>
          {error && <p className="font-bold text-warn" role="alert">{error}</p>}
        </div>
      )}

      {phase === 'error' && (
        <p className="flex items-start gap-2 text-xl font-black text-warn" role="alert">
          <TriangleAlert size={28} className="shrink-0" /> {error}
        </p>
      )}
    </Dialog>
  )
}

export const HandoverIcons = { QrCode, ScanLine }

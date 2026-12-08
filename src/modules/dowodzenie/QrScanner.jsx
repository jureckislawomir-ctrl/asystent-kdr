import { useEffect, useRef, useState } from 'react'
import jsQR from 'jsqr'

/** Podgląd aparatu (tylny) z odczytem kodu QR co 200 ms. onCode(text) – po każdym odczycie (wołający decyduje, co dalej). */
export default function QrScanner({ onCode, paused = false, className = '' }) {
  const video = useRef(null)
  const cb = useRef(onCode)
  cb.current = onCode
  const pausedRef = useRef(paused)
  pausedRef.current = paused
  const [error, setError] = useState(null)

  useEffect(() => {
    let alive = true
    let stream
    let timer
    const frame = document.createElement('canvas')
    const ctx = frame.getContext('2d', { willReadFrequently: true })
    ;(async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
        if (!alive) return stream.getTracks().forEach((t) => t.stop())
        video.current.srcObject = stream
        await video.current.play().catch(() => {})
        timer = setInterval(() => {
          const v = video.current
          if (pausedRef.current || !v || !v.videoWidth) return
          const scale = Math.min(1, 960 / v.videoWidth)
          frame.width = Math.round(v.videoWidth * scale)
          frame.height = Math.round(v.videoHeight * scale)
          ctx.drawImage(v, 0, 0, frame.width, frame.height)
          const img = ctx.getImageData(0, 0, frame.width, frame.height)
          const hit = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })
          if (hit?.data) cb.current(hit.data)
        }, 200)
      } catch (e) {
        if (alive)
          setError(e?.name === 'NotAllowedError' ? 'Brak dostępu do aparatu – zezwól w ustawieniach strony w Chrome.' : `Aparat niedostępny: ${e?.message || e}`)
      }
    })()
    return () => {
      alive = false
      clearInterval(timer)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  return (
    <div className={`relative overflow-hidden rounded-lg border-2 border-line bg-black ${className}`}>
      <video ref={video} muted playsInline className="h-full w-full object-cover" aria-label="Podgląd aparatu – skieruj na naklejkę QR" />
      {error && <p className="absolute inset-0 flex items-center justify-center bg-bg p-3 text-center font-bold text-warn">{error}</p>}
    </div>
  )
}

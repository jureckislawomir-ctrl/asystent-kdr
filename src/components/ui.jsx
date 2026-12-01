import { useEffect, useRef } from 'react'

// Wspólne elementy „bojowe”: duże cele dotykowe, stan opisany tekstem, nie tylko kolorem.

const VARIANT = {
  default: 'border-line bg-surface text-fg',
  primary: 'border-accent bg-accent text-accent-fg',
  warn: 'border-warn bg-surface text-warn',
  ghost: 'border-line bg-bg text-fg',
}

export function Btn({ variant = 'default', className = '', children, ...rest }) {
  return (
    <button
      type="button"
      {...rest}
      className={`flex min-h-14 items-center justify-center gap-2 rounded-lg border-2 px-4 text-lg font-bold active:bg-fg active:text-bg disabled:opacity-40 ${VARIANT[variant]} ${className}`}
    >
      {children}
    </button>
  )
}

export function Dialog({ title, onClose, children, footer, wide = false, headerExtra = null }) {
  return (
    <div className="fixed inset-0 z-40 flex items-stretch justify-center bg-black/70 p-2 sm:items-center sm:p-4" role="dialog" aria-label={title}>
      <div className={`flex max-h-full w-full flex-col rounded-xl border-2 border-line bg-bg ${wide ? 'max-w-5xl' : 'max-w-3xl'}`}>
        <div className="flex items-center gap-3 border-b-2 border-line px-4 py-2">
          <h2 className="mr-auto text-2xl font-black">{title}</h2>
          {headerExtra}
          {onClose && (
            <Btn variant="ghost" onClick={onClose} aria-label="Zamknij">
              Anuluj
            </Btn>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-3 border-t-2 border-line px-4 py-3">{footer}</div>}
      </div>
    </div>
  )
}

const MAX_BAR = 400
const STEPS = [-50, -10, 10, 50]

/**
 * Wpisywanie ciśnień bez klawiatury (decyzja użytkownika 01.12): każde pole startuje od wartości
 * wyjściowej (WEJŚCIE – 300 bar, dalej – ostatnie najniższe ciśnienie w rocie) i zmienia się
 * przyciskami −50 / −10 / +10 / +50. Duże cele dotykowe, każde pole ma własne przyciski.
 * extra(i): dodatkowa informacja pod nazwą pola (np. WYCOFAJ, ostrzeżenie).
 */
export function PressureFields({ names, values, setValues, extra, max = [] }) {
  // max[i]: górny limit pola – ciśnienie w butli nie rośnie, więc nie można wpisać więcej niż ostatnio (decyzja użytkownika 01.12)
  const cap = (i) => (Number.isFinite(max[i]) ? max[i] : MAX_BAR)
  // aktualny stan w refie – kolejne szybkie stuknięcia nie czekają na odświeżenie ekranu
  const valsRef = useRef(values)
  useEffect(() => {
    valsRef.current = values
  }, [values])
  const change = (i, delta) => {
    const cur = Number(valsRef.current[i])
    const v = Math.min(cap(i), Math.max(0, (Number.isFinite(cur) ? cur : 0) + delta))
    const next = names.map((_, k) => (k === i ? String(v) : valsRef.current[k] ?? ''))
    valsRef.current = next
    setValues(next)
  }
  const btn = 'flex min-h-16 items-center justify-center rounded-lg border-2 border-line bg-bg text-2xl font-black active:bg-fg active:text-bg'
  return (
    <div className="flex flex-col gap-3">
      {names.map((n, i) => (
        <div key={i} data-pressure-field={i} className="rounded-lg border-2 border-line bg-surface p-2">
          <p className="text-lg font-bold leading-tight">{n || `Ratownik ${i + 1}`}</p>
          {extra && <p className="text-sm text-muted">{extra(i)}</p>}
          {Number.isFinite(max[i]) && Number(values[i]) >= max[i] && (
            <p className="text-sm font-bold text-muted">Maksimum: ostatnio wpisane {max[i]} bar – ciśnienie nie może wzrosnąć.</p>
          )}
          <div className="mt-2 grid grid-cols-[1fr_1fr_minmax(8rem,1.5fr)_1fr_1fr] items-center gap-2">
            {STEPS.slice(0, 2).map((d) => (
              <button key={d} type="button" className={btn} onClick={() => change(i, d)} aria-label={`${n || `Ratownik ${i + 1}`}: ${d} bar`}>
                −{-d}
              </button>
            ))}
            <span className="tabular text-center text-5xl font-black" aria-live="polite" data-value={values[i] ?? ''}>
              {values[i] || '—'}
              <span className="ml-1 text-base font-bold text-muted">bar</span>
            </span>
            {STEPS.slice(2).map((d) => (
              <button
                key={d}
                type="button"
                className={`${btn} disabled:border-dashed disabled:text-muted disabled:opacity-40`}
                disabled={Number(values[i]) >= cap(i)}
                onClick={() => change(i, d)}
                aria-label={`${n || `Ratownik ${i + 1}`}: +${d} bar`}
              >
                +{d}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

/** Godzina zdarzenia: domyślnie „teraz” (albo pierwotna z przywróconego wpisu – base), z korektą ±1 min (nie w przyszłość). */
export function TimeAdjust({ offsetMin, setOffsetMin, label = 'Godzina', base = null }) {
  const at = new Date((base ?? Date.now()) + offsetMin * 60_000)
  const canPlus = at.getTime() + 60_000 <= Date.now()
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="text-lg font-bold">{label}:</span>
      <span className="tabular text-3xl font-black">
        {at.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}
      </span>
      <span className="text-sm text-muted">
        {base ? '(pierwotna – z przywróconego wpisu)' : offsetMin === 0 ? '(teraz)' : `(${offsetMin} min)`}
      </span>
      <Btn onClick={() => setOffsetMin(offsetMin - 1)}>−1 min</Btn>
      <Btn onClick={() => setOffsetMin(offsetMin + 1)} disabled={!canPlus}>
        +1 min
      </Btn>
    </div>
  )
}

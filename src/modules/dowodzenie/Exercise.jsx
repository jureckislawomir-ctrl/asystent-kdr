import { useState } from 'react'
import { GraduationCap, Flag } from 'lucide-react'
import { Btn, Dialog } from '../../components/ui'
import { useOdo } from '../odo/OdoContext'
import { deleteAction } from '../odo/db'

/** Pasek ćwiczenia w całej aplikacji (tekst + ikona + przerywana ramka – nie tylko kolor). Decyzja użytkownika 08.12. */
export default function ExerciseBanner() {
  const { action } = useOdo()
  const [confirm, setConfirm] = useState(false)
  if (!action?.exercise) return null
  return (
    <>
      <div
        data-cwiczenie
        role="status"
        className="no-print flex items-center gap-3 border-y-4 border-dashed border-accent bg-surface px-3 py-1 text-accent"
      >
        <GraduationCap size={28} className="shrink-0" />
        <p className="mr-auto text-lg font-black">
          ĆWICZENIE <span className="hidden font-bold sm:inline">– dane nie trafiają do historii akcji</span>
        </p>
        <Btn onClick={() => setConfirm(true)}>
          <Flag size={22} /> Zakończ ćwiczenie
        </Btn>
      </div>
      {confirm && (
        <Dialog
          title="Zakończyć ćwiczenie?"
          onClose={() => setConfirm(false)}
          footer={
            <Btn variant="primary" onClick={async () => {
              try {
                await deleteAction(action.id)
              } finally {
                setConfirm(false)
              }
            }}>
              TAK – ZAKOŃCZ I USUŃ DANE ĆWICZENIA
            </Btn>
          }
        >
          <p className="text-lg">
            Roty ODO, zastępy, odcinki i dziennik ćwiczenia zostaną usunięte z tabletu. Jeśli chcesz omówić ćwiczenie, najpierw otwórz raport w ODO.
          </p>
        </Dialog>
      )}
    </>
  )
}

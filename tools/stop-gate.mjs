// Bramka Claude Code (hook „Stop”): gdy agent chce zakończyć pracę, a `npm run verify` nie przechodzi,
// odsyła go do poprawek – maks. MAX_RUND razy na jedno polecenie użytkownika. Potem puszcza,
// a agent opisuje problem w RAPORT.md (żeby nie palić tokenów w nieskończoność).
// `node tools/stop-gate.mjs --reset` (hook „UserPromptSubmit”) zeruje licznik przy nowym poleceniu.
// Gdy w tej turze nie zmieniono plików aplikacji (git status czysty w src/ i tools/), bramka nie uruchamia testów.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'

const MAX_RUND = 5
const PLIK = '.claude/.rundy.json'

const czytaj = () => (existsSync(PLIK) ? JSON.parse(readFileSync(PLIK, 'utf8')).runda : 0)
const zapisz = (runda) => {
  mkdirSync('.claude', { recursive: true })
  writeFileSync(PLIK, JSON.stringify({ runda }))
}

if (process.argv.includes('--reset')) {
  zapisz(0)
  process.exit(0)
}

// bez zmian w kodzie (np. sama rozmowa) – nie ma czego sprawdzać
const zmiany = spawnSync('git', ['status', '--porcelain', '--', 'src', 'tools', 'public', 'index.html', 'vite.config.js', 'package.json'], { encoding: 'utf8' })
if (zmiany.status === 0 && !zmiany.stdout.trim() && czytaj() === 0) process.exit(0)

const r = spawnSync('node', ['tools/verify.mjs'], { encoding: 'utf8', maxBuffer: 64 << 20 })
if (r.status === 0) {
  zapisz(0)
  process.exit(0)
}

const runda = czytaj() + 1
zapisz(runda)
if (runda > MAX_RUND) process.exit(0)

process.stderr.write(
  `Testy nie przechodzą (runda poprawek ${runda}/${MAX_RUND}). Popraw błędy, zanim skończysz. ` +
    `Nie osłabiaj testów, żeby przeszły – jeśli test jest sprzeczny z CLAUDE.md, opisz to w RAPORT.md.\n\n${r.stdout}`
)
process.exit(2) // kod 2 = Claude Code nie pozwala zakończyć i pokazuje agentowi błędy

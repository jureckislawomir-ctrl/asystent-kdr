// Jedno polecenie sprawdzające całą aplikację: `npm run verify`.
// 1) logika ODO z wykresem WSZP, 2) build, 3) testy ekranu tools/check_*.py na zbudowanej wersji (z Service Workerem).
// Wypisuje krótkie podsumowanie i TYLKO linie z błędami – żeby agent nie przepalał tokenów na całe logi.
import { spawn, spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'

const PORT = 4173
const URL = `http://localhost:${PORT}/`
const only = process.argv.slice(2) // np. `npm run verify -- check_odo` – tylko wybrane testy ekranu
const summary = []
let failed = false

const tail = (s, n) => s.split('\n').filter((l) => l.trim()).slice(-n).join('\n')
const run = (cmd, args, opts = {}) => spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 << 20, ...opts })

// 1. logika – wszystkie tools/test_*.mjs (wzory WSZP, przekazanie QR, …)
let r
for (const t of readdirSync('tools').filter((f) => /^test_.*\.mjs$/.test(f)).sort()) {
  r = run('node', [`tools/${t}`])
  summary.push(`${r.status === 0 ? 'OK ' : 'ZŁE'} ${t}: ${(r.stdout.match(/Wynik: .*/) || ['przerwany'])[0]}`)
  if (r.status !== 0) {
    failed = true
    console.log(`--- ${t} ---\n${r.stdout.split('\n').filter((l) => /BŁĄD|błąd|Error/i.test(l)).slice(0, 20).join('\n') || tail(r.stdout + r.stderr, 20)}`)
  }
}

// 2. build
r = run('npm', ['run', 'build', '--silent'], { shell: true })
summary.push(`${r.status === 0 ? 'OK ' : 'ZŁE'} build`)
if (r.status !== 0) {
  failed = true
  console.log(`--- build ---\n${tail(r.stdout + r.stderr, 25)}`)
}

// 3. testy ekranu
if (r.status === 0) {
  const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { shell: true, stdio: 'ignore', detached: true })
  let up = false
  for (let i = 0; i < 40 && !up; i++) {
    try {
      up = (await fetch(URL)).ok
    } catch {
      await new Promise((res) => setTimeout(res, 250))
    }
  }
  const tests = readdirSync('tools')
    .filter((f) => /^check_.*\.py$/.test(f))
    .filter((f) => !only.length || only.some((o) => f.includes(o)))
    .sort()
  for (const t of tests) {
    const out = run('python3', [`tools/${t}`, URL, '/tmp/kdr-zrzuty'], { timeout: 400_000 })
    const txt = (out.stdout || '') + (out.stderr || '')
    const score = (txt.match(/Wynik: .*/) || ['przerwany'])[0]
    summary.push(`${out.status === 0 ? 'OK ' : 'ZŁE'} ${t}: ${score}`)
    if (out.status !== 0) {
      failed = true
      const errs = txt.split('\n').filter((l) => l.startsWith('BŁĄD'))
      // przy wyjątku (np. nie znaleziono przycisku) – ostatnie linie śladu i log Playwrighta
      const crash = /Traceback/.test(txt) ? tail(txt.slice(txt.lastIndexOf('Traceback')), 12) : ''
      console.log(`--- ${t} ---\n${[...errs.slice(0, 15), crash].filter(Boolean).join('\n')}`)
    }
  }
  try {
    process.kill(-server.pid)
  } catch {}
}

console.log(`\n=== VERIFY ===\n${summary.join('\n')}\n${failed ? 'SĄ BŁĘDY – popraw przed zakończeniem' : 'WSZYSTKO PRZESZŁO'}`)
process.exit(failed ? 1 : 0)

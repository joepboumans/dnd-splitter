// Stands in for the app in startTimes.test.ts: reports as the app does, or does what its plan says for this start instead.
// node stand-in-app.mjs <folder> <plan>...: each start takes the next step of the plan: `crash`, `hang`, or when its Map was drawn (ms),
// with `+` and how long Show took after it.
import { spawn } from 'node:child_process'
import { appendFileSync, existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { strFromU8, unzipSync } from 'fflate'

const [folder, ...plan] = process.argv.slice(2)
if (plan[0] === 'through-npm') {
  // As npm does: starts the app and ends with it.
  spawn(process.execPath, [process.argv[1], folder, ...plan.slice(1)], { stdio: 'inherit' }).on('exit', (code) => process.exit(code ?? 1))
} else {
  const starts = join(folder, 'starts')
  const step = plan[existsSync(starts) ? readFileSync(starts, 'utf8').trim().split('\n').length : 0]
  const userData = process.env.DND_SPLITTER_USER_DATA
  const settings = JSON.parse(readFileSync(join(userData, 'settings.json'), 'utf8'))
  const library = settings.libraryFolder ?? join(userData, 'library')
  const { notesFolder } = JSON.parse(strFromU8(unzipSync(readFileSync(settings.lastProjectPath))['project.json'])).state
  appendFileSync(starts, `${JSON.stringify({ pid: process.pid, userData, settings, library: readdirSync(library), notesFolder, notes: notesFolder && readdirSync(notesFolder) })}\n`)
  // The app saves all of these, and the DM can write in a Note that comes back open.
  for (const file of [join(userData, 'settings.json'), settings.lastProjectPath, join(library, 'library.json'), ...(notesFolder ? [join(notesFolder, 'Cave.md')] : [])]) appendFileSync(file, ' ')
  const report = (event, at) => appendFileSync(process.env.DND_SPLITTER_TIMES, `${JSON.stringify({ event, at, pid: process.pid })}\n`)
  report('started', 0)
  if (step === 'crash') {
    console.error('Something broke')
    process.exit(3)
  }
  if (step !== 'hang') {
    const [drawn, show] = step.split('+').map(Number)
    report('map-drawn', drawn)
    if (show) {
      report('show', drawn + 1000)
      report('table-view-visible', drawn + 1000 + show)
    }
  }
  // Until it is closed.
  setInterval(() => {}, 1000)
}

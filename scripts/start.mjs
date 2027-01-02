// Runs `npm start`: starts the app right away when nothing changed since its last build, and builds it first when something
// did. npm runs this in the root of the checkout.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, relative, resolve } from 'node:path'
import { currentElectronDisplaySetup, currentGpuSetup } from './electronDisplay.mjs'

/** Everything a build depends on, under the name the terminal gives it. What a build starts to read from elsewhere goes in here too. */
const BUILT_FROM = {
  "the app's source": ['src', 'resources'],
  'the app icon': ['build'],
  "the build's settings": ['electron.vite.config.ts', 'tsconfig.json'],
  'the package list': ['package.json', 'package-lock.json'],
  // npm writes down here what it installed.
  'the installed packages': ['node_modules/.package-lock.json'],
}

/** What the last build that worked was made from, and the build folder as it left it. */
const LAST_BUILD = '.cache/npm-start.json'

/** The files at `path`: itself, or everything in it when it is a folder. */
function filesAt(path) {
  if (!statSync(path).isDirectory()) return [path]
  return readdirSync(path).sort().flatMap((name) => filesAt(`${path}/${name}`))
}

/** Changes with the name and the contents of every file at `paths`, and not with their times, which a checkout changes too. */
function fingerprint(paths) {
  const hash = createHash('sha256')
  for (const file of paths.flatMap(filesAt)) {
    const contents = readFileSync(file)
    hash.update(`${file}\0${contents.length}\0`).update(contents)
  }
  return hash.digest('hex')
}

/** What a build made now is made from, or the file that can't be read: then there is no telling what changed. */
function readNow() {
  try {
    return { from: Object.fromEntries(Object.entries(BUILT_FROM).map(([what, paths]) => [what, fingerprint(paths)])) }
  } catch (error) {
    if (!error.path) throw error
    return { unreadable: relative('.', error.path) }
  }
}

/** The files in the build folder with their times, which every write changes, also one of the same contents. */
function buildFolder() {
  return filesAt('out').map((file) => {
    const { size, mtimeMs } = statSync(file)
    return `${file} ${size} ${mtimeMs}`
  })
}

function readLastBuild() {
  try {
    return JSON.parse(readFileSync(LAST_BUILD, 'utf8'))
  } catch {
    return null
  }
}

/** Why the app has to be built before it starts, or nothing when its last build is up to date. */
function whyBuild({ from, unreadable }) {
  if (unreadable) return `${unreadable} can't be read`
  const last = readLastBuild()
  if (!last || !existsSync('out')) return 'there is no finished build yet'
  const changed = Object.keys(from).filter((what) => from[what] !== last.from[what])
  if (changed.length > 0) return `${new Intl.ListFormat('en-GB').format(changed)} changed since the last build`
  if (String(buildFolder()) !== String(last.made)) return 'something else used the build folder since the last build'
}

// Read before the build, so that a file saved while it runs makes the next start build again.
const now = readNow()
const why = whyBuild(now)
if (why) {
  console.log(`Building the app first: ${why}.`)
  // Gone until this build has worked, so that a failed or interrupted one is never taken for finished.
  rmSync(LAST_BUILD, { force: true })
  const build = spawnSync(process.execPath, ['node_modules/electron-vite/bin/electron-vite.js', 'build'], { stdio: 'inherit' })
  if (build.status !== 0) {
    console.error('The build failed, so the app was not started.')
    process.exit(build.status || 1)
  }
  if (now.from) {
    mkdirSync(dirname(LAST_BUILD), { recursive: true })
    writeFileSync(LAST_BUILD, JSON.stringify({ from: now.from, made: buildFolder() }))
  }
}

const display = currentElectronDisplaySetup()
const gpu = currentGpuSetup()
const passed = process.argv.slice(2)
// Through electron-vite, which started Electron before, arguments needed a second `--`: that still works.
if (passed[0] === '--') passed.shift()
const electron = createRequire(resolve('package.json'))('electron')
const app = spawnSync(electron, ['.', ...display.args, ...gpu.args, ...passed], { stdio: 'inherit', env: { ...process.env, ...display.env, ...gpu.env } })
if (app.error) throw app.error
if (app.signal) process.kill(process.pid, app.signal)
process.exit(app.status ?? 1)

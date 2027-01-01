// Times how long the app takes from the start command until its Map is drawn, and from Show until players see the Table View window, for
// `npm run measure:start` (measure-start.mjs).
import { execFile, spawn } from 'node:child_process'
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { parseArgs, promisify } from 'node:util'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { createJiti } from 'jiti'

const root = fileURLToPath(new URL('..', import.meta.url))
const onWindows = process.platform === 'win32'

/** How long the app gets to quit by itself, and then to be gone once it is ended. */
const CLOSE_MS = 5000

/** The ways of starting that the command knows by name. Through a shell, as the DM types them. */
const NPM_WAYS = {
  start: { name: 'npm start', command: 'npm start', args: [], shell: true, usesBuild: true },
  dev: { name: 'npm run dev', command: 'npm run dev', args: [], shell: true, replacesBuild: true },
}

/** See startTimes.d.mts. */
export function readArguments(args, { platform = process.platform, folder = process.cwd() } = {}) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { starts: { type: 'string', default: '5' }, hidden: { type: 'boolean', default: false } } })
  const starts = Number(values.starts)
  if (!Number.isInteger(starts) || starts < 1) throw new Error(`--starts takes a whole number from 1, not ${values.starts}`)
  const ways = (positionals.length ? positionals : Object.keys(NPM_WAYS)).map((way) => NPM_WAYS[way] ?? appImage(way, platform, folder))
  return { ways, starts, hidden: values.hidden }
}

function appImage(path, platform, folder) {
  if (!/\.AppImage$/i.test(path)) throw new Error(`Don’t know how to start ${path}: give start, dev or the path of an AppImage`)
  if (platform !== 'linux') throw new Error(`${basename(path)} runs only on Linux`)
  const command = resolve(folder, path)
  const mode = statSync(command, { throwIfNoEntry: false })?.mode
  if (mode === undefined) throw new Error(`There is no ${command}`)
  if (process.platform === 'linux' && !(mode & 0o111)) throw new Error(`${basename(path)} may not be started yet: chmod +x "${command}"`)
  return { name: basename(path), command, args: [] }
}

/** See startTimes.d.mts. */
export async function measureStarts({ ways, starts, userData, print, limitMs = 60_000, showLimitMs = 10_000, now = Date.now, signal }) {
  const project = await lastProject(userData)
  print(`Project: ${basename(project.path)} (${megabytes(project.bytes.length)}). Its open Map: ${project.map}.`)
  if (!project.sent) print('Nothing of it was Sent yet, so Show is not timed.')
  const limits = { limitMs, showLimitMs: project.sent ? showLimitMs : 0 }
  const temp = mkdtempSync(join(tmpdir(), 'dnd-splitter-start-'))
  try {
    const copy = copyProject(project, temp)
    const results = ways.map((way, i) => ({ way, name: way.name, times: [], shows: [], failed: 0, userData: copyUserData(project, copy, join(temp, String(i))) }))
    // Those whose next start is not like the ones after it: there is something to build, or to read for the first time.
    const cold = new Set(results)
    for (let n = 1; n <= starts; n++) {
      for (const result of results) {
        const { way, name } = result
        let start = null
        if (cold.has(result)) {
          start = await timeStart(result, { ...limits, now, signal })
          if (!start.failure) {
            cold.delete(result)
            print(`${name}: a first start, not counted (${seconds(start.ms)})`)
          }
        }
        if (!start?.failure) start = await timeStart(result, { ...limits, now, signal })
        if (start.failure) {
          result.failed++
          print([`${name}: start ${n} of ${starts} failed, it ${start.failure}`, ...start.said].join('\n    '))
        } else {
          result.times.push(start.ms)
          if (start.showMs !== null) result.shows.push(start.showMs)
          print(`${name}: start ${n} of ${starts} took ${seconds(start.ms)}${start.showMs === null ? '' : `, and Show ${seconds(start.showMs)}`}`)
        }
        if (way.replacesBuild) for (const other of results) if (other.way.usesBuild) cold.add(other)
      }
    }
    for (const line of table('From Enter until the Map shows', results, 'times', starts)) print(line)
    if (project.sent) for (const line of table('From Show until the Table View window is visible', results, 'shows', starts)) print(line)
    return results.map(({ name, times, shows, failed }) => ({ name, times, shows, failed }))
  } finally {
    // Windows can hold on to a file for a moment after the app has closed.
    rmSync(temp, { recursive: true, force: true, maxRetries: 50, retryDelay: 100 })
  }
}

/** The app's own reader of Projects, of every version. Without a cache on disk, which jiti would put in node_modules. */
let core

/** The Project the app would open now, with what is measured of its open Map. */
async function lastProject(userData) {
  const settingsFile = join(userData, 'settings.json')
  const settings = existsSync(settingsFile) ? JSON.parse(readFileSync(settingsFile, 'utf8')) : {}
  const path = settings.lastProjectPath
  if (!path || !existsSync(path)) throw new Error('There is no last Project to measure with. Open one with a Map in the app first.')
  const bytes = new Uint8Array(readFileSync(path))
  const { Session } = await (core ??= createJiti(import.meta.url, { fsCache: false }).import('../src/core/index.ts'))
  const session = Session.load(bytes)
  const { map } = session.dmModel()
  if (!map?.pieces.length) throw new Error(`The last Project, ${basename(path)}, has no Map, so there is nothing to wait for. Open one with a Map in the app first.`)
  const images = [...new Set(map.pieces.map((piece) => piece.imageId))].map((id) => session.mapImageBytes(id)?.length ?? 0)
  const size = `${Math.round(map.width)}×${Math.round(map.height)} pixels, ${megabytes(images.reduce((sum, length) => sum + length, 0))}`
  return { userData, settings, path, bytes, sent: !!session.playerModel()?.map, map: images.length > 1 ? `${size} in ${images.length} images` : size }
}

/** The Project's bytes with a copy of its Notes folder in `to`: a Note that comes back open could be written in. */
function copyProject({ bytes }, to) {
  const files = unzipSync(bytes)
  const json = JSON.parse(strFromU8(files['project.json']))
  const { notesFolder } = json.state
  if (!notesFolder) return bytes
  json.state.notesFolder = join(to, 'Notes')
  copyFolder(notesFolder, json.state.notesFolder)
  // Packed as the app does it (projectFile.ts), or it would read the copy sooner than the Project itself.
  return zipSync({ ...files, 'project.json': [strToU8(JSON.stringify(json)), { level: 6 }] }, { level: 0 })
}

/** A user data folder of its own for each way of starting, which Electron's caches stay in from one start to the next. */
function copyUserData({ userData, settings, path }, project, to) {
  mkdirSync(to)
  const lastProjectPath = join(to, basename(path))
  writeFileSync(lastProjectPath, project)
  copyFolder(settings.libraryFolder ?? join(userData, 'library'), join(to, 'library'))
  // No Library folder means the one in the user data. An AppImage that finds an update would install it when it closes.
  writeFileSync(join(to, 'settings.json'), JSON.stringify({ ...settings, lastProjectPath, libraryFolder: null, lastNotesFolder: null, checkForUpdates: false }))
  return to
}

/** Copies a folder without what the app doesn't read: hidden files and linked folders, which could lead back to the folder itself. */
function copyFolder(from, to) {
  if (!existsSync(from)) return
  const top = realpathSync(from)
  const wanted = (path) => path === top || (!basename(path).startsWith('.') && (!lstatSync(path).isSymbolicLink() || !!statSync(path, { throwIfNoEntry: false })?.isFile()))
  cpSync(top, to, { recursive: true, dereference: true, filter: wanted })
}

/**
 * Starts the app once and closes it again. Resolves to how many `ms` after the start command its Map was drawn, and how long Show took, which
 * the app does by itself some time after that (`showMs`, null when the window did not appear); or to its `failure` and what was `said`.
 */
async function timeStart({ way, userData }, { now, limitMs, showLimitMs, signal }) {
  const report = join(userData, 'times')
  rmSync(report, { force: true })
  // Without what npm sets for the measuring command itself.
  const own = Object.entries(process.env).filter(([name]) => !/^(npm_.*|INIT_CWD)$/i.test(name))
  const env = { ...Object.fromEntries(own), DND_SPLITTER_USER_DATA: userData, DND_SPLITTER_TIMES: report }
  let limit = performance.now() + limitMs
  let ms = null
  let ended = null
  let said = ''

  const from = now()
  // In a process group of its own, except on Windows, which has none.
  const child = spawn(way.command, way.args, { cwd: root, env, shell: way.shell, detached: !onWindows, stdio: ['ignore', 'pipe', 'pipe'] })
  child.on('error', (error) => (ended = `could not be started: ${error.message}`))
  child.on('exit', (code, by) => (ended = `stopped before its Map was drawn (${by ? `signal ${by}` : `exit code ${code}`})`))
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (text) => (said = `${said}${text}`.slice(-5000)))

  const failed = (failure) => ({ failure, said: said.trim().split(/\r?\n/).slice(-15) })
  try {
    for (;;) {
      signal?.throwIfAborted()
      // Before the report is read, so that what came in just before the end counts.
      const over = ended
      const events = reported(report)
      const at = (name) => events.find(({ event }) => event === name)?.at
      if (ms === null && at('map-drawn') !== undefined) {
        ms = at('map-drawn') - from
        limit = performance.now() + showLimitMs
      }
      if (ms !== null) {
        const visible = at('table-view-visible')
        if (visible !== undefined) return { ms, showMs: visible - at('show') }
        if (over || performance.now() > limit) return { ms, showMs: null }
      } else if (over) return failed(over)
      else if (performance.now() > limit) {
        const silent = events.length ? '' : '. It never said that it started: versions up to 1.5.0 can’t be measured'
        return failed(`did not draw its Map within ${limitMs / 1000} s${silent}`)
      }
      await wait(20)
    }
  } finally {
    await close(child, reported(report)[0]?.pid)
  }
}

/** What the app reported so far, a line for each event; the last can be half written. */
function reported(file) {
  if (!existsSync(file)) return []
  return readFileSync(file, 'utf8').split('\n').slice(0, -1).map((line) => JSON.parse(line))
}

/**
 * Ends the app with all it was started through. On Linux it is asked to quit first, as an AppImage has to unmount itself. Windows can only end
 * it: what `taskkill` asks to close is not the DM View. The next start takes as long after either (1555 and 1543 ms, 8 starts each).
 */
async function close(child, appPid) {
  const left = () => [onWindows ? child.pid : -child.pid, appPid].some((pid) => pid && alive(pid))
  const gone = async () => {
    for (const until = performance.now() + CLOSE_MS; left() && performance.now() < until; ) await wait(20)
  }
  // All of it when the app itself has not started yet.
  if (!onWindows && child.pid && signalled(appPid ?? -child.pid, 'SIGTERM')) await gone()
  // What the app was started through first: that takes the app with it.
  for (const pid of [child.pid, appPid]) {
    if (!pid || !left()) continue
    await end(pid)
    await gone()
  }
  if (left()) throw new Error(`The app could not be closed (process ${appPid ?? child.pid})`)
}

function alive(pid) {
  try {
    return process.kill(pid, 0)
  } catch (error) {
    return error.code === 'EPERM'
  }
}

/** Ends a process with all it started. */
async function end(pid) {
  // It fails when the process has just gone by itself.
  if (onWindows) await promisify(execFile)('taskkill', ['/T', '/F', '/PID', String(pid)]).catch(() => {})
  else if (!signalled(-pid, 'SIGKILL')) signalled(pid, 'SIGKILL')
}

function signalled(pid, signal) {
  try {
    return process.kill(pid, signal)
  } catch {
    return false
  }
}

function table(title, results, column, starts) {
  const rows = results.map(({ name, [column]: times }) => {
    const spread = times.length ? [seconds(median(times)), `${(Math.min(...times) / 1000).toFixed(2)} to ${seconds(Math.max(...times))}`] : ['none', '']
    return [name, ...spread, `${times.length} of ${starts}`]
  })
  const all = [[title, 'Median', 'Fastest to slowest', 'Starts'], ...rows]
  const widths = all[0].map((_, column) => Math.max(...all.map((row) => row[column].length)))
  return ['', ...all.map((row) => row.map((cell, column) => cell.padEnd(widths[column])).join('   ').trimEnd())]
}

function median(times) {
  const sorted = [...times].sort((a, b) => a - b)
  const half = sorted.length / 2
  return (sorted[Math.ceil(half) - 1] + sorted[Math.floor(half)]) / 2
}

const seconds = (ms) => `${(ms / 1000).toFixed(2)} s`
const megabytes = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`

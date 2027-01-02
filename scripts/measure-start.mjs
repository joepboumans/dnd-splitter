// Starts the app several times and prints how long it took until the Map showed, and the Table View window after Show (docs/research/load-times.md):
//   npm run measure:start -- [start] [dev] [<path of an AppImage>]... [--starts <n>] [--hidden]
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { onHiddenScreen } from './hidden-screen.mjs'
import { measureStarts, readArguments } from './startTimes.mjs'

/** Where Electron keeps the app's user data. */
function userDataFolder() {
  const { APPDATA, DND_SPLITTER_USER_DATA, XDG_CONFIG_HOME } = process.env
  if (DND_SPLITTER_USER_DATA) return DND_SPLITTER_USER_DATA
  if (process.platform === 'win32') return join(APPDATA, 'dnd-splitter')
  if (process.platform === 'darwin') return join(homedir(), 'Library', 'Application Support', 'dnd-splitter')
  return join(XDG_CONFIG_HOME || join(homedir(), '.config'), 'dnd-splitter')
}

const stop = new AbortController()
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => stop.abort())

async function measure() {
  const args = process.argv.slice(2)
  // npm goes to the repo's folder first.
  const folder = process.env.INIT_CWD ?? process.cwd()
  const { ways, starts, hidden } = readArguments(args, { folder })
  if (hidden) {
    // There is no Wayland on the hidden screen: with it, the app would open on the desktop after all.
    const env = { INIT_CWD: folder, ...(process.platform === 'linux' && { WAYLAND_DISPLAY: undefined, XDG_SESSION_TYPE: 'x11' }) }
    return onHiddenScreen([process.execPath, fileURLToPath(import.meta.url), ...args.filter((arg) => arg !== '--hidden')], { env })
  }
  const results = await measureStarts({ ways, starts, userData: userDataFolder(), print: console.log, signal: stop.signal })
  return results.every(({ times }) => times.length) ? 0 : 1
}

try {
  process.exitCode = await measure()
} catch (error) {
  console.error(stop.signal.aborted ? 'Stopped.' : error.message)
  process.exitCode = 1
}

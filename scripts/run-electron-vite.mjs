// Runs electron-vite with the given arguments. On WSL it makes Electron use Wayland: WSLg's X11 path kills
// Electron's GPU process ("X connection error received"). Electron picks its display backend before any app
// code runs, so this has to be set in the environment of the process that launches it.
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'

function isWsl() {
  if (process.platform !== 'linux') return false
  if (process.env.WSL_DISTRO_NAME) return true
  try {
    return /microsoft/i.test(readFileSync('/proc/version', 'utf8'))
  } catch {
    return false
  }
}

const env = { ...process.env }
if (isWsl() && env.WAYLAND_DISPLAY && !env.XDG_SESSION_TYPE) env.XDG_SESSION_TYPE = 'wayland'

const child = spawn('electron-vite', process.argv.slice(2), { stdio: 'inherit', env, shell: process.platform === 'win32' })
child.on('exit', (code, signal) => (signal ? process.kill(process.pid, signal) : process.exit(code ?? 0)))

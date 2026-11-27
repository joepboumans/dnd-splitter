// Runs electron-vite with the given arguments, starting Electron on the right display backend: Wayland on WSL,
// XWayland on native Linux Wayland desktops (ADR 0007). Electron picks its display backend before any app code
// runs, so this has to be decided by the process that launches it. On WSL it also turns the GPU on.
import { spawn } from 'node:child_process'
import { currentElectronDisplaySetup, currentGpuSetup, withElectronArgs } from '../src/shared/electronDisplay.mjs'

const display = currentElectronDisplaySetup()
const gpu = currentGpuSetup()
const env = { ...process.env, ...display.env, ...gpu.env }
const args = withElectronArgs(process.argv.slice(2), [...display.args, ...gpu.args])

const child = spawn('electron-vite', args, { stdio: 'inherit', env, shell: process.platform === 'win32' })
child.on('exit', (code, signal) => (signal ? process.kill(process.pid, signal) : process.exit(code ?? 0)))

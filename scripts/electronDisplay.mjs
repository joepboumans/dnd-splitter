// Picks Electron's display backend on Linux (ADR 0007). Plain JavaScript so that the Node launchers
// (start.mjs and run-electron-vite.mjs) can use it as it is.
//
// Electron picks its display backend before any app code runs, so the choice has to be made by whoever starts
// Electron: the launchers for `npm start` and `npm run dev`, the e2e tests, and linux-launcher.sh for the AppImage.
// That script holds electronDisplaySetup's rule for the switches once more, in shell: change both. It adds nothing to the
// environment.
import { readFileSync } from 'node:fs'

const XWAYLAND_SWITCH = '--ozone-platform=x11'

/** @param {{ platform: string, env: Record<string, string | undefined>, procVersion?: string }} host */
export function isWsl({ platform, env, procVersion = '' }) {
  if (platform !== 'linux') return false
  return !!env.WSL_DISTRO_NAME || /microsoft/i.test(procVersion)
}

/**
 * - WSL stays on Wayland: WSLg's X11 path kills Electron's GPU process ("X connection error received").
 * - Native Linux on a Wayland desktop runs through XWayland, where the Table View window can go Fullscreen on the
 *   monitor the DM picked. Only when XWayland is there (`DISPLAY` is set); otherwise Electron is left alone.
 * - Everything else (Windows, macOS, X11 desktops) needs nothing.
 *
 * @param {{ platform: string, env: Record<string, string | undefined>, procVersion?: string }} host
 * @returns {{ env: Record<string, string>, args: string[] }} environment additions and Electron switches
 */
export function electronDisplaySetup(host) {
  const { platform, env } = host
  if (platform !== 'linux') return { env: {}, args: [] }
  if (isWsl(host)) {
    return env.WAYLAND_DISPLAY && !env.XDG_SESSION_TYPE ? { env: { XDG_SESSION_TYPE: 'wayland' }, args: [] } : { env: {}, args: [] }
  }
  const onWayland = !!env.WAYLAND_DISPLAY || env.XDG_SESSION_TYPE === 'wayland'
  return onWayland && env.DISPLAY ? { env: {}, args: [XWAYLAND_SWITCH] } : { env: {}, args: [] }
}

/**
 * On WSL, draws on the GPU through WSL's D3D12 driver. Electron otherwise judges WSL's GPU unusable and draws
 * everything in software, about 10x slower. Kept apart from {@link electronDisplaySetup}, whose switches the packaged app
 * gets too. A `GALLIUM_DRIVER` already set is left alone.
 *
 * @param {{ platform: string, env: Record<string, string | undefined>, procVersion?: string }} host
 * @returns {{ env: Record<string, string>, args: string[] }} environment additions and Electron switches
 */
export function gpuSetup(host) {
  if (!isWsl(host)) return { env: {}, args: [] }
  return { env: host.env.GALLIUM_DRIVER ? {} : { GALLIUM_DRIVER: 'd3d12' }, args: ['--ignore-gpu-blocklist'] }
}

/** {@link gpuSetup} for the running process. */
export function currentGpuSetup() {
  return gpuSetup({ platform: process.platform, env: process.env, procVersion: readProcVersion() })
}

/** {@link electronDisplaySetup} for the running process. */
export function currentElectronDisplaySetup() {
  return electronDisplaySetup({ platform: process.platform, env: process.env, procVersion: readProcVersion() })
}

function readProcVersion() {
  if (process.platform !== 'linux') return ''
  try {
    return readFileSync('/proc/version', 'utf8')
  } catch {
    return ''
  }
}

/**
 * Adds Electron switches to electron-vite's arguments. electron-vite hands everything after `--` to Electron.
 *
 * @param {string[]} cliArgs
 * @param {string[]} electronArgs
 */
export function withElectronArgs(cliArgs, electronArgs) {
  if (electronArgs.length === 0) return cliArgs
  const separator = cliArgs.indexOf('--')
  if (separator === -1) return [...cliArgs, '--', ...electronArgs]
  return [...cliArgs.slice(0, separator + 1), ...electronArgs, ...cliArgs.slice(separator + 1)]
}

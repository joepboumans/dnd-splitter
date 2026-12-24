// Runs Playwright on a screen nobody sees, so the tests never take the desktop's focus or cursor: on Linux an Xvfb
// screen with a window manager, on Windows a separate desktop (scripts/hidden-desktop.ps1).
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))

/** Runs a command from the repo's root and resolves to its exit code. */
function run(command, args, { env = {}, stdio = 'inherit' } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, env: { ...process.env, ...env }, stdio })
    child.on('error', reject)
    child.on('exit', (code) => resolve(code ?? 1))
  })
}

/** Builds the app; ends this process when that fails. */
export async function build() {
  const code = await run(process.execPath, ['node_modules/electron-vite/bin/electron-vite.js', 'build'])
  if (code !== 0) process.exit(code)
}

/** Runs the Playwright CLI without a hidden screen, for commands that open no windows. */
export function playwright(args, options) {
  if (process.platform === 'win32') return run(process.execPath, ['node_modules/@playwright/test/cli.js', ...args], options)
  return run('sh', ['scripts/playwright.sh', ...args], options)
}

/** Runs the Playwright CLI on a hidden screen of its own. */
export function playwrightHidden(args, { env = {}, stdio } = {}) {
  if (process.platform === 'win32') {
    // The command line goes through the environment: PowerShell would mangle quotes in an argument.
    const command = [process.execPath, 'node_modules/@playwright/test/cli.js', ...args].map(quoteForWindows).join(' ')
    const script = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/hidden-desktop.ps1', '-OwnerId', String(process.pid)]
    return run('powershell.exe', script, { env: { ...env, E2E_HIDDEN: '1', HIDDEN_DESKTOP_COMMAND: command }, stdio })
  }
  if (process.platform !== 'linux') throw new Error('Hidden e2e tests run on Linux and Windows only')
  const screen = ['-a', '-s', '-screen 0 1920x1080x24', 'sh', 'scripts/with-window-manager.sh']
  return run('xvfb-run', [...screen, 'sh', 'scripts/playwright.sh', ...args], { env: { ...env, E2E_HIDDEN: '1' }, stdio })
}

/** Quotes one argument the way Windows programs split their command line. */
function quoteForWindows(arg) {
  return `"${arg.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`
}

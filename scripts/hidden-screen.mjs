// Runs Playwright, or any command, on a screen nobody sees, so it never takes the desktop's focus or cursor: on Linux an
// Xvfb screen with a window manager, on Windows a separate desktop (scripts/hidden-desktop.ps1).
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { takePlace } from './e2e-places.mjs'

/**
 * How many hidden runs, and so test apps, there are at once on this computer, over all worktrees. They keep the normal
 * priority: below it, a busy computer starves them and tests time out (#455). More at once is hardly faster, also with
 * nobody at the computer: on 16 threads 6 took 296 and 322 s where 4 took 316 s, with the processor full.
 */
const places = Math.max(1, Math.floor(Number(process.env.E2E_APPS)) || 4)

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

/**
 * The arguments that leave tests out of a run in which no spec is named: always the picture tours, which draw for the DM
 * to look at and judge nothing (#469), and the measurement of a large Story Board, and on GitHub's runners the tests that can't pass there (docs/agents/e2e.md).
 */
export function leftOut(args) {
  if (args.some((arg) => arg.includes('.spec'))) return []
  return [`--grep-invert=@pictures|@measure${process.env.CI ? '|@local' : ''}`]
}

/** Says why nothing happens yet, while other runs hold every place. */
export const sayWaiting = () => console.log('Other e2e runs on this computer hold every place; waiting for one…')

/** Runs the Playwright CLI on a hidden screen of its own, once there is a place for it (scripts/e2e-places.mjs). */
export async function playwrightHidden(args, { onWait, ...options } = {}) {
  const giveBack = await takePlace(places, onWait)
  try {
    return await runHidden(args, options)
  } finally {
    await giveBack()
  }
}

function runHidden(args, { env = {}, stdio } = {}) {
  const command = process.platform === 'win32' ? [process.execPath, 'node_modules/@playwright/test/cli.js'] : ['sh', 'scripts/playwright.sh']
  return onHiddenScreen([...command, ...args], { env: { ...env, E2E_HIDDEN: '1' }, stdio })
}

/** Runs a command on a hidden screen of its own, from the repo's root, and resolves to its exit code. */
export function onHiddenScreen(command, { env = {}, stdio } = {}) {
  if (process.platform === 'win32') {
    // The command line goes through the environment: PowerShell would mangle quotes in an argument.
    const line = command.map(quoteForWindows).join(' ')
    const script = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/hidden-desktop.ps1', '-OwnerId', String(process.pid)]
    return run('powershell.exe', script, { env: { ...env, HIDDEN_DESKTOP_COMMAND: line }, stdio })
  }
  if (process.platform !== 'linux') throw new Error('There is a hidden screen on Linux and Windows only')
  // One pixel higher than the tests' largest window: Chromium makes a window exactly as big as the screen a pixel smaller.
  const screen = ['-a', '-s', '-screen 0 1920x1081x24', 'sh', 'scripts/with-window-manager.sh']
  return run('xvfb-run', [...screen, ...command], { env, stdio })
}

/** Quotes one argument the way Windows programs split their command line. */
function quoteForWindows(arg) {
  return `"${arg.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`
}

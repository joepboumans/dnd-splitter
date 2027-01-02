import { spawn, spawnSync } from 'node:child_process'
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** A checkout of the app, with stand-ins for its packages. */
let checkout: string

/** The app in the stand-in's build: prints the source it was built from and what it was given, and then ends with the code in EXIT_CODE or runs on. */
const APP = `
const { XDG_SESSION_TYPE, GALLIUM_DRIVER, EXIT_CODE = 0 } = process.env
console.log(JSON.stringify({ source, args: process.argv.slice(2), env: { XDG_SESSION_TYPE, GALLIUM_DRIVER }, pid: process.pid }))
if (EXIT_CODE === 'none') setInterval(() => {}, 1000)
else process.exitCode = Number(EXIT_CODE)
`

/**
 * Stands in for electron-vite: writes the three folders of a build anew, or for `dev` only the first two. A mistake in the
 * source stops the build before it writes.
 */
const ELECTRON_VITE = `
const fs = require('node:fs')
const command = process.argv[2]
fs.appendFileSync('commands.log', command + '\\n')
const source = fs.readFileSync('src/main/index.ts', 'utf8')
if (source.includes('mistake')) {
  console.error('error during build: a mistake')
  process.exit(1)
}
const write = (folder, text) => {
  fs.rmSync('out/' + folder, { recursive: true, force: true })
  fs.mkdirSync('out/' + folder, { recursive: true })
  fs.writeFileSync('out/' + folder + '/index.js', text)
}
write('main', 'const source = ' + JSON.stringify(source) + ${JSON.stringify(APP)})
write('preload', '')
if (command === 'build') write('renderer', '')
`

/** Electron's package gives the path of its program. Here that is Node, which also runs the `main` of the folder it is given. */
const ELECTRON = 'module.exports = process.execPath'

function write(path: string, text: string) {
  mkdirSync(dirname(join(checkout, path)), { recursive: true })
  writeFileSync(join(checkout, path), text)
}

beforeEach(() => {
  checkout = mkdtempSync(join(tmpdir(), 'dnd splitter checkout '))
  write('package.json', '{ "main": "./out/main/index.js" }')
  write('package-lock.json', '{}')
  write('electron.vite.config.ts', 'export default {}')
  write('tsconfig.json', '{}')
  write('src/main/index.ts', 'version 1')
  write('src/renderer/dm.html', '<html>')
  write('resources/sample-map.png', 'a Map')
  write('build/icon.png', 'a d20')
  write('node_modules/.package-lock.json', '{ "pixi.js": 1 }')
  write('node_modules/electron-vite/bin/electron-vite.js', ELECTRON_VITE)
  write('node_modules/electron/index.js', ELECTRON)
})
afterEach(() => rmSync(checkout, { recursive: true, force: true }))

/** What `npm start` runs, and how often that built. `app` is what the app printed, and undefined when it did not start. */
function start(args: string[] = [], env: Record<string, string> = {}) {
  const before = commands().length
  const run = spawnSync(process.execPath, [resolve('scripts/start.mjs'), ...args], { cwd: checkout, encoding: 'utf8', env: { ...process.env, ...env } })
  const [app, ...said] = run.stdout.split('\n').filter(Boolean).reverse()
  const started = app?.startsWith('{')
  return {
    builds: commands().length - before,
    app: started ? (JSON.parse(app) as { source: string; args: string[]; env: Record<string, string> }) : undefined,
    said: (started ? said.reverse() : run.stdout.split('\n')).join('\n'),
    error: run.stderr,
    status: run.status,
  }
}

function commands(): string[] {
  appendFileSync(join(checkout, 'commands.log'), '')
  return readFileSync(join(checkout, 'commands.log'), 'utf8').split('\n').filter(Boolean)
}

describe('npm start', { timeout: 30_000 }, () => {
  it('builds the app and starts it when there is no build yet', () => {
    const first = start()
    expect(first).toMatchObject({ builds: 1, app: { source: 'version 1' }, error: '', status: 0 })
    expect(first.said).toBe('Building the app first: there is no finished build yet.')
  })

  it('starts the app without building when nothing changed since', () => {
    start()
    expect(start()).toMatchObject({ builds: 0, app: { source: 'version 1' }, said: '', error: '', status: 0 })
  })

  it.each([
    ["the app's source", 'src/main/index.ts', 'version 2'],
    ["the app's source", 'src/renderer/added.ts', 'a new file'],
    ["the app's source", 'resources/sample-map.png', 'another Map'],
    ['the app icon', 'build/icon.png', 'a d12'],
    ["the build's settings", 'electron.vite.config.ts', 'export default { main: {} }'],
    ["the build's settings", 'tsconfig.json', '{ "compilerOptions": {} }'],
    ['the package list', 'package.json', '{ "main": "./out/main/index.js", "dependencies": {} }'],
    ['the package list', 'package-lock.json', '{ "packages": {} }'],
    ['the installed packages', 'node_modules/.package-lock.json', '{ "pixi.js": 2 }'],
  ])('builds when %s changed: %s', (what, file, text) => {
    start()
    write(file, text)
    const second = start()
    expect(second).toMatchObject({ builds: 1, said: `Building the app first: ${what} changed since the last build.`, status: 0 })
    expect(second.app?.source).toBe(readFileSync(join(checkout, 'src/main/index.ts'), 'utf8'))
    expect(start().builds).toBe(0)
  })

  it('names everything that changed, as after a pull', () => {
    start()
    write('src/main/index.ts', 'version 2')
    write('package-lock.json', '{ "packages": {} }')
    write('node_modules/.package-lock.json', '{ "pixi.js": 2 }')
    expect(start().said).toBe("Building the app first: the app's source, the package list and the installed packages changed since the last build.")
  })

  it('does not build when only the times of files changed, as a checkout does', () => {
    start()
    const later = new Date(Date.now() + 60_000)
    for (const file of ['src/main/index.ts', 'build/icon.png', 'electron.vite.config.ts', 'package-lock.json', 'node_modules/.package-lock.json'])
      utimesSync(join(checkout, file), later, later)
    expect(start().builds).toBe(0)
  })

  it('builds when a file of the source is gone', () => {
    start()
    rmSync(join(checkout, 'src/renderer/dm.html'))
    expect(start().builds).toBe(1)
  })

  // In a worktree node_modules is a link to the folder of the main checkout.
  it('sees installed packages change through a link to their folder', () => {
    const packages = mkdtempSync(join(tmpdir(), 'dnd splitter packages '))
    try {
      cpSync(join(checkout, 'node_modules'), packages, { recursive: true })
      rmSync(join(checkout, 'node_modules'), { recursive: true })
      symlinkSync(packages, join(checkout, 'node_modules'), 'junction')
      expect(start()).toMatchObject({ builds: 1, app: { source: 'version 1' }, error: '' })
      expect(start().builds).toBe(0)
      writeFileSync(join(packages, '.package-lock.json'), '{ "pixi.js": 2 }')
      expect(start()).toMatchObject({ builds: 1, said: 'Building the app first: the installed packages changed since the last build.' })
    } finally {
      rmSync(packages, { recursive: true, force: true })
    }
  })

  it.each([
    ['a packaging run or the e2e tests', 'build'],
    ['npm run dev', 'dev'],
  ])('builds when %s used the build folder since', (_who, command) => {
    start()
    spawnSync(process.execPath, ['node_modules/electron-vite/bin/electron-vite.js', command], { cwd: checkout })
    expect(start()).toMatchObject({ builds: 1, said: 'Building the app first: something else used the build folder since the last build.' })
    expect(start().builds).toBe(0)
  })

  it('builds when the build folder is gone', () => {
    start()
    rmSync(join(checkout, 'out'), { recursive: true })
    expect(start()).toMatchObject({ builds: 1, app: { source: 'version 1' }, said: 'Building the app first: there is no finished build yet.' })
  })

  it('stops with the error of a failed build, and builds again the next time', () => {
    start()
    write('src/main/index.ts', 'a mistake')
    const failed = start()
    expect(failed).toMatchObject({ builds: 1, app: undefined, status: 1 })
    expect(failed.error).toContain('error during build: a mistake')
    expect(failed.error).toContain('The build failed, so the app was not started.')
    expect(start()).toMatchObject({ builds: 1, app: undefined, status: 1 })
  })

  // A build that fails in the source of the main process has written nothing, so the build folder doesn't show it.
  it('builds again after a failed build also when the source is as it was before', () => {
    start()
    write('src/main/index.ts', 'a mistake')
    start()
    write('src/main/index.ts', 'version 1')
    expect(start()).toMatchObject({ builds: 1, app: { source: 'version 1' }, status: 0 })
  })

  it('builds every time when it has nothing to tell the installed packages by', () => {
    rmSync(join(checkout, 'node_modules/.package-lock.json'))
    start()
    expect(start()).toMatchObject({
      builds: 1,
      app: { source: 'version 1' },
      said: `Building the app first: ${join('node_modules', '.package-lock.json')} can't be read.`,
    })
  })

  /** Keeps what this computer sets for its own display out of a test. */
  const NO_DISPLAY = { WSL_DISTRO_NAME: '', WAYLAND_DISPLAY: '', XDG_SESSION_TYPE: '', DISPLAY: '', GALLIUM_DRIVER: '' }
  const WAYLAND = { ...NO_DISPLAY, WAYLAND_DISPLAY: 'wayland-0', DISPLAY: ':0' }
  const onLinux = process.platform === 'linux'
  const onWsl = onLinux && /microsoft/i.test(readFileSync('/proc/version', 'utf8'))

  it('hands the arguments of the DM to Electron, with and without a build', () => {
    const args = ['--force-device-scale-factor=1.5', 'The lost  mine.dndsplit', '', '$HOME "quoted"', '--', '-x']
    const build = start(args, NO_DISPLAY)
    expect(build.app?.args.slice(-args.length)).toEqual(args)
    const noBuild = start(args, NO_DISPLAY)
    expect(noBuild.builds).toBe(0)
    expect(noBuild.app?.args.slice(-args.length)).toEqual(args)
  })

  // The way to reach Electron through electron-vite, which started it before.
  it('also takes the arguments behind a `--`', () => {
    const { app } = start(['--', '--force-device-scale-factor=1.5'], NO_DISPLAY)
    expect(app?.args.at(-1)).toBe('--force-device-scale-factor=1.5')
    expect(app?.args).not.toContain('--')
  })

  it.runIf(onLinux)('draws through Wayland and on the GPU on WSL, with the switches of the DM after its own', () => {
    const { app } = start(['--in-process-gpu'], { ...WAYLAND, WSL_DISTRO_NAME: 'Ubuntu' })
    expect(app?.args).toEqual(['--ignore-gpu-blocklist', '--in-process-gpu'])
    expect(app?.env).toMatchObject({ XDG_SESSION_TYPE: 'wayland', GALLIUM_DRIVER: 'd3d12' })
  })

  it.runIf(onLinux && !onWsl)('starts Electron through XWayland on a native Wayland desktop, unless the DM chooses otherwise', () => {
    expect(start([], WAYLAND).app?.args).toEqual(['--ozone-platform=x11'])
    // Of two switches with one name Electron takes the last.
    expect(start(['--ozone-platform=wayland'], WAYLAND).app?.args).toEqual(['--ozone-platform=x11', '--ozone-platform=wayland'])
  })

  it.runIf(!onWsl)('adds nothing on other desktops', () => {
    const { app } = start([], onLinux ? { ...NO_DISPLAY, XDG_SESSION_TYPE: 'x11', DISPLAY: ':0' } : WAYLAND)
    expect(app?.args).toEqual([])
    expect(app?.env.GALLIUM_DRIVER).toBe('')
  })

  it('ends with the exit code of the app', () => {
    expect(start([], { EXIT_CODE: '3' })).toMatchObject({ app: { source: 'version 1' }, status: 3 })
  })

  // Ctrl+C reaches every program in a Linux terminal. On Windows it ends the script, and Windows then ends Electron.
  it('ends with the app on Ctrl+C', async () => {
    start()
    const run = spawn(process.execPath, [resolve('scripts/start.mjs')], { cwd: checkout, env: { ...process.env, EXIT_CODE: 'none' }, detached: onLinux, stdio: ['ignore', 'pipe', 'inherit'] })
    const ended = new Promise((done) => run.on('exit', done))
    const { pid } = JSON.parse(await new Promise<string>((done) => run.stdout.on('data', (data) => done(String(data))))) as { pid: number }
    expect(isRunning(pid)).toBe(true)
    if (onLinux) process.kill(-run.pid!, 'SIGINT')
    else run.kill()
    await ended
    await vi.waitFor(() => expect(isRunning(pid)).toBe(false), { timeout: 3000 })
  })
})

function isRunning(pid: number): boolean {
  try {
    return process.kill(pid, 0)
  } catch {
    return false
  }
}

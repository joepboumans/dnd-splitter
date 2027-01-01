import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { afterPack } from './after-pack.mjs'
import { electronDisplaySetup } from './electronDisplay.mjs'

/** Where electron-builder has just put the app, with a stand-in for the Electron binary. */
let packed: string

beforeEach(() => {
  packed = mkdtempSync(join(tmpdir(), 'dnd splitter packed '))
})
afterEach(() => rmSync(packed, { recursive: true, force: true }))

const onLinux = process.platform === 'linux'

function pack(electronPlatformName: string, executable: string, electron: string, launcher?: string) {
  writeFileSync(join(packed, executable), electron, { mode: 0o755 })
  afterPack({ electronPlatformName, appOutDir: packed, packager: { executableName: 'dnd-splitter' } }, launcher)
}

describe('packaging', () => {
  it('puts the launcher in front of Electron on Linux', () => {
    pack('linux', 'dnd-splitter', 'Electron')
    expect(readdirSync(packed).sort()).toEqual(['dnd-splitter', 'dnd-splitter.bin'])
    expect(readFileSync(join(packed, 'dnd-splitter.bin'), 'utf8')).toBe('Electron')
    expect(readFileSync(join(packed, 'dnd-splitter'), 'utf8')).toMatch(/^#!\/bin\/sh\n/)
  })

  // With CRLF Linux looks for an interpreter called "sh\r", and the AppImage does not start.
  it('writes the launcher with LF line endings, also from a checkout with CRLF', () => {
    pack('linux', 'dnd-splitter', 'Electron', '#!/bin/sh\r\nexec true\r\n')
    expect(readFileSync(join(packed, 'dnd-splitter'), 'utf8')).toBe('#!/bin/sh\nexec true\n')
  })

  it.runIf(onLinux)('makes the launcher executable for everyone, as Electron is', () => {
    pack('linux', 'dnd-splitter', 'Electron')
    expect(statSync(join(packed, 'dnd-splitter')).mode & 0o777).toBe(0o755)
  })

  it('leaves the Windows build alone', () => {
    pack('win32', 'DnD Splitter.exe', 'Electron')
    expect(readdirSync(packed)).toEqual(['DnD Splitter.exe'])
  })
})

const UBUNTU = 'Linux version 6.8.0-45-generic (buildd@lcy02-amd64-115)'
const WSL = 'Linux version 6.6.87.2-microsoft-standard-WSL2 (root@439a258ad544)'

describe.runIf(onLinux)('the launcher', () => {
  /** Stands in for Electron: prints its process id and its arguments, each with a NUL behind it. */
  const ELECTRON = `#!/bin/sh
for each in "$$" "$@"; do printf '%s\\0' "$each"; done
`
  beforeEach(() => pack('linux', 'dnd-splitter', ELECTRON))

  /** The arguments Electron gets when the DM starts the app with `args` on this computer. */
  function start(env: Record<string, string | undefined>, args: string[] = [], procVersion = UBUNTU, executable = join(packed, 'dnd-splitter')): string[] {
    const version = join(packed, 'version')
    if (procVersion) writeFileSync(version, `${procVersion}\n`)
    else rmSync(version, { force: true })
    const launcher = spawnSync(executable, args, { encoding: 'utf8', env: { PATH: process.env.PATH, ...env, DND_SPLITTER_PROC_VERSION: version } })
    expect(launcher).toMatchObject({ status: 0, stderr: '' })
    const [electronPid, ...electronArgs] = launcher.stdout.split('\0').slice(0, -1)
    expect(electronPid, 'Electron takes over the process of the launcher').toBe(String(launcher.pid))
    return electronArgs
  }

  const WAYLAND = { XDG_SESSION_TYPE: 'wayland', WAYLAND_DISPLAY: 'wayland-0', DISPLAY: ':0' }
  const X11 = { XDG_SESSION_TYPE: 'x11', DISPLAY: ':0' }

  it('hands every argument to Electron unchanged', () => {
    const args = ['--no-sandbox', '/home/dm/The lost  mine.dndsplit', '', '*', '$HOME "quoted"', '--', '-x']
    expect(start(X11, args)).toEqual(args)
  })

  it('finds Electron when the DM starts the app through a symlink in another folder', () => {
    mkdirSync(join(packed, 'bin'))
    const link = join(packed, 'bin', 'dnd')
    symlinkSync('../dnd-splitter', link)
    expect(start(X11, ['my map.dndsplit'], UBUNTU, link)).toEqual(['my map.dndsplit'])
  })

  it('starts Electron through XWayland on a native Wayland desktop', () => {
    expect(start(WAYLAND)).toEqual(['--ozone-platform=x11'])
  })

  it("keeps the DM's own choice of display backend", () => {
    for (const choice of ['wayland', 'x11', 'headless']) {
      const args = ['--no-sandbox', `--ozone-platform=${choice}`, 'my map.dndsplit']
      expect(start(WAYLAND, args)).toEqual(args)
    }
  })

  it('adds nothing on WSL, known by its name or by its kernel', () => {
    expect(start({ ...WAYLAND, WSL_DISTRO_NAME: 'Ubuntu' })).toEqual([])
    expect(start(WAYLAND, [], WSL)).toEqual([])
  })

  it('adds nothing on a Wayland desktop without XWayland', () => {
    expect(start({ XDG_SESSION_TYPE: 'wayland', WAYLAND_DISPLAY: 'wayland-0' })).toEqual([])
  })

  // The launcher holds a second copy of its rule for the switches, in shell.
  it('gives Electron the same switches as electronDisplaySetup, whatever the computer', { timeout: 60_000 }, () => {
    for (const WAYLAND_DISPLAY of [undefined, '', 'wayland-0'])
      for (const XDG_SESSION_TYPE of [undefined, 'wayland', 'x11'])
        for (const DISPLAY of [undefined, '', ':0'])
          for (const WSL_DISTRO_NAME of [undefined, '', 'Ubuntu'])
            for (const procVersion of ['', UBUNTU, WSL, 'Linux version 4.4.0-19041-Microsoft']) {
              const env = { WAYLAND_DISPLAY, XDG_SESSION_TYPE, DISPLAY, WSL_DISTRO_NAME }
              const { args } = electronDisplaySetup({ platform: 'linux', env, procVersion })
              expect(start(env, [], procVersion), JSON.stringify({ ...env, procVersion })).toEqual(args)
            }
  })

  // Electron reads no switches behind `--`: one there chooses nothing, and the launcher's own has to come before it.
  it('starts Electron through XWayland also when the arguments hold `--`', () => {
    expect(start(WAYLAND, ['--no-sandbox', '--', 'my map.dndsplit'])).toEqual(['--ozone-platform=x11', '--no-sandbox', '--', 'my map.dndsplit'])
    expect(start(WAYLAND, ['--', '--ozone-platform=wayland'])).toEqual(['--ozone-platform=x11', '--', '--ozone-platform=wayland'])
  })
})

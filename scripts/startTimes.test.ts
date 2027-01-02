import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { solidPng } from '../e2e/pngFixture'
import { Session } from '../src/core'
import { measureStarts, readArguments, type Way } from './startTimes.mjs'

/** What the stand-in for the app saw at a start. */
interface Start {
  pid: number
  userData: string
  settings: Record<string, unknown>
  library: string[]
  notes: string[]
  notesFolder: string
}

/** The folders of a DM of the test's own, whose last Project has a Map of 300×200, Sent or not, and the measuring of it. */
function aDm({ onTestFinished }: { onTestFinished: (cleanup: () => void) => void }, { map = true, sent = false } = {}) {
  const dm = mkdtempSync(join(tmpdir(), 'dnd splitter dm '))
  onTestFinished(() => rmSync(dm, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }))
  const [notes, userData, project] = [join(dm, 'Notes'), join(dm, 'user data'), join(dm, 'Projects', 'The lost mine.dndsplit')]
  for (const folder of ['Projects', 'Notes/.obsidian', 'user data/library/images']) mkdirSync(join(dm, folder), { recursive: true })
  writeFileSync(join(notes, 'Cave.md'), '# Cave')
  writeFileSync(join(userData, 'library', 'library.json'), '{}')
  writeFileSync(join(userData, 'library', 'images', 'goblin.webp'), 'goblin')
  const session = new Session()
  if (map) session.dispatch({ type: 'importImageMap', bytes: new Uint8Array(solidPng(300, 200, [60, 90, 60])), name: 'Mine' })
  if (sent) session.dispatch({ type: 'send' })
  session.dispatch({ type: 'setNotesFolder', path: notes })
  writeFileSync(project, session.save())
  writeFileSync(join(userData, 'settings.json'), JSON.stringify({ lastProjectPath: project, libraryFolder: join(userData, 'library'), lastNotesFolder: notes, tourSeen: true }))

  const printed: string[] = []
  return {
    dm,
    notes,
    userData,
    project,
    text: () => printed.join('\n'),
    /** With the clock at 0 at every start, so that a stand-in's times are what its plan says. */
    measure: (ways: Way[], starts: number, more = {}) => measureStarts({ ways, starts, userData, print: (line) => printed.push(line), now: () => 0, ...more }),
    /** A way of starting whose starts go by `plan` (see stand-in-app.mjs), which counts only its own. */
    standIn(name: string, plan: (number | `${number}+${number}` | 'crash' | 'hang' | 'through-npm')[], way: Partial<Way> = {}): Way {
      mkdirSync(join(dm, name))
      return { name, command: process.execPath, args: [fileURLToPath(new URL('stand-in-app.mjs', import.meta.url)), join(dm, name), ...plan.map(String)], ...way }
    },
    startsOf: (name: string) => (existsSync(join(dm, name, 'starts')) ? readFileSync(join(dm, name, 'starts'), 'utf8').trim().split('\n') : []).map((line) => JSON.parse(line) as Start),
    /** Every file of the DM's own with its bytes. */
    ownFiles: () =>
      ['Projects', 'Notes', 'user data'].flatMap((folder) =>
        readdirSync(join(dm, folder), { recursive: true, encoding: 'utf8' }).sort().map((name) => {
          const path = join(dm, folder, name)
          return [path, existsSync(join(path, '.')) ? null : readFileSync(path).toString('base64')]
        }),
      ),
  }
}

const running = (pid: number) => {
  try {
    return process.kill(pid, 0)
  } catch {
    return false
  }
}

// Each test starts processes of its own and mostly waits for them.
describe.concurrent('measuring how long the app takes to start', { timeout: 30_000 }, () => {
  it('prints the Project, how large its Map is, and the median and the spread of each way of starting', async (test) => {
    const { measure, standIn, text } = aDm(test)
    const results = await measure([standIn('npm start', [9000, 1900, 1300, 1500]), standIn('The AppImage', [8000, 2100, 2200, 2000])], 3)
    expect(results.map((r) => r.times)).toEqual([[1900, 1300, 1500], [2100, 2200, 2000]])
    expect(text()).toMatch(/The lost mine/)
    expect(text()).toMatch(/300×200 pixels/)
    expect(text()).toMatch(/npm start +1\.50 s +1\.30 to 1\.90 s/)
    expect(text()).toMatch(/The AppImage +2\.10 s +2\.00 to 2\.20 s/)
  })

  it('also prints how long Show took until the Table View window was visible (#514)', async (test) => {
    const { measure, standIn, text } = aDm(test, { sent: true })
    const [start, image] = await measure([standIn('npm start', ['9000+900', '1900+700', '1300+500', '1500+600']), standIn('The AppImage', ['8000+900', '2100+400', '2200+460', 2000])], 3, { showLimitMs: 1000 })
    expect([start.times, start.shows]).toEqual([[1900, 1300, 1500], [700, 500, 600]])
    // One that never appeared counts as a start, and not as a Show.
    expect([image.times, image.shows]).toEqual([[2100, 2200, 2000], [400, 460]])
    expect(text()).toMatch(/npm start: start 2 of 3 took 1\.30 s, and Show 0\.50 s/)
    const [starts, shows] = text().split('From Show until the Table View window is visible')
    expect(starts).toMatch(/npm start +1\.50 s +1\.30 to 1\.90 s +3 of 3/)
    expect(shows).toMatch(/npm start +0\.60 s +0\.50 to 0\.70 s +3 of 3/)
    expect(shows).toMatch(/The AppImage +0\.43 s +0\.40 to 0\.46 s +2 of 3/)
  })

  it('says that Show is not timed when nothing of the Project was Sent, as there is no Map to wait for (#514)', async (test) => {
    const { measure, standIn, text } = aDm(test)
    await measure([standIn('npm start', [9000, 1000])], 1)
    expect(text()).toMatch(/Nothing of it was Sent yet, so Show is not timed/)
    expect(text()).not.toMatch(/From Show/)
  })

  it("leaves the DM's own Project, Library, settings and Notes folder byte for byte as they were", async (test) => {
    const { dm, measure, ownFiles, standIn, startsOf } = aDm(test)
    const before = ownFiles()
    await measure([standIn('npm start', [9000, 1000])], 1)
    const [start] = startsOf('npm start')
    expect(ownFiles()).toEqual(before)
    // The app had copies of them all, and can't update itself meanwhile.
    expect(start).toMatchObject({ library: ['images', 'library.json'], notes: ['Cave.md'], settings: { tourSeen: true, checkForUpdates: false, lastNotesFolder: null } })
    for (const path of [start.userData, start.settings.lastProjectPath, start.notesFolder]) expect(path).not.toContain(dm)
    expect(existsSync(start.userData)).toBe(false)
  })

  it('copies a Notes folder with a link that leads back to it', async (test) => {
    const { measure, notes, standIn, startsOf } = aDm(test)
    symlinkSync(notes, join(notes, 'Again'), 'junction')
    await measure([standIn('npm start', [9000, 1000])], 1)
    expect(startsOf('npm start')[0].notes).toEqual(['Cave.md'])
  })

  it('reports a start that crashed with what the app said, and does not count it', async (test) => {
    const { measure, standIn, text } = aDm(test)
    const [result] = await measure([standIn('npm start', [9000, 1000, 'crash', 1200])], 3)
    expect(result).toEqual({ name: 'npm start', times: [1000, 1200], shows: [], failed: 1 })
    expect(text()).toMatch(/npm start.*stopped before its Map was drawn \(exit code 3\)\n +Something broke/)
    expect(text()).toMatch(/npm start +1\.10 s +1\.00 to 1\.20 s +2 of 3/)
  })

  it('reports a start that takes too long, and does not count it', async (test) => {
    const { measure, standIn, text } = aDm(test)
    const [result] = await measure([standIn('npm start', [9000, 'hang', 1200])], 2, { limitMs: 3000 })
    expect(result).toEqual({ name: 'npm start', times: [1200], shows: [], failed: 1 })
    expect(text()).toMatch(/npm start.*did not draw its Map within 3 s/)
  })

  it('leaves no app running, whatever became of its start', async (test) => {
    const { measure, standIn, startsOf } = aDm(test)
    await measure([standIn('npm start', ['through-npm', 9000, 1000, 'hang', 'crash'])], 3, { limitMs: 3000 })
    const pids = startsOf('npm start').map((start) => start.pid)
    expect(pids).toHaveLength(4)
    expect(pids.filter(running)).toEqual([])
  })

  it('closes the app and removes the copies when it is stopped halfway', async (test) => {
    const { measure, standIn, startsOf } = aDm(test)
    const stop = new AbortController()
    const measuring = measure([standIn('npm start', ['hang'])], 1, { signal: stop.signal })
    await expect.poll(() => startsOf('npm start').length, { timeout: 10_000 }).toBe(1)
    stop.abort()
    await expect(measuring).rejects.toThrow()
    const [start] = startsOf('npm start')
    expect([running(start.pid), existsSync(start.userData)]).toEqual([false, false])
  })

  it('prints no median for a way of which no start worked', async (test) => {
    const { measure, standIn, text } = aDm(test)
    expect(await measure([standIn('npm start', ['crash', 'crash'])], 1)).toEqual([{ name: 'npm start', times: [], shows: [], failed: 1 }])
    expect(text()).toMatch(/npm start +none +0 of 1/)
  })

  // `npm run dev` leaves its own files in the build folder, so the next `npm start` builds.
  it('has npm start build before the start it times, each time another way replaced its build', async (test) => {
    const { measure, standIn, startsOf } = aDm(test)
    const [start, dev] = await measure([standIn('npm start', [9000, 1000, 8000, 1100], { usesBuild: true }), standIn('npm run dev', [7000, 3000, 3100], { replacesBuild: true })], 2)
    expect([start.times, dev.times]).toEqual([[1000, 1100], [3000, 3100]])
    expect(startsOf('npm start')).toHaveLength(4)
  })

  it('starts nothing without a last Project that has a Map, and says why', async (test) => {
    const { measure, project, standIn, startsOf, userData } = aDm(test, { map: false })
    const way = standIn('npm start', [])
    await expect(measure([way], 1)).rejects.toThrow(/The lost mine.* has no Map/)
    rmSync(project)
    await expect(measure([way], 1)).rejects.toThrow(/no last Project/)
    rmSync(join(userData, 'settings.json'))
    await expect(measure([way], 1)).rejects.toThrow(/no last Project/)
    expect(startsOf('npm start')).toEqual([])
  })
})

describe('what the measuring command is asked', () => {
  const names = (args: string[], platform = 'linux') => readArguments(args, { platform }).ways.map((way) => way.name)

  it('measures npm start and npm run dev, five starts each, when it is asked nothing else', () => {
    expect(names([])).toEqual(['npm start', 'npm run dev'])
    expect(readArguments([])).toMatchObject({ starts: 5, hidden: false })
  })

  it('measures only the ways it is given, as often as it is told', () => {
    expect(names(['dev'])).toEqual(['npm run dev'])
    expect(readArguments(['start', '--starts', '12', '--hidden'])).toMatchObject({ starts: 12, hidden: true, ways: [{ name: 'npm start' }] })
  })

  it('refuses what it does not know', () => {
    expect(() => readArguments(['preview'])).toThrow(/preview/)
    for (const starts of ['0', 'x', '1.5']) expect(() => readArguments(['--starts', starts])).toThrow(/--starts/)
  })

  it('takes an AppImage from the folder the DM is in, on Linux only', ({ onTestFinished }) => {
    const folder = mkdtempSync(join(tmpdir(), 'dnd splitter appimage '))
    onTestFinished(() => rmSync(folder, { recursive: true, force: true }))
    const file = join(folder, 'DnD-Splitter-1.6.0.AppImage')
    writeFileSync(file, '', { mode: 0o644 })
    const read = (platform: string) => readArguments(['DnD-Splitter-1.6.0.AppImage'], { platform, folder })
    if (process.platform === 'linux') expect(() => read('linux')).toThrow(/chmod \+x/)
    chmodSync(file, 0o755)
    expect(read('linux').ways).toEqual([{ name: 'DnD-Splitter-1.6.0.AppImage', command: file, args: [] }])
    expect(() => read('win32')).toThrow(/only on Linux/)
    expect(() => readArguments(['gone.AppImage'], { platform: 'linux', folder })).toThrow(/gone\.AppImage/)
  })
})

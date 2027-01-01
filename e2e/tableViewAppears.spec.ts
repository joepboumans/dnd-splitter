// The Table View window appears with its Map on it (#514), and players keep the Map while the DM switches the window (#515). What
// they see is read from pictures of the window, one after the other from the moment it is visible.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import type { BrowserWindow } from 'electron'
import { IPC } from '../src/shared/api'
import { openTableViewSettings, sendBox } from './dmPanels'
import { showTableViewWindow, tableViewBrowserWindow, unsent, windowFor, withApp } from './electronApp'
import { failMapImages, holdMapImages } from './heldImages'
import { dispatch, hex, is, onScreen } from './pixels'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

type Rgb = [number, number, number]

/** A Map of 700 x 700 with 70 px Squares and two Areas, the Hall revealed and the Crypt hidden. */
const MAP: Rgb = [60, 160, 60]
const [HALL, CRYPT] = [{ x: 175, y: 350 }, { x: 525, y: 350 }]
async function dungeon(dm: Page) {
  await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Dungeon' }), [...solidPng(700, 700, MAP)])
  await dispatch(dm, { type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
  await dispatch(dm, { type: 'setGridOverlay', screen: 'player', visible: false })
  await dispatch(dm, { type: 'setBackdropColour', colour: BACKDROP })
  const hall = await dispatch(dm, { type: 'addArea', name: 'Hall', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 350, y: 700 } }] })
  const crypt = await dispatch(dm, { type: 'addArea', name: 'Crypt', shapes: [{ kind: 'rectangle', from: { x: 350, y: 0 }, to: { x: 700, y: 700 } }] })
  await dispatch(dm, { type: 'setRevealed', areaIds: [hall], revealed: true })
  return { hall, crypt }
}
const BACKDROP = '#a03070'
/** The colour of another Map. */
const TOWER: Rgb = [200, 190, 40]

/** The DM Sends once and hides the Table View window again. */
async function sendAndHide(app: ElectronApplication, dm: Page) {
  await showTableViewWindow(dm)
  await windowFor(app, 'player.html')
  await dispatch(dm, { type: 'send' })
  await dm.evaluate(() => window.dndSplitter.hideTableViewWindow())
  await expect.poll(async () => (await tableViewBrowserWindow(app)).evaluate((w) => !!w)).toBe(false)
}

/** What a window was from the moment it was visible: a few pictures right after each other, as PNGs, and how long after its Show it was (ms). */
interface Seen {
  pictures: string[]
  /** Those taken first, of the window of before a switch: until that one goes the new one doesn't count yet (#515). */
  had: string[]
  /** Whether the system had to keep that one over the new one as this was shown, black until it has drawn; null without one. */
  hadOnTop: boolean | null
  tookMs: number
}

/**
 * From now on takes those pictures of every window that becomes visible. Returns a wait for the next window's, how many became
 * visible so far, and how often a Table View window went while players saw no other. At most `howMany` of the window itself, in about half a
 * second: without a Map in the first ones, it comes in the next.
 */
async function watchWindows(app: ElectronApplication, howMany = 12) {
  await app.evaluate(({ app, BrowserWindow }, { howMany, whole }) => {
    // A test waits for a window before there is one, and main keeps what it waits for: polling between the pictures, which are large,
    // now and then lost its answer.
    const tell: ((seen: Seen) => void)[] = []
    const seen = Array.from({ length: 12 }, () => new Promise<Seen>((resolve) => tell.push(resolve)))
    const windows = { seen, count: 0, gaps: 0 }
    Object.assign(globalThis, { windows })
    const tableViews = () => BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed() && w.webContents?.isDestroyed() === false && w.webContents.getURL().includes('player.html'))
    /** Another one players see. */
    const other = (win: BrowserWindow) => tableViews().find((w) => w !== win && w.isVisible())
    // Of its page: main takes the listeners off the window itself when it closes one.
    const watchGoing = (win: BrowserWindow) => win.webContents.once('destroyed', () => void (other(win) || windows.gaps++))
    /** A picture of a window, or null when it goes meanwhile. */
    const picture = async ({ webContents }: BrowserWindow) => {
      const gone = new Promise<null>((resolve) => webContents.once('destroyed', () => resolve(null)))
      const taken = await Promise.race([webContents.capturePage().catch(() => null), gone])
      return taken?.isEmpty() ? null : taken
    }
    tableViews().forEach(watchGoing)
    app.on('browser-window-created', (_event, win) => {
      const made = Date.now()
      watchGoing(win)
      win.once('show', async () => {
        const tookMs = Date.now() - made
        const hadOnTop = other(win)?.isAlwaysOnTop() ?? null
        const at = windows.count++
        const [pictures, had]: Electron.NativeImage[][] = [[], []]
        // A slow computer takes three, however long that is.
        for (const end = Date.now() + 500; pictures.length < howMany && (pictures.length < 3 || Date.now() < end) && !win.isDestroyed(); ) {
          const before = other(win)
          const taken = await picture(before ?? win)
          if (taken) (before ? had : pictures).push(taken)
          await new Promise((done) => setTimeout(done, 20))
        }
        // It went before there was one.
        if (!pictures.length) return
        // They are only for their colours, but for the first when the DM wants to see it: a Fullscreen one at its own size takes a third of a
        // second, and with many of those main loses its answers to the test.
        const png = (picture: Electron.NativeImage) => picture.toPNG().toString('base64')
        const small = (pictures: Electron.NativeImage[]) => pictures.map((picture) => png(picture.resize({ width: 640 })))
        tell[at]({ pictures: whole ? [png(pictures[0]), ...small(pictures.slice(1))] : small(pictures), had: small(had), hadOnTop, tookMs })
      })
    })
  }, { howMany, whole: !!shots })
  type Watched = { windows: { seen: Promise<Seen>[]; count: number; gaps: number } }
  let taken = 0
  return {
    count: () => app.evaluate(() => (globalThis as unknown as Watched).windows.count),
    gaps: () => app.evaluate(() => (globalThis as unknown as Watched).windows.gaps),
    next: async () => {
      const at = taken++
      const seen = await app.evaluate((_electron, at) => (globalThis as unknown as Watched).windows.seen[at], at)
      // Main needs them no more.
      await app.evaluate((_electron, at) => void delete (globalThis as unknown as Watched).windows.seen[at], at)
      return seen
    },
  }
}

/** Saves the first picture players saw of a window, for the DM to judge. */
function saveFirst({ pictures }: Seen, name: string) {
  if (!shots) return
  mkdirSync(shots, { recursive: true })
  writeFileSync(join(shots, `${name}.png`), Buffer.from(pictures[0], 'base64'))
}

/** The colours of pictures of the Table View window at points of the Map, where the window has them once it is up. Decoded in the DM View. */
async function coloursAt(app: ElectronApplication, dm: Page, { pictures }: Pick<Seen, 'pictures'>, points: { x: number; y: number }[]): Promise<string[][]> {
  const player = await windowFor(app, 'player.html')
  const width = await player.evaluate(() => innerWidth)
  const at = await onScreen(player, points)
  const colours = await dm.evaluate(
    async ({ pictures, at, width }) => {
      const all: number[][][] = []
      for (const picture of pictures) {
        const image = new Image()
        image.src = `data:image/png;base64,${picture}`
        await image.decode()
        const context = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d')!
        context.drawImage(image, 0, 0)
        const scale = image.width / width
        all.push(at.map((p) => [...context.getImageData(Math.floor(p.x * scale), Math.floor(p.y * scale), 1, 1).data.slice(0, 3)]))
      }
      return all
    },
    { pictures, at, width },
  )
  return colours.map((picture) => picture.map(hex))
}

/** A short word for a colour, so that a failure reads as what players saw. */
const word = (colour: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16))
  if (is([r, g, b], hex(MAP), 12)) return 'Map'
  if (is([r, g, b], hex(TOWER), 12)) return 'Tower'
  if (is([r, g, b], BACKDROP, 12)) return 'Backdrop'
  return Math.max(r, g, b) < 60 ? (Math.max(r, g, b) < 3 ? 'black' : 'Fog') : colour
}

/** What players saw at the Hall and the Crypt, or at other points of the Map, in each picture of the window. */
const places = async (app: ElectronApplication, dm: Page, seen: Pick<Seen, 'pictures'>, points = [HALL, CRYPT]) => (await coloursAt(app, dm, seen, points)).map((picture) => picture.map(word).join(', '))

/** The page of the Table View window once it has drawn what it can, while the window itself still waits for the Map. */
async function loadingPage(app: ElectronApplication): Promise<Page> {
  const find = () => app.windows().find((w) => !w.isClosed() && w.url().includes('player.html'))
  await expect.poll(() => !!find(), { timeout: 20_000 }).toBe(true)
  await find()!.waitForFunction(() => window.__playerModel !== undefined, undefined, { timeout: 20_000 })
  return find()!
}

for (const mode of ['Windowed', 'Fullscreen'] as const)
  test(`the Table View window appears ${mode} with its Map and Fog on it, and never without (#514)`, () =>
    withApp(async (app, dm) => {
      await dungeon(dm)
      await sendAndHide(app, dm)
      const windows = await watchWindows(app)
      const options = (await openTableViewSettings(dm)).getByLabel('Table Display').locator('option')
      const monitor = (await options.allTextContents()).find((o) => o !== 'Windowed')!
      await showTableViewWindow(dm, mode === 'Windowed' ? mode : monitor)
      const seen = await windows.next()
      expect(await (await tableViewBrowserWindow(app)).evaluate((w) => w!.isFullScreen())).toBe(mode === 'Fullscreen')
      saveFirst(seen, mode)
      const pictures = await places(app, dm, seen)
      expect(pictures).toEqual(pictures.map(() => 'Map, Fog'))
    }))

test('what the DM Sends while the window loads is in its first picture, in its place, with the window shown for the DM meanwhile (#514)', () =>
  withApp(async (app, dm) => {
    const { crypt } = await dungeon(dm)
    await sendAndHide(app, dm)
    const letThrough = await holdMapImages(app)
    const windows = await watchWindows(app)
    const send = dm.getByRole('button', { name: /^Send/ })

    // The Crypt revealed, and the Map at half its size, so that what was past its left edge is black now.
    await showTableViewWindow(dm)
    await loadingPage(app)
    await dispatch(dm, { type: 'setRevealed', areaIds: [crypt], revealed: true })
    await dispatch(dm, { type: 'zoomTableViewRect', zoom: 0.5 })
    await send.click()
    await expect(unsent(dm)).toHaveText('Players see everything')
    expect(await windows.count(), 'no window before its Map').toBe(0)
    await letThrough(1)
    const pictures = await places(app, dm, await windows.next(), [HALL, CRYPT, { x: -60, y: 350 }])
    expect(pictures).toEqual(pictures.map(() => 'Map, Map, black'))

    // Another Map: the one that was there first is not enough any more.
    await dm.evaluate(() => window.dndSplitter.hideTableViewWindow())
    await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'addMap', bytes: new Uint8Array(bytes), name: 'Tower' }), [...solidPng(700, 700, TOWER)])
    const top = await dispatch(dm, { type: 'addArea', name: 'Top', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
    await dispatch(dm, { type: 'setRevealed', areaIds: [top], revealed: true })
    await letThrough(0)
    await showTableViewWindow(dm)
    await loadingPage(app)
    await send.click()
    await expect(unsent(dm)).toHaveText('Players see everything')
    await letThrough(1)
    await dm.waitForTimeout(300)
    expect(await windows.count(), 'no second window before the Tower').toBe(1)
    await letThrough(2)
    const tower = await windows.next()
    saveFirst(tower, 'another Map Sent while loading')
    const towers = await places(app, dm, tower)
    expect(towers).toEqual(towers.map(() => 'Tower, Tower'))
  }))

test('a window the DM hides while it loads never appears, and Show works again after it (#514)', () =>
  withApp(async (app, dm) => {
    await dungeon(dm)
    await sendAndHide(app, dm)
    const letThrough = await holdMapImages(app)
    const windows = await watchWindows(app)
    await showTableViewWindow(dm)
    await loadingPage(app)
    await (await openTableViewSettings(dm)).getByRole('button', { name: 'Hide Table View' }).click()
    await expect.poll(async () => (await tableViewBrowserWindow(app)).evaluate((w) => !!w)).toBe(false)
    await letThrough(1)
    await dm.waitForTimeout(500)
    expect(await windows.count()).toBe(0)

    await dm.keyboard.press('Escape')
    await dm.getByRole('region', { name: 'Send box' }).getByRole('button', { name: 'Show Table View' }).click()
    const pictures = await places(app, dm, await windows.next())
    expect(pictures).toEqual(pictures.map(() => 'Map, Fog'))
    expect(await windows.count()).toBe(1)
  }))

test('with an image that can’t be loaded, or takes too long, the window appears within 5 seconds with the Backdrop where the Map would be (#514)', () =>
  withApp(async (app, dm) => {
    await dungeon(dm)
    await sendAndHide(app, dm)
    const windows = await watchWindows(app)
    const shows = async (why: string, [from, to]: [number, number]) => {
      await showTableViewWindow(dm)
      const seen = await windows.next()
      const pictures = await places(app, dm, seen)
      expect(pictures, why).toEqual(pictures.map(() => 'Backdrop, Fog'))
      expect(seen.tookMs, why).toBeGreaterThanOrEqual(from)
      expect(seen.tookMs, why).toBeLessThan(to)
      await dm.evaluate(() => window.dndSplitter.hideTableViewWindow())
    }
    const letThrough = await holdMapImages(app)
    await shows('an image that never comes', [3000, 5000])
    await letThrough(1)
    await failMapImages(app)
    // There is nothing to wait for.
    await shows('an image that is not there', [0, 3000])
  }))

test('with nothing Sent yet Show Table View opens it black, and so does another Project while it loads (#514)', () =>
  withApp(async (app, dm) => {
    await dungeon(dm)
    const windows = await watchWindows(app)
    const black = async () => {
      const pictures = await places(app, dm, await windows.next(), [{ x: 0, y: 0 }])
      expect(pictures).toEqual(pictures.map(() => 'black'))
    }
    await showTableViewWindow(dm)
    await black()
    // Settings Sent nothing (#518). The DM can Send now, and hides it again.
    await expect(unsent(dm)).toHaveText('3 Unsent Changes')
    await dispatch(dm, { type: 'send' })
    await dm.evaluate(() => window.dndSplitter.hideTableViewWindow())

    await holdMapImages(app)
    await showTableViewWindow(dm)
    await loadingPage(app)
    expect(await windows.count()).toBe(1)
    await dm.evaluate(() => window.dndSplitter.newProject())
    await black()
  }))

/** Has every Send fail from now on, as when the computer runs out of memory for what players get; the returned function ends that. */
async function failSends(app: ElectronApplication) {
  await app.evaluate(() => {
    const copy = globalThis.structuredClone
    const fails = () => {
      throw new Error('Out of memory')
    }
    Object.assign(globalThis, { structuredClone: fails, sendsWork: () => void (globalThis.structuredClone = copy) })
  })
  return () => app.evaluate(() => (globalThis as unknown as { sendsWork: () => void }).sendsWork())
}

test('Show and Send opens the Table View window with the Map in its first picture, where Show Table View would, until something was Sent (#518)', () =>
  withApp(async (app, dm) => {
    await dungeon(dm)
    const windows = await watchWindows(app, 3)
    const button = (name: string) => sendBox(dm).getByRole('button', { name, exact: true })
    const pickDisplay = async (mode: 'Windowed' | 'Fullscreen') => {
      const tableDisplay = (await openTableViewSettings(dm)).getByLabel('Table Display')
      const monitor = (await tableDisplay.locator('option').allTextContents()).find((o) => o !== 'Windowed')!
      await tableDisplay.selectOption({ label: mode === 'Windowed' ? mode : monitor })
      await dm.keyboard.press('Escape')
    }
    /** Presses Show and Send: the window's first pictures have the Map, with the Crypt under Fog as in any other Send. */
    const showAndSend = async (mode: 'Windowed' | 'Fullscreen') => {
      // All the Send box says, also what would stand there for one frame only.
      const said = await sendBox(dm).evaluateHandle((box) => {
        const said = [box.textContent]
        new MutationObserver(() => said.push(document.querySelector('.send-box')?.textContent ?? '')).observe(box.parentElement!, { subtree: true, childList: true, characterData: true })
        return said
      })
      await button('Show and Send').click()
      const seen = await windows.next()
      expect([...new Set(await said.jsonValue())].map((text) => /Show and Send|Show Table View|Send to table|Players see everything/.exec(text!)?.[0]), mode).toEqual(['Show and Send', 'Players see everything'])
      saveFirst(seen, `Show and Send, ${mode}`)
      expect(await places(app, dm, seen), mode).toEqual(['Map, Fog', 'Map, Fog', 'Map, Fog'])
      expect(await (await tableViewBrowserWindow(app)).evaluate((w) => w!.isFullScreen())).toBe(mode === 'Fullscreen')
      await expect(unsent(dm)).toHaveText('Players see everything')
    }

    await pickDisplay('Windowed')
    // Enter does nothing, also with the button focused. A Send that fails opens no window, and says why.
    await button('Show and Send').focus()
    await dm.keyboard.press('Enter')
    const sendsWork = await failSends(app)
    await button('Show and Send').click()
    await expect(dm.getByRole('alert')).toHaveText('Out of memory')
    await sendsWork()
    await expect(button('Show and Send')).toBeVisible()
    await expect(unsent(dm)).toHaveText('3 Unsent Changes')
    expect(await (await tableViewBrowserWindow(app)).evaluate((w) => !!w)).toBe(false)
    await showAndSend('Windowed')

    // Now there is a last Send to show, also with a Map open that was never Sent.
    await dm.evaluate(() => window.dndSplitter.hideTableViewWindow())
    await expect(button('Show Table View')).toBeVisible()
    await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'addMap', bytes: new Uint8Array(bytes), name: 'Tower' }), [...solidPng(700, 700, TOWER)])
    await expect(unsent(dm)).toHaveText('1 Unsent Change')
    await expect(button('Show Table View')).toBeVisible()
    await dm.getByRole('tab', { name: 'Dungeon', exact: true }).click()

    // Another Project, opened with the window hidden: players have seen nothing of it, whatever it was saved with.
    await app.evaluate(({ app, dialog }) => {
      const path = `${app.getPath('userData')}/Dungeon.dndsplit`
      Object.assign(dialog, { showSaveDialog: async () => ({ canceled: false, filePath: path }), showOpenDialog: async () => ({ canceled: false, filePaths: [path] }) })
    })
    await dm.evaluate(async () => {
      await window.dndSplitter.saveProjectAs()
      await window.dndSplitter.newProject()
    })
    await expect(sendBox(dm)).toHaveText('Nothing to Send yet')
    await dm.evaluate(() => window.dndSplitter.openProject())
    await expect(button('Show and Send')).toBeVisible()

    await pickDisplay('Fullscreen')
    await showAndSend('Fullscreen')
    expect(await windows.count()).toBe(2)
  }))

/**
 * Plugs a second monitor in, as far as the app knows: the hidden screen has one, so the second lies over it. Returns the ids of both
 * and how to unplug it.
 */
async function plugInMonitor(app: ElectronApplication) {
  const ids = await app.evaluate(({ screen }) => {
    const real = screen.getPrimaryDisplay()
    const second = { ...real, id: real.id + 1 }
    screen.getAllDisplays = () => [real, second]
    screen.emit('display-added')
    return [real.id, second.id]
  })
  const unplug = () =>
    app.evaluate(({ screen }) => {
      const real = screen.getPrimaryDisplay()
      screen.getAllDisplays = () => [real]
      screen.emit('display-removed')
    })
  return { ids, unplug }
}

/**
 * The Table View windows there are, oldest first, as the window manager has them: "Windowed" or "Fullscreen", and "invisible" while one loads.
 * That one may not be Fullscreen yet: on Linux it would be on the screen, black, though Electron calls it invisible.
 */
const standing = async (app: ElectronApplication) => (await tableViews(app)).map((w) => w.mode)
/** Which ones they are. */
const windowIds = async (app: ElectronApplication) => (await tableViews(app)).map((w) => w.id)
/** Every window but the DM View: one that was just made has no page yet to know it by. */
const tableViews = (app: ElectronApplication) =>
  app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .filter((w) => !w.isDestroyed() && w.webContents?.isDestroyed() === false && !w.webContents.getURL().includes('dm.html'))
      .sort((a, b) => a.id - b.id)
      .map((w) => ({ id: w.id, mode: w.isVisible() ? (w.isFullScreen() ? 'Fullscreen' : 'Windowed') : w.isFullScreen() ? 'Fullscreen too soon' : 'invisible' })),
  )

/** Waits until the switch is over: one Table View window, its page the only one. */
async function expectOnly(app: ElectronApplication, mode: 'Windowed' | 'Fullscreen', why: string) {
  await expect.poll(() => standing(app), { message: why }).toEqual([mode])
  await expect.poll(() => app.windows().filter((w) => !w.isClosed() && w.url().includes('player.html')).length, { message: why }).toBe(1)
}

/** One picture of the Table View window players see now. */
const look = async (app: ElectronApplication) => ({
  pictures: [await (await tableViewBrowserWindow(app)).evaluate(async (w) => (await w!.webContents.capturePage()).toPNG().toString('base64'))],
})

/** Presses Escape on the Table View window players see, as the window in focus gets it. */
const pressEscape = async (app: ElectronApplication) =>
  (await tableViewBrowserWindow(app)).evaluate((w) => {
    w!.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' })
    w!.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' })
  })

/** Returns whether the DM View has said since now that the Table View window is shown, and that it is Hidden. */
async function hearShown(dm: Page) {
  const heard = await dm.evaluateHandle(() => {
    const heard = new Set<boolean>()
    window.dndSplitter.onStatus((s) => heard.add(s.tableViewWindowShown))
    return heard
  })
  return () => heard.evaluate((heard) => [...heard])
}

test('players keep the Map while the DM switches between Windowed, Fullscreen and another Table Display, and presses Esc (#515)', () =>
  withApp(async (app, dm) => {
    await dungeon(dm)
    await showTableViewWindow(dm)
    await windowFor(app, 'player.html')
    await dispatch(dm, { type: 'send' })
    // The DM has another Map open, whose image each window loads too (#517).
    await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'addMap', bytes: new Uint8Array(bytes), name: 'Tower' }), [...solidPng(700, 700, TOWER)])
    const { ids: [monitor, other] } = await plugInMonitor(app)
    const windows = await watchWindows(app)
    const shown = await hearShown(dm)
    const tableDisplay = (await openTableViewSettings(dm)).getByLabel('Table Display')
    const pick = (display: number | '') => () => tableDisplay.selectOption(String(display))
    const switches: [string, () => Promise<unknown>, number | ''][] = [
      ['Windowed to Fullscreen', pick(monitor), monitor],
      ['another Table Display', pick(other), other],
      ['Esc', () => pressEscape(app), ''],
      ['to the other Table Display', pick(other), other],
      ['Fullscreen to Windowed', pick(''), ''],
    ]
    for (const [how, change, to] of switches) {
      await change()
      const seen = await windows.next()
      await expectOnly(app, to === '' ? 'Windowed' : 'Fullscreen', how)
      await expect(tableDisplay, how).toHaveValue(String(to))
      const pictures = await places(app, dm, { pictures: [...seen.had, ...seen.pictures] })
      expect(pictures, how).toEqual(pictures.map(() => 'Map, Fog'))
      expect(seen.hadOnTop, `${how}: the old window over the new one, which is black at first`).toBe(true)
      expect(await (await tableViewBrowserWindow(app)).evaluate((w) => w!.isAlwaysOnTop()), `${how}: not over other windows after it`).toBe(false)
      expect(await windows.gaps(), `${how}: times without a window`).toBe(0)
    }
    expect(await shown(), 'the DM View never said it was Hidden').toEqual([true])
  }))

test('while the next window loads players keep the one they have, and the last thing the DM chose counts (#515)', () =>
  withApp(async (app, dm) => {
    const { crypt } = await dungeon(dm)
    await showTableViewWindow(dm)
    await windowFor(app, 'player.html')
    await dispatch(dm, { type: 'send' })
    const now = async () => places(app, dm, await look(app))
    await expect.poll(now).toEqual(['Map, Fog'])
    const { ids: [monitor, other], unplug } = await plugInMonitor(app)
    const windows = await watchWindows(app)
    const letThrough = await holdMapImages(app)
    const settings = await openTableViewSettings(dm)
    const tableDisplay = settings.getByLabel('Table Display')
    /** The one window there is once the next Map's image comes, and nothing else has appeared since. */
    const lands = async (why: string, mode: 'Windowed' | 'Fullscreen', sees: string, images = 1) => {
      const [before, gaps] = [await windows.count(), await windows.gaps()]
      await letThrough(images)
      const seen = await windows.next()
      await expectOnly(app, mode, why)
      const pictures = await places(app, dm, seen)
      expect(pictures, why).toEqual(pictures.map(() => sees))
      // The old window changes as at any Send: Fog opens slowly there, and another Map comes in one go (#516).
      const had = await places(app, dm, { pictures: seen.had })
      expect(had.filter((picture) => !/^Map|^Tower, Tower/.test(picture)), `${why}: without a Map before that`).toEqual([])
      expect(await windows.count(), why).toBe(before + 1)
      expect(await windows.gaps(), `${why}: times without a window`).toBe(gaps)
      await letThrough(0)
    }

    // Switched back before the next one was there: the one players have is the one the DM wants.
    const [first] = await windowIds(app)
    await tableDisplay.selectOption(String(monitor))
    await expect.poll(() => standing(app)).toEqual(['Windowed', 'invisible'])
    await tableDisplay.selectOption('')
    await expect(tableDisplay).toHaveValue('')
    await expect.poll(() => windowIds(app), { message: 'switched back' }).toEqual([first])
    expect(await now()).toEqual(['Map, Fog'])

    // What is Sent meanwhile is on both, as is what goes live.
    const still = await windowFor(app, 'player.html')
    await tableDisplay.selectOption(String(monitor))
    await expect.poll(() => standing(app)).toEqual(['Windowed', 'invisible'])
    await dispatch(dm, { type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 350, y: 640 }, sizeFt: 5 } })
    await dispatch(dm, { type: 'setRevealed', areaIds: [crypt], revealed: true })
    await dispatch(dm, { type: 'send' })
    await expect.poll(() => still.evaluate(() => [window.__playerModel!.effectMarkers.length, window.__playerModel!.areas.filter((a) => a.fogged).length]), { message: 'on the window players still have' }).toEqual([1, 0])
    await lands('Sent meanwhile', 'Fullscreen', 'Map, Map')

    // Esc held down, and then another Table Display after all.
    for (let n = 0; n < 3; n++) await pressEscape(app)
    await expect(tableDisplay).toHaveValue('')
    await expect.poll(() => standing(app)).toEqual(['Fullscreen', 'invisible'])
    const loading = await windowIds(app)
    await pressEscape(app)
    await dm.waitForTimeout(200)
    expect(await windowIds(app), 'Esc again does not start over').toEqual(loading)
    await tableDisplay.selectOption(String(other))
    await lands('another Table Display after Esc', 'Fullscreen', 'Map, Map')
    await tableDisplay.selectOption(String(monitor))
    await expect(tableDisplay).toHaveValue(String(monitor))
    await pressEscape(app)
    await expect(tableDisplay, 'Esc on the window players still have').toHaveValue('')
    await lands('Esc after another Table Display', 'Windowed', 'Map, Map')

    // The monitor players see it on is unplugged: that window goes at once, whether the next one loads already or not.
    await tableDisplay.selectOption(String(other))
    await lands('on the monitor to unplug', 'Fullscreen', 'Map, Map')
    await tableDisplay.selectOption(String(monitor))
    await expect.poll(() => standing(app)).toEqual(['Fullscreen', 'invisible'])
    await unplug()
    await expect.poll(() => standing(app)).toEqual(['invisible'])
    await lands('unplugged while the next one loads', 'Fullscreen', 'Map, Map')
    await plugInMonitor(app)
    await tableDisplay.selectOption(String(other))
    await lands('on it again', 'Fullscreen', 'Map, Map')
    await unplug()
    await expect.poll(() => standing(app)).toEqual(['invisible'])
    await lands('unplugged', 'Windowed', 'Map, Map')

    // Another Map Sent meanwhile: the old window keeps its Map until the Tower is there, and the next one has it from the start.
    await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'addMap', bytes: new Uint8Array(bytes), name: 'Tower' }), [...solidPng(700, 700, TOWER)])
    const top = await dispatch(dm, { type: 'addArea', name: 'Top', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
    await dispatch(dm, { type: 'setRevealed', areaIds: [top], revealed: true })
    await tableDisplay.selectOption(String(monitor))
    await expect.poll(() => standing(app)).toEqual(['Windowed', 'invisible'])
    await dispatch(dm, { type: 'send' })
    await letThrough(1)
    expect(await now(), 'until the Tower is there').toEqual(['Map, Map'])
    await lands('another Map Sent meanwhile', 'Fullscreen', 'Tower, Tower', 2)
    await tableDisplay.selectOption('')
    await expect.poll(() => standing(app)).toEqual(['Fullscreen', 'invisible'])
    await lands('back to Windowed', 'Windowed', 'Tower, Tower', 2)

    // Hide, and the X of the window that players still have: neither stays, and nothing appears after all.
    const appeared = await windows.count()
    const nothingLeft = async (why: string) => {
      await expect.poll(() => standing(app), { message: why }).toEqual([])
      await expect(settings.getByRole('button', { name: 'Show Table View' }), why).toBeVisible()
      await letThrough(2)
      await dm.waitForTimeout(500)
      expect(await standing(app), why).toEqual([])
      await letThrough(0)
    }
    await tableDisplay.selectOption(String(monitor))
    await expect.poll(() => standing(app)).toEqual(['Windowed', 'invisible'])
    await settings.getByRole('button', { name: 'Hide Table View' }).click()
    await nothingLeft('Hide')
    expect(await windows.count()).toBe(appeared)

    await letThrough(2)
    await showTableViewWindow(dm)
    await windows.next()
    await letThrough(0)
    await openTableViewSettings(dm)
    await tableDisplay.selectOption(String(monitor))
    await expect.poll(() => standing(app)).toEqual(['Windowed', 'invisible'])
    // In a moment of its own: main now and then lost its answer to the test over the closing.
    await (await tableViewBrowserWindow(app)).evaluate((w) => void setImmediate(() => w!.close()))
    await nothingLeft('the X')
    expect(await windows.count()).toBe(appeared + 1)

    // Switched again just as the next window is shown, still black and under the old one: players keep the old one, and not that one.
    await plugInMonitor(app)
    await letThrough(2)
    await showTableViewWindow(dm)
    await expectOnly(app, 'Windowed', 'shown again')
    const [old] = await windowIds(app)
    await app.evaluate(({ app, ipcMain }, [channel, display]) => {
      const choose = (ipcMain as unknown as { _invokeHandlers: Map<string, (...args: unknown[]) => unknown> })._invokeHandlers.get(channel)!
      app.once('browser-window-created', (_event, win) =>
        win.once('show', () => {
          ;(globalThis as unknown as { heldMapImages: { letThrough: number } }).heldMapImages.letThrough = 0
          choose({}, display)
        }),
      )
    }, [IPC.chooseTableDisplay, other] as const)
    await openTableViewSettings(dm)
    await tableDisplay.selectOption(String(monitor))
    await expect(tableDisplay).toHaveValue(String(other))
    await expect.poll(() => standing(app)).toEqual(['Windowed', 'invisible'])
    expect((await windowIds(app))[0]).toBe(old)
    await letThrough(2)
    await expectOnly(app, 'Fullscreen', 'switched twice')
    expect(await now()).toEqual(['Tower, Tower'])
  }))

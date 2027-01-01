// The Table View window appears with its Map on it (#514). What players see is read from pictures of the window, one after the
// other from the moment it is visible.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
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
  tookMs: number
}

/**
 * From now on takes those pictures of every window that becomes visible. Returns a wait for the next window's, and how many became
 * visible so far. Twelve pictures take about half a second: without a Map in the first ones, it comes in the next.
 */
async function watchWindows(app: ElectronApplication, howMany = 12) {
  await app.evaluate(({ app }, howMany) => {
    // A test waits for a window before there is one, and main keeps what it waits for: polling between the pictures, which are large,
    // now and then lost its answer.
    const tell: ((seen: Seen) => void)[] = []
    const seen = Array.from({ length: 5 }, () => new Promise<Seen>((resolve) => tell.push(resolve)))
    const windows = { seen, count: 0 }
    Object.assign(globalThis, { windows })
    app.on('browser-window-created', (_event, win) => {
      const made = Date.now()
      win.once('show', async () => {
        const tookMs = Date.now() - made
        const at = windows.count++
        const pictures = []
        for (let n = 0; n < howMany && !win.isDestroyed(); n++) {
          pictures.push(await win.webContents.capturePage())
          await new Promise((done) => setTimeout(done, 20))
        }
        tell[at]({ pictures: pictures.map((picture) => picture.toPNG().toString('base64')), tookMs })
      })
    })
  }, howMany)
  type Watched = { windows: { seen: Promise<Seen>[]; count: number } }
  let taken = 0
  return {
    count: () => app.evaluate(() => (globalThis as unknown as Watched).windows.count),
    next: () => app.evaluate((_electron, at) => (globalThis as unknown as Watched).windows.seen[at], taken++),
  }
}

/** Saves the first picture players saw of a window, for the DM to judge. */
function saveFirst({ pictures }: Seen, name: string) {
  if (!shots) return
  mkdirSync(shots, { recursive: true })
  writeFileSync(join(shots, `${name}.png`), Buffer.from(pictures[0], 'base64'))
}

/** The colours of pictures of the Table View window at points of the Map, where the window has them once it is up. Decoded in the DM View. */
async function coloursAt(app: ElectronApplication, dm: Page, { pictures }: Seen, points: { x: number; y: number }[]): Promise<string[][]> {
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
const places = async (app: ElectronApplication, dm: Page, seen: Seen, points = [HALL, CRYPT]) => (await coloursAt(app, dm, seen, points)).map((picture) => picture.map(word).join(', '))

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
      await button('Show and Send').click()
      const seen = await windows.next()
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

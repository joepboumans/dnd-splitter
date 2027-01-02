import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { openAreas, pickTool, openTableViewSettings, readUnsent } from './dmPanels'
import { mapFit, tableViewBrowserWindow, showTableViewWindow, unsent, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'

const hasTableViewWindow = async (app: ElectronApplication) => (await tableViewBrowserWindow(app)).evaluate((w) => !!w)
// On screen, not just created: on Wayland a window that is never shown still loads its page (#27).
const tableViewWindowVisible = async (app: ElectronApplication) => (await tableViewBrowserWindow(app)).evaluate((w) => !!w?.isVisible())

/** Imports a 700 x 700 Map with 70 px Squares. */
async function importGridMap(dm: Page, name: string) {
  const png = [...solidPng(700, 700, [60, 90, 60])]
  await dm.evaluate(
    async ({ bytes, name }) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
    },
    { bytes: png, name },
  )
}

test('every Table View window setting fits its page in Settings, at its default width and at 280 px', () =>
  withApp(async (_app, dm) => {
    await importGridMap(dm, 'Fits')
    const settings = await openTableViewSettings(dm)
    // A long monitor name, as a real second monitor gives, so the dropdown is at its widest.
    await settings.getByLabel('Table Display').evaluate((select) => {
      const option = document.createElement('option')
      option.textContent = '2 · Right · 2560×1440 · a very long monitor name'
      select.append(option)
    })
    // Every control, Identify and Use detected among them, ends inside the page, and nothing scrolls sideways.
    const overflow = () =>
      settings.evaluate((body) => {
        const right = body.getBoundingClientRect().right + 0.5
        const sticking = [...body.querySelectorAll('button, select, input, label, span')]
          .filter((el) => el.getBoundingClientRect().right > right)
          .map((el) => el.textContent || el.getAttribute('aria-label'))
        return { sticking, scrolls: body.scrollWidth > body.clientWidth }
      })
    expect(await overflow()).toEqual({ sticking: [], scrolls: false })
    await settings.evaluate((page) => {
      page.style.flex = 'none'
      page.style.width = '280px'
      page.style.boxSizing = 'border-box'
    })
    expect(await overflow()).toEqual({ sticking: [], scrolls: false })  }))

test('the DM can show and hide the Table View window, and its X hides it in Windowed', { tag: '@core' }, () =>
  withApp(async (app, dm) => {
    const png = [...solidPng(140, 140, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      await window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Show and hide' })
    }, png)

    // Show and Hide live in Settings, Table View; Show opens it on the Table Display picked there and closes it.
    const show = async () => (await openTableViewSettings(dm)).getByRole('button', { name: 'Show Table View' })
    const hide = async () => (await openTableViewSettings(dm)).getByRole('button', { name: 'Hide Table View' })
    const send = dm.getByRole('button', { name: /^Send/ })

    // Show → Hide. Showing asks nothing more: no second monitor picker.
    await showTableViewWindow(dm)
    await expect(dm.getByRole('dialog')).toHaveCount(0)
    await expect.poll(() => hasTableViewWindow(app), { timeout: 20_000 }).toBe(true)
    await expect.poll(() => tableViewWindowVisible(app), { timeout: 10_000 }).toBe(true)
    await expect(send).toBeEnabled()
    await (await hide()).click()
    await expect.poll(() => hasTableViewWindow(app)).toBe(false)
    await expect(await show()).toBeVisible()
    await dm.keyboard.press('Escape')
    // Nothing was Sent, so the Send box offers Show and Send in Send's place. Once something was, it offers Show Table View and says
    // why nothing can be Sent (ADR-0033, #518).
    const sendBox = dm.getByRole('region', { name: 'Send box' })
    await expect(send).toHaveCount(0)
    await sendBox.getByRole('button', { name: 'Show and Send' }).click()
    await expect.poll(() => tableViewWindowVisible(app), { timeout: 20_000 }).toBe(true)
    await expect(unsent(dm)).toHaveText('Players see everything')
    await (await hide()).click()
    await dm.keyboard.press('Escape')
    await expect(await readUnsent(dm)).toHaveText('The Table View window is hidden, so nothing can be Sent.')
    await expect(send).toHaveCount(0)

    // Show again from the Send box; then the Windowed X hides the Table View window instead of being blocked.
    await sendBox.getByRole('button', { name: 'Show Table View' }).click()
    await expect.poll(() => hasTableViewWindow(app), { timeout: 20_000 }).toBe(true)
    const player = await tableViewBrowserWindow(app)
    const windowed = await player.evaluate((w) => ({
      minimizable: w!.isMinimizable(),
      maximizable: w!.isMaximizable(),
      resizable: w!.isResizable(),
      movable: w!.isMovable(),
    }))
    expect(windowed).toEqual({ minimizable: true, maximizable: true, resizable: true, movable: true })
    await player.evaluate((w) => w!.close())
    await expect.poll(() => hasTableViewWindow(app)).toBe(false)
    await expect(await show()).toBeVisible()
    await expect(send).toHaveCount(0)
  }))

test('Enter Sends, even with a button focused, which it does not press again', { tag: '@core' }, () =>
  withApp(async (app, dm) => {
    await importGridMap(dm, 'Enter Sends')
    await dm.evaluate(async () => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'addArea', name: 'Hall', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 280, y: 210 } }] })
      await api.dispatch({ type: 'addArea', name: 'Crypt', shapes: [{ kind: 'rectangle', from: { x: 350, y: 350 }, to: { x: 560, y: 560 } }] })
    })
    const send = dm.getByRole('button', { name: /^Send/ })

    // There is no Send until the Table View window is shown, and Enter does nothing.
    await expect(send).toHaveCount(0)
    await dm.keyboard.press('Enter')
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    // The Hall is the first Area.
    const hallFogged = () => player.evaluate(() => window.__playerModel?.areas[0]?.fogged ?? null)
    // Only a plain Enter Sends: Ctrl+Enter does not.
    await dm.keyboard.press('Control+Enter')
    await player.waitForTimeout(500)
    // Still black, and nothing was Sent. On a slow machine the Table View window may not have drawn its first (black) model yet.
    await expect.poll(() => player.evaluate(() => window.__playerModel !== undefined)).toBe(true)
    expect(await player.evaluate(() => window.__playerModel)).toBeNull()
    await expect(unsent(dm)).toHaveText('3 Unsent Changes')

    await dm.keyboard.press('Enter')
    await expect.poll(hallFogged).toBe(true)
    await expect(unsent(dm)).toHaveText('Players see everything')

    // A reveal, then Enter: the Table View window shows it.
    const areas = await openAreas(dm)
    await areas.getByRole('button', { name: 'Reveal Hall' }).click()
    await expect(unsent(dm)).toHaveText('1 Unsent Change')
    // Focus is still on the button just clicked (now Hide Hall): Enter Sends instead of pressing it again, so the Hall
    // stays revealed.
    await expect(areas.getByRole('button', { name: 'Hide Hall' })).toBeFocused()
    await dm.keyboard.press('Enter')
    await expect.poll(hallFogged).toBe(false)
    await expect(unsent(dm)).toHaveText('Players see everything')
    await expect(areas.getByRole('button', { name: 'Hide Hall' })).toBeVisible()
  }))

test('Enter finishes a Polygon being drawn instead of Sending, and does nothing with fewer than 3 corners', () =>
  withApp(async (app, dm) => {
    // The Map is fitted to the view on import, so let the window settle at its size first (it maximizes where a window
    // manager lets it).
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const canvasWidth = () => dm.evaluate(() => document.querySelector('.map-host canvas')!.getBoundingClientRect().width)
    let lastWidth = -1
    await expect.poll(async () => lastWidth === (lastWidth = await canvasWidth()), { intervals: [300] }).toBe(true)
    await importGridMap(dm, 'Enter finishes')
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    const playerAreas = () => player.evaluate(() => window.__playerModel?.areas.length ?? null)
    const send = dm.getByRole('button', { name: /^Send/ })
    await send.click()
    await expect.poll(playerAreas).toBe(0)

    // Screen position of a Map point; the Map is fitted to the view at 95% once it arrives.
    await dm.waitForTimeout(300)
    const { onPage } = await mapFit(dm)
    const corner = (x: number, y: number) => dm.mouse.click(onPage(x, y).x, onPage(x, y).y)

    // An Unsent Change, so Enter would have something to Send.
    await dm.evaluate(() =>
      window.dndSplitter.dispatch({ type: 'addArea', name: 'Hall', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 140, y: 140 } }] }),
    )
    await expect(unsent(dm)).toHaveText('1 Unsent Change')

    // Two corners: Enter neither finishes the Polygon nor Sends.
    await pickTool(dm, 'Polygon')
    await corner(280, 280)
    await corner(420, 280)
    await dm.keyboard.press('Enter')
    await player.waitForTimeout(500)
    expect(await playerAreas()).toBe(0)
    await expect(unsent(dm)).toHaveText('1 Unsent Change')

    // A third corner: Enter finishes the Polygon (a new Area), still without Sending; the next Enter Sends.
    await corner(420, 420)
    await dm.keyboard.press('Enter')
    await expect(unsent(dm)).toHaveText('2 Unsent Changes')
    await player.waitForTimeout(500)
    expect(await playerAreas()).toBe(0)
    await dm.keyboard.press('Enter')
    await expect.poll(playerAreas).toBe(2)
    await expect(unsent(dm)).toHaveText('Players see everything')
  }))

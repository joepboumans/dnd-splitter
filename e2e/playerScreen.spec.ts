import { expect, test, type ElectronApplication } from '@playwright/test'
import { playerBrowserWindow, playerScreenSettings, showPlayerScreen, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'

const hasPlayerScreen = async (app: ElectronApplication) => (await playerBrowserWindow(app)).evaluate((w) => !!w)
// On screen, not just created: on Wayland a window that is never shown still loads its page (#27).
const playerScreenVisible = async (app: ElectronApplication) => (await playerBrowserWindow(app)).evaluate((w) => !!w?.isVisible())

test('the DM can show and hide the Player Screen, and its X hides it in Windowed', () =>
  withApp(async (app, dm) => {
    const png = [...solidPng(140, 140, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      await window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Show and hide' })
    }, png)

    // Show and Hide live in the Player Screen dialog; Show opens it on the Player Display picked there and closes it.
    const show = async () => (await playerScreenSettings(dm)).getByRole('button', { name: 'Show Player Screen' })
    const hide = async () => (await playerScreenSettings(dm)).getByRole('button', { name: 'Hide Player Screen' })
    const send = dm.getByRole('button', { name: /^Send/ })

    // Show → Hide. Showing asks nothing more: no second monitor picker.
    await showPlayerScreen(dm)
    await expect(dm.getByRole('dialog')).toHaveCount(0)
    await expect.poll(() => hasPlayerScreen(app), { timeout: 20_000 }).toBe(true)
    await expect.poll(() => playerScreenVisible(app), { timeout: 10_000 }).toBe(true)
    await expect(send).toBeEnabled()
    await (await hide()).click()
    await expect.poll(() => hasPlayerScreen(app)).toBe(false)
    await expect(await show()).toBeVisible()
    await expect(send).toBeDisabled()

    // Show again; then the Windowed X hides the Player Screen instead of being blocked.
    await showPlayerScreen(dm)
    await expect.poll(() => hasPlayerScreen(app), { timeout: 20_000 }).toBe(true)
    const player = await playerBrowserWindow(app)
    const windowed = await player.evaluate((w) => ({
      minimizable: w!.isMinimizable(),
      maximizable: w!.isMaximizable(),
      resizable: w!.isResizable(),
      movable: w!.isMovable(),
    }))
    expect(windowed).toEqual({ minimizable: true, maximizable: true, resizable: true, movable: true })
    await player.evaluate((w) => w!.close())
    await expect.poll(() => hasPlayerScreen(app)).toBe(false)
    await expect(await show()).toBeVisible()
    await expect(send).toBeDisabled()
  }))

test('Enter Sends, even with a button focused, which it does not press again', () =>
  withApp(async (app, dm) => {
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Enter Sends' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      await api.dispatch({ type: 'addArea', name: 'Hall', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 280, y: 210 } }] })
      await api.dispatch({ type: 'addArea', name: 'Crypt', shapes: [{ kind: 'rectangle', from: { x: 350, y: 350 }, to: { x: 560, y: 560 } }] })
    }, png)
    const send = dm.getByRole('button', { name: /^Send/ })
    const nothingToSend = dm.getByRole('button', { name: 'Nothing to send' })

    // Send is disabled until the Player Screen is shown, and so is Enter.
    await dm.keyboard.press('Enter')
    await showPlayerScreen(dm)
    const player = await windowFor(app, 'player.html')
    // The Hall is the first Area.
    const hallFogged = () => player.evaluate(() => window.__playerModel?.areas[0]?.fogged ?? null)
    // Still black, and nothing was Sent.
    await expect.poll(() => player.evaluate(() => window.__playerModel)).toBeNull()
    await expect(send).toHaveText('Send 3 changes')

    await dm.keyboard.press('Enter')
    await expect.poll(hallFogged).toBe(true)
    await expect(nothingToSend).toBeDisabled()

    // A reveal, then Enter: the Player Screen updates.
    await dm.getByRole('region', { name: 'Areas' }).getByRole('button', { name: 'Reveal Hall' }).click()
    await expect(send).toHaveText('Send 1 change')
    // Focus is still on the button just clicked: Enter Sends instead of pressing it again, so the Hall stays revealed.
    await dm.keyboard.press('Enter')
    await expect.poll(hallFogged).toBe(false)
    await expect(nothingToSend).toBeDisabled()
    await expect(dm.getByRole('region', { name: 'Areas' }).getByRole('button', { name: 'Hide Hall' })).toBeVisible()
  }))

test('Enter finishes a Polygon being drawn instead of Sending, and does nothing with fewer than 3 corners', () =>
  withApp(async (app, dm) => {
    // The Map is fitted to the view on import, so let the window settle at its size first (it maximizes where a window
    // manager lets it).
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const canvasWidth = () => dm.evaluate(() => document.querySelector('.map-host canvas')!.getBoundingClientRect().width)
    let lastWidth = -1
    await expect.poll(async () => lastWidth === (lastWidth = await canvasWidth()), { intervals: [300] }).toBe(true)
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Enter finishes' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
    }, png)
    await showPlayerScreen(dm)
    const player = await windowFor(app, 'player.html')
    const playerAreas = () => player.evaluate(() => window.__playerModel?.areas.length ?? null)
    const send = dm.getByRole('button', { name: /^Send/ })
    await send.click()
    await expect.poll(playerAreas).toBe(0)

    // Screen position of a Map point; the Map is fitted to the view at 95% once it arrives.
    await dm.waitForTimeout(300)
    const fit = await dm.evaluate(() => {
      const canvas = document.querySelector('.map-host canvas')!.getBoundingClientRect()
      const zoom = Math.min(canvas.width / 700, canvas.height / 700) * 0.95
      return { left: canvas.left, top: canvas.top, zoom, x0: (canvas.width - 700 * zoom) / 2, y0: (canvas.height - 700 * zoom) / 2 }
    })
    const corner = (x: number, y: number) => dm.mouse.click(fit.left + fit.x0 + x * fit.zoom, fit.top + fit.y0 + y * fit.zoom)

    // An Unsent Change, so Enter would have something to Send.
    await dm.evaluate(() =>
      window.dndSplitter.dispatch({ type: 'addArea', name: 'Hall', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 140, y: 140 } }] }),
    )
    await expect(send).toHaveText('Send 1 change')

    // Two corners: Enter neither finishes the Polygon nor Sends.
    await dm.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Polygon', exact: true }).click()
    await corner(280, 280)
    await corner(420, 280)
    await dm.keyboard.press('Enter')
    await player.waitForTimeout(500)
    expect(await playerAreas()).toBe(0)
    await expect(send).toHaveText('Send 1 change')

    // A third corner: Enter finishes the Polygon (a new Area), still without Sending; the next Enter Sends.
    await corner(420, 420)
    await dm.keyboard.press('Enter')
    await expect(send).toHaveText('Send 2 changes')
    await player.waitForTimeout(500)
    expect(await playerAreas()).toBe(0)
    await dm.keyboard.press('Enter')
    await expect.poll(playerAreas).toBe(2)
    await expect(dm.getByRole('button', { name: 'Nothing to send' })).toBeDisabled()
  }))

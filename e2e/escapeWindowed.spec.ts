import { expect, test, type ElectronApplication } from '@playwright/test'
import { browserWindowShowing, playerBrowserWindow, playerScreenSettings, withApp } from './electronApp'
import { solidPng } from './pngFixture'

/** The Player Screen Mode as the window manager sees it, or null while it is Hidden. */
const playerMode = async (app: ElectronApplication) =>
  (await playerBrowserWindow(app)).evaluate((w) => (w ? (w.isFullScreen() ? 'Fullscreen' : 'Windowed') : null))

/** Presses Escape as keyboard input to one window, the way the OS delivers a key press to the window in focus. */
const pressEscapeOn = async (app: ElectronApplication, page: string) =>
  (await browserWindowShowing(app, page)).evaluate((w) => {
    w!.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' })
    w!.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' })
  })

const focusedPage = (app: ElectronApplication) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getFocusedWindow()?.webContents.getURL() ?? '')

test('Escape on a Fullscreen Player Screen drops it to Windowed, and the Player Display dropdown puts it back', () =>
  withApp(async (app, dm) => {
    const png = [...solidPng(140, 140, [60, 90, 60])]
    await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Escape test' }), png)
    await expect.poll(() => focusedPage(app), { timeout: 10_000 }).toContain('dm.html')

    // Show it Fullscreen on the first monitor; the DM Screen keeps the keyboard.
    const settings = await playerScreenSettings(dm)
    const options = settings.getByLabel('Player Display').locator('option')
    await expect.poll(async () => (await options.allTextContents()).length, { timeout: 10_000 }).toBeGreaterThan(1)
    const firstMonitor = (await options.allTextContents()).find((o) => o !== 'Normal window')!
    await settings.getByRole('button', { name: 'Show Player Screen' }).click()
    await dm.getByRole('button', { name: firstMonitor, exact: true }).click()
    await expect.poll(() => playerMode(app), { timeout: 20_000 }).toBe('Fullscreen')
    // WSLg's compositor focuses a window going fullscreen whatever the app asks; WSL is a testing setup only (ADR 0007).
    if (!process.env.WSL_DISTRO_NAME) expect(await focusedPage(app)).toContain('dm.html')

    // Escape on the DM Screen still only cancels drawing.
    await pressEscapeOn(app, 'dm.html')
    await dm.waitForTimeout(300)
    expect(await playerMode(app)).toBe('Fullscreen')

    // Escape on the Player Screen drops it to Windowed.
    await pressEscapeOn(app, 'player.html')
    await expect.poll(() => playerMode(app), { timeout: 20_000 }).toBe('Windowed')
    await playerScreenSettings(dm)
    await expect(settings.getByLabel('Player Display')).toHaveValue('')
    await expect(settings.getByRole('button', { name: 'Hide Player Screen' })).toBeVisible()

    // Picking a monitor in the Player Display dropdown makes it Fullscreen there again.
    await settings.getByLabel('Player Display').selectOption({ label: firstMonitor })
    await expect.poll(() => playerMode(app), { timeout: 20_000 }).toBe('Fullscreen')
  }))

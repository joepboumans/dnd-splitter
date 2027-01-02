import { expect, test, type ElectronApplication } from '@playwright/test'
import { openTableViewSettings } from './dmPanels'
import { browserWindowShowing, tableViewBrowserWindow, showTableViewWindow, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'

/** The Table View Mode as the window manager sees it, or null while it is Hidden. */
const tableViewMode = async (app: ElectronApplication) =>
  (await tableViewBrowserWindow(app)).evaluate((w) => (w ? (w.isFullScreen() ? 'Fullscreen' : 'Windowed') : null))

/** Presses Escape as keyboard input to one window, the way the OS delivers a key press to the window in focus. */
const pressEscapeOn = async (app: ElectronApplication, page: string) =>
  (await browserWindowShowing(app, page)).evaluate((w) => {
    w!.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' })
    w!.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' })
  })

const focusedPage = (app: ElectronApplication) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getFocusedWindow()?.webContents.getURL() ?? '')

test('Escape on a Fullscreen Table View window drops it to Windowed, and the Table Display dropdown puts it back', { tag: '@local' }, () =>
  withApp(async (app, dm) => {
    const png = [...solidPng(140, 140, [60, 90, 60])]
    await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Escape test' }), png)
    await expect.poll(() => focusedPage(app), { timeout: 10_000 }).toContain('dm.html')

    // Show it Fullscreen on the first monitor; the DM View keeps the keyboard.
    const settings = await openTableViewSettings(dm)
    const options = settings.getByLabel('Table Display').locator('option')
    await expect.poll(async () => (await options.allTextContents()).length, { timeout: 10_000 }).toBeGreaterThan(1)
    const firstMonitor = (await options.allTextContents()).find((o) => o !== 'Windowed')!
    await showTableViewWindow(dm, firstMonitor)
    await expect.poll(() => tableViewMode(app), { timeout: 20_000 }).toBe('Fullscreen')
    // Once players see it: it is made some time before (#514).
    await windowFor(app, 'player.html')
    // WSLg's compositor focuses a window going fullscreen whatever the app asks; WSL is a testing setup only (ADR 0007).
    if (!process.env.WSL_DISTRO_NAME) expect(await focusedPage(app)).toContain('dm.html')

    // Escape on the DM View still only cancels drawing.
    await pressEscapeOn(app, 'dm.html')
    await dm.waitForTimeout(300)
    expect(await tableViewMode(app)).toBe('Fullscreen')

    // Escape on the Table View window drops it to Windowed.
    await pressEscapeOn(app, 'player.html')
    await expect.poll(() => tableViewMode(app), { timeout: 20_000 }).toBe('Windowed')
    await openTableViewSettings(dm)
    await expect(settings.getByLabel('Table Display')).toHaveValue('')
    await expect(settings.getByRole('button', { name: 'Hide Table View' })).toBeVisible()

    // Picking a monitor in the Table Display dropdown makes it Fullscreen there again, and the DM View keeps the keyboard then too.
    await (await browserWindowShowing(app, 'dm.html')).evaluate((w) => w!.focus())
    await settings.getByLabel('Table Display').selectOption({ label: firstMonitor })
    await expect.poll(() => tableViewMode(app), { timeout: 20_000 }).toBe('Fullscreen')
    await expect.poll(() => app.windows().filter((w) => w.url().includes('player.html')).length).toBe(1)
    if (!process.env.WSL_DISTRO_NAME) expect(await focusedPage(app)).toContain('dm.html')
  }))

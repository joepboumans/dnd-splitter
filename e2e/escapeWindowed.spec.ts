import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test'
import { solidPng } from './pngFixture'

/** The Player Screen Mode as the window manager sees it, or null while it is Hidden. */
const playerMode = (app: ElectronApplication) =>
  app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.webContents.getURL().includes('player.html'))
    return w ? (w.isFullScreen() ? 'Fullscreen' : 'Windowed') : null
  })

/** Presses Escape as keyboard input to one window, the way the OS delivers a key press to the window in focus. */
const pressEscapeOn = (app: ElectronApplication, page: string) =>
  app.evaluate(({ BrowserWindow }, page) => {
    const contents = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.webContents.getURL().includes(page))!.webContents
    contents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' })
    contents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' })
  }, page)

const focusedPage = (app: ElectronApplication) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getFocusedWindow()?.webContents.getURL() ?? '')

test('Escape on a Fullscreen Player Screen drops it to Windowed, and the Player Display dropdown puts it back', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'dnd-splitter-e2e-'))
  const app = await electron.launch({
    args: [
      '.',
      ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
      ...(process.env.WAYLAND_DISPLAY ? ['--ozone-platform=wayland'] : []),
    ],
    env: { ...process.env, DND_SPLITTER_USER_DATA: userData },
  })
  try {
    await expect.poll(() => app.windows().some((w) => w.url().includes('dm.html')), { timeout: 20_000 }).toBe(true)
    const dm = app.windows().find((w) => w.url().includes('dm.html'))!
    const png = [...solidPng(140, 140, [60, 90, 60])]
    await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Escape test' }), png)
    await expect.poll(() => focusedPage(app), { timeout: 10_000 }).toContain('dm.html')

    // Show it Fullscreen on the first monitor; the DM Screen keeps the keyboard.
    const options = dm.getByLabel('Player Display').locator('option')
    await expect.poll(async () => (await options.allTextContents()).length, { timeout: 10_000 }).toBeGreaterThan(1)
    const firstMonitor = (await options.allTextContents()).find((o) => o !== 'Normal window')!
    await dm.getByRole('button', { name: 'Show Player Screen' }).click()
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
    await expect(dm.getByLabel('Player Display')).toHaveValue('')
    await expect(dm.getByRole('button', { name: 'Hide Player Screen' })).toBeVisible()

    // Picking a monitor in the Player Display dropdown makes it Fullscreen there again.
    await dm.getByLabel('Player Display').selectOption({ label: firstMonitor })
    await expect.poll(() => playerMode(app), { timeout: 20_000 }).toBe('Fullscreen')
  } finally {
    await app.close()
    rmSync(userData, { recursive: true, force: true })
  }
})

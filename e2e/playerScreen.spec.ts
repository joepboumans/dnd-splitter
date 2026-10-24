import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test'
import { solidPng } from './pngFixture'

const hasPlayerScreen = (app: ElectronApplication) => app.windows().some((w) => !w.isClosed() && w.url().includes('player.html'))
// On screen, not just created: on Wayland a window that is never shown still loads its page (#27).
const playerScreenVisible = (app: ElectronApplication) =>
  app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.webContents.getURL().includes('player.html') && w.isVisible()))

test('the DM can show and hide the Player Screen, and its X hides it in Windowed', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'dnd-splitter-e2e-'))
  const app = await electron.launch({
    args: [
      '.',
      ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
      // WSLg's X11 path kills Electron's GPU process; Wayland works there and on regular Wayland desktops.
      ...(process.env.WAYLAND_DISPLAY ? ['--ozone-platform=wayland'] : []),
    ],
    env: { ...process.env, DND_SPLITTER_USER_DATA: userData },
  })
  try {
    await expect.poll(() => app.windows().some((w) => w.url().includes('dm.html')), { timeout: 20_000 }).toBe(true)
    const dm = app.windows().find((w) => w.url().includes('dm.html'))!
    const png = [...solidPng(140, 140, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      await window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Show and hide' })
    }, png)

    const show = dm.getByRole('button', { name: 'Show Player Screen' })
    const hide = dm.getByRole('button', { name: 'Hide Player Screen' })
    const send = dm.getByRole('button', { name: /^Send/ })

    // Show → Hide.
    await show.click()
    await dm.getByRole('button', { name: 'A normal window' }).click()
    await expect.poll(() => hasPlayerScreen(app), { timeout: 20_000 }).toBe(true)
    await expect.poll(() => playerScreenVisible(app), { timeout: 10_000 }).toBe(true)
    await expect(send).toBeEnabled()
    await hide.click()
    await expect.poll(() => hasPlayerScreen(app)).toBe(false)
    await expect(show).toBeVisible()
    await expect(send).toBeDisabled()

    // Show goes through the picker again; then the Windowed X hides the Player Screen instead of being blocked.
    await show.click()
    await dm.getByRole('button', { name: 'A normal window' }).click()
    await expect.poll(() => hasPlayerScreen(app), { timeout: 20_000 }).toBe(true)
    const windowed = await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('player.html'))!
      return { minimizable: w.isMinimizable(), maximizable: w.isMaximizable(), resizable: w.isResizable(), movable: w.isMovable() }
    })
    expect(windowed).toEqual({ minimizable: true, maximizable: true, resizable: true, movable: true })
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()
        .find((w) => w.webContents.getURL().includes('player.html'))
        ?.close()
    })
    await expect.poll(() => hasPlayerScreen(app)).toBe(false)
    await expect(show).toBeVisible()
    await expect(send).toBeDisabled()
  } finally {
    await app.close()
    rmSync(userData, { recursive: true, force: true })
  }
})

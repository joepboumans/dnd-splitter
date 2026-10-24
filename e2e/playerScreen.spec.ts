import { expect, test, type ElectronApplication } from '@playwright/test'
import { playerBrowserWindow, playerScreenSettings, withApp } from './electronApp'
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

    // Show and Hide live in the Player Screen dialog, which closes while the monitor picker asks where to show it.
    const show = async () => (await playerScreenSettings(dm)).getByRole('button', { name: 'Show Player Screen' })
    const hide = async () => (await playerScreenSettings(dm)).getByRole('button', { name: 'Hide Player Screen' })
    const send = dm.getByRole('button', { name: /^Send/ })

    // Show → Hide.
    await (await show()).click()
    await dm.getByRole('button', { name: 'A normal window' }).click()
    await expect.poll(() => hasPlayerScreen(app), { timeout: 20_000 }).toBe(true)
    await expect.poll(() => playerScreenVisible(app), { timeout: 10_000 }).toBe(true)
    await expect(send).toBeEnabled()
    await (await hide()).click()
    await expect.poll(() => hasPlayerScreen(app)).toBe(false)
    await expect(await show()).toBeVisible()
    await expect(send).toBeDisabled()

    // Show goes through the picker again; then the Windowed X hides the Player Screen instead of being blocked.
    await (await show()).click()
    await dm.getByRole('button', { name: 'A normal window' }).click()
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

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test, type Page } from '@playwright/test'
import { currentElectronDisplaySetup } from '../src/shared/electronDisplay.mjs'
import { solidPng } from './pngFixture'

test('a reveal on the DM Screen reaches the Player Screen only after Send', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'dnd-splitter-e2e-'))
  // The same display backend as `npm start`: Wayland on WSL, XWayland on native Linux Wayland desktops.
  const display = currentElectronDisplaySetup()
  const app = await electron.launch({
    args: ['.', ...(process.platform === 'linux' ? ['--no-sandbox'] : []), ...display.args],
    env: { ...process.env, ...display.env, DND_SPLITTER_USER_DATA: userData },
  })
  try {
    const windowFor = async (page: string): Promise<Page> => {
      await expect.poll(() => app.windows().map((w) => w.url()).some((u) => u.includes(page)), { timeout: 20_000 }).toBe(true)
      return app.windows().find((w) => w.url().includes(page))!
    }
    const dm = await windowFor('dm.html')

    // Set up a Project through the DM Screen's command channel (the file dialogs can't be driven here).
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Smoke test' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      await api.dispatch({ type: 'addArea', name: 'Entrance hall', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 280, y: 210 } }] })
    }, png)

    // The Player Screen stays closed while the DM preps, until they show it; Send needs it shown.
    const send = dm.getByRole('button', { name: /^Send/ })
    expect(app.windows().some((w) => w.url().includes('player.html'))).toBe(false)
    await expect(send).toBeDisabled()
    await dm.getByRole('button', { name: 'Show Player Screen' }).click()
    await dm.getByRole('button', { name: 'A normal window' }).click()
    const player = await windowFor('player.html')

    // Black until the first Send.
    const playerModel = () => player.evaluate(() => window.__playerModel)
    await expect.poll(playerModel).toBeNull()
    // Before the first Send the Map and its one Area are unsent.
    await expect(send).toHaveText('Send 2 changes')
    await expect(send).toBeEnabled()
    await send.click()
    const playerArea = () => player.evaluate(() => window.__playerModel?.areas[0]?.fogged ?? null)
    await expect.poll(playerArea).toBe(true)
    await expect.poll(() => player.evaluate(() => window.__playerModel?.map?.width)).toBe(700)

    // A reveal is an Unsent Change: players see it only after Send.
    await dm.getByRole('button', { name: 'Reveal Entrance hall' }).click()
    await expect(dm.getByRole('button', { name: 'Hide Entrance hall' })).toBeVisible()
    await expect(send).toHaveText('Send 1 change')
    await expect(dm.locator('.list li', { hasText: 'Entrance hall' }).getByText('unsent')).toBeVisible()
    // Give a would-be live update time to arrive before checking it did not.
    await player.waitForTimeout(500)
    expect(await playerArea()).toBe(true)

    await send.click()
    await expect.poll(playerArea).toBe(false)
    await expect(dm.getByRole('button', { name: 'Nothing to send' })).toBeDisabled()

    // Revert asks first, then puts the DM Screen back to what players see; Undo brings the change back.
    const revert = dm.getByRole('button', { name: 'Revert' })
    await expect(revert).toBeDisabled()
    await dm.getByRole('button', { name: 'Hide Entrance hall' }).click()
    await expect(send).toHaveText('Send 1 change')
    dm.once('dialog', (d) => d.dismiss())
    await revert.click()
    await expect(send).toHaveText('Send 1 change')
    dm.once('dialog', (d) => d.accept())
    await revert.click()
    await expect(dm.getByRole('button', { name: 'Hide Entrance hall' })).toBeVisible()
    await expect(dm.getByRole('button', { name: 'Nothing to send' })).toBeDisabled()
    await dm.getByRole('button', { name: 'Undo' }).click()
    await expect(dm.getByRole('button', { name: 'Reveal Entrance hall' })).toBeVisible()
    await expect(send).toHaveText('Send 1 change')
  } finally {
    await app.close()
    rmSync(userData, { recursive: true, force: true })
  }
})

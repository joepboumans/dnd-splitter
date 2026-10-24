import { expect, test } from '@playwright/test'
import { playerScreenSettings, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('a reveal on the DM Screen reaches the Player Screen only after Send', () =>
  withApp(async (app, dm) => {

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
    await (await playerScreenSettings(dm)).getByRole('button', { name: 'Show Player Screen' }).click()
    await dm.getByRole('button', { name: 'A normal window' }).click()
    const player = await windowFor(app, 'player.html')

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

    // In the Select tool a single click on an Area only selects it; a double-click reveals it.
    // Map point (140, 105) is inside the Entrance hall; the Map is fitted to the view at 95%.
    const hall = await dm.evaluate(() => {
      const canvas = document.querySelector('.map-host canvas')!.getBoundingClientRect()
      const zoom = Math.min(canvas.width / 700, canvas.height / 700) * 0.95
      return { x: (canvas.width - 700 * zoom) / 2 + 140 * zoom, y: (canvas.height - 700 * zoom) / 2 + 105 * zoom }
    })
    const canvas = dm.locator('.map-host canvas')
    const selectedArea = dm.getByRole('region', { name: 'Selected Area' })
    await canvas.click({ position: hall })
    await expect(selectedArea.getByRole('heading', { name: 'Entrance hall' })).toBeVisible()
    await expect(dm.getByRole('button', { name: 'Reveal Entrance hall' })).toBeVisible()
    await expect(dm.getByRole('button', { name: 'Nothing to send' })).toBeDisabled()

    // A reveal is an Unsent Change: players see it only after Send.
    await canvas.dblclick({ position: hall })
    await expect(dm.getByRole('button', { name: 'Hide Entrance hall' })).toBeVisible()
    await expect(selectedArea.getByRole('heading', { name: 'Entrance hall' })).toBeVisible()
    await expect(send).toHaveText('Send 1 change')
    await expect(selectedArea.getByText('unsent')).toBeVisible()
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
  }))

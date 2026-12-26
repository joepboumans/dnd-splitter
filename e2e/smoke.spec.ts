import { expect, test } from '@playwright/test'
import { selectedArea } from './dmPanels'
import { mapFit, showTableViewWindow, unsent, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('a reveal on the DM View reaches the Table View window only after Send', { tag: '@core' }, () =>
  withApp(async (app, dm) => {

    // Set up a Project through the DM View's command channel (the file dialogs can't be driven here).
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Smoke test' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      await api.dispatch({ type: 'addArea', name: 'Entrance hall', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 280, y: 210 } }] })
    }, png)

    // The Table View window stays closed while the DM preps, until they show it; Send needs it shown.
    const send = dm.getByRole('button', { name: /^Send/ })
    expect(app.windows().some((w) => w.url().includes('player.html'))).toBe(false)
    await expect(send).toHaveCount(0)
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')

    // Black until the first Send.
    const playerModel = () => player.evaluate(() => window.__playerModel)
    await expect.poll(playerModel).toBeNull()
    // Before the first Send the Map and its one Area are unsent.
    await expect(unsent(dm)).toHaveText('2 Unsent Changes')
    await expect(send).toBeEnabled()
    await send.click()
    const playerArea = () => player.evaluate(() => window.__playerModel?.areas[0]?.fogged ?? null)
    await expect.poll(playerArea).toBe(true)
    await expect.poll(() => player.evaluate(() => window.__playerModel?.map?.width)).toBe(700)

    // In the Select tool a single click on an Area only selects it; a double-click reveals it.
    // Map point (140, 105) is inside the Entrance hall; the Map is fitted to the view at 95%.
    const hall = (await mapFit(dm)).onCanvas(140, 105)
    const canvas = dm.locator('.map-host canvas')
    await canvas.click({ position: hall })
    await expect(selectedArea(dm).getByRole('heading', { name: 'Entrance hall' })).toBeVisible()
    await expect(selectedArea(dm).getByRole('button', { name: 'Reveal Entrance hall' })).toBeVisible()
    await expect(unsent(dm)).toHaveText('Players see everything')

    // A reveal is an Unsent Change: players see it only after Send.
    await canvas.dblclick({ position: hall })
    await expect(selectedArea(dm).getByRole('button', { name: 'Hide Entrance hall' })).toBeVisible()
    await expect(selectedArea(dm).getByRole('heading', { name: 'Entrance hall' })).toBeVisible()
    await expect(unsent(dm)).toHaveText('1 Unsent Change')
    await expect(selectedArea(dm).getByText('unsent')).toBeVisible()
    // Give a would-be live update time to arrive before checking it did not.
    await player.waitForTimeout(500)
    expect(await playerArea()).toBe(true)

    await send.click()
    await expect.poll(playerArea).toBe(false)
    await expect(unsent(dm)).toHaveText('Players see everything')

    // Revert asks first, then puts the DM View back to what players see; Undo brings the change back. With nothing to
    // Revert the Send box is a pill without it.
    const revert = dm.getByRole('button', { name: 'Revert' })
    await expect(revert).toHaveCount(0)
    await selectedArea(dm).getByRole('button', { name: 'Hide Entrance hall' }).click()
    await expect(unsent(dm)).toHaveText('1 Unsent Change')
    // The question is an in-app dialog (#139): Cancel and Esc keep the change, Revert reverts it.
    const ask = dm.getByRole('alertdialog')
    await revert.click()
    await expect(ask).toContainText('Revert 1 Unsent Change so your screen matches what players see?')
    await expect(ask.getByRole('button', { name: 'Revert' })).toBeFocused()
    await ask.getByRole('button', { name: 'Cancel' }).click()
    await expect(ask).toHaveCount(0)
    await expect(revert).toBeFocused()
    await expect(unsent(dm)).toHaveText('1 Unsent Change')
    await revert.click()
    await dm.keyboard.press('Escape')
    await expect(ask).toHaveCount(0)
    await expect(unsent(dm)).toHaveText('1 Unsent Change')
    // Tab stays inside the dialog, and Enter on Cancel cancels.
    await revert.click()
    await dm.keyboard.press('Tab')
    await expect(ask.getByRole('button', { name: 'Cancel' })).toBeFocused()
    await dm.keyboard.press('Tab')
    await expect(ask.getByRole('button', { name: 'Revert' })).toBeFocused()
    await dm.keyboard.press('Shift+Tab')
    await expect(ask.getByRole('button', { name: 'Cancel' })).toBeFocused()
    await dm.keyboard.press('Enter')
    await expect(ask).toHaveCount(0)
    await expect(unsent(dm)).toHaveText('1 Unsent Change')
    await revert.click()
    await ask.getByRole('button', { name: 'Revert' }).click()
    await expect(selectedArea(dm).getByRole('button', { name: 'Hide Entrance hall' })).toBeVisible()
    await expect(unsent(dm)).toHaveText('Players see everything')
    await dm.getByRole('button', { name: 'Undo' }).click()
    await expect(selectedArea(dm).getByRole('button', { name: 'Reveal Entrance hall' })).toBeVisible()
    await expect(unsent(dm)).toHaveText('1 Unsent Change')
  }))

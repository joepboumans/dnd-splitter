import { expect, test, type Page } from '@playwright/test'
import { selectedDetails } from './dmPanels'
import { openNarrowCombatTracker, withApp } from './electronApp'
import { solidPng } from './pngFixture'

/** A Map with two Goblins; returns a way to open one in the Detail window and the Detail window itself. */
async function twoGoblins(dm: Page) {
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  const tracker = await openNarrowCombatTracker(dm)
  const png = [...solidPng(700, 700, [60, 90, 60])]
  await dm.evaluate(async (bytes) => {
    const api = window.dndSplitter
    const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.' } as const
    await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Cave' })
    await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
    await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 105, y: 105 } })
    await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 245, y: 105 } })
  }, png)
  const tokens = tracker.getByRole('list', { name: 'Tokens and PCs' })
  const row = (name: string) => tokens.getByRole('listitem', { name, exact: true })
  await expect(row('Goblin 2')).toBeVisible()
  const detail = selectedDetails(dm)
  return { row, detail, open: (name: string) => row(name).locator('.row-name').click() }
}

test('Ctrl+Z in a text field undoes only that field, then falls through to the Project undo, and never moves focus (#139)', () =>
  withApp(async (_app, dm) => {
    const { row, detail, open } = await twoGoblins(dm)
    const name = detail.getByRole('textbox', { name: 'Token name' })

    // Field A: Goblin 1's name. Switching to Goblin 2 commits it.
    await open('Goblin 1')
    await name.click()
    await name.press('End')
    await dm.keyboard.type('x')
    await open('Goblin 2')
    await expect(row('Goblin 1x')).toBeVisible()

    // Field B: Goblin 2's name. Ctrl+Z steps back through its own typing only.
    await name.click()
    await name.press('End')
    await dm.keyboard.type('yz')
    await expect(name).toHaveValue('Goblin 2yz')
    await dm.keyboard.press('Control+z')
    await expect(name).toHaveValue('Goblin 2y')
    await expect(name).toBeFocused()
    await dm.keyboard.press('Control+Shift+z')
    await expect(name).toHaveValue('Goblin 2yz')
    await dm.keyboard.press('Control+z')
    await dm.keyboard.press('Control+z')
    await expect(name).toHaveValue('Goblin 2')
    await expect(row('Goblin 1x')).toBeVisible()

    // Back at its entry value: the next Ctrl+Z is the Project undo, taking back Goblin 1's rename.
    await dm.keyboard.press('Control+z')
    await expect(row('Goblin 1')).toBeVisible()
    await expect(name).toHaveValue('Goblin 2')
    await expect(name).toBeFocused()
  }))

test('renaming a Token with Enter keeps the field focused, so typing carries on (#139)', () =>
  withApp(async (_app, dm) => {
    const { row, detail, open } = await twoGoblins(dm)
    await open('Goblin 1')
    const name = detail.getByRole('textbox', { name: 'Token name' })
    await name.fill('Grik')
    await name.press('Enter')
    await expect(row('Grik')).toBeVisible()
    await expect(name).toBeFocused()
    await dm.keyboard.type(' the Bold')
    await expect(name).toHaveValue('Grik the Bold')
    await name.press('Tab')
    await expect(row('Grik the Bold')).toBeVisible()
  }))

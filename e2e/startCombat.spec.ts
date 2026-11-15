import { expect, test } from '@playwright/test'
import { withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('the Start combat screen: untick, type a PC initiative with Tab, Group, Begin; Add to combat; a placed Token joins as new', () =>
  withApp(async (_app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      // No Area is revealed: players see none of these, and they take part all the same.
      for (const x of [105, 245, 385]) await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x, y: 105 } })
      await api.dispatch({ type: 'addPc', name: 'Aria' })
    }, png)
    const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
    await tracker.getByRole('button', { name: 'Start combat' }).click()

    const screen = dm.getByRole('dialog', { name: 'Start combat' })
    const rows = screen.getByRole('list', { name: 'Combatants' })
    await expect(rows.getByRole('checkbox')).toHaveCount(4)
    for (const box of await rows.getByRole('checkbox').all()) await expect(box).toBeChecked()
    // Monsters come pre-rolled (1-20 + 2); the PC's box is empty.
    expect(Number(await screen.getByRole('textbox', { name: 'Initiative of Goblin 1' }).inputValue())).toBeGreaterThanOrEqual(3)
    await expect(screen.getByRole('textbox', { name: 'Initiative of Aria' })).toHaveValue('')

    // Goblin 3 sits this one out; Tab from Goblin 2's box skips its disabled one to Aria's.
    await screen.getByRole('checkbox', { name: 'Goblin 3 takes part' }).uncheck()
    await screen.getByRole('textbox', { name: 'Initiative of Goblin 2' }).focus()
    await dm.keyboard.press('Tab')
    await expect(screen.getByRole('textbox', { name: 'Initiative of Aria' })).toBeFocused()
    await dm.keyboard.type('30')

    // Ctrl-click two names and G: one Group, one initiative box.
    await rows.getByRole('listitem', { name: 'Goblin 1', exact: true }).locator('.row-name').click()
    await rows.getByRole('listitem', { name: 'Goblin 2', exact: true }).locator('.row-name').click({ modifiers: ['Control'] })
    await dm.keyboard.press('g')
    await expect(rows.getByRole('listitem', { name: 'Group Goblins' })).toBeVisible()
    await expect(screen.getByRole('textbox', { name: 'Initiative of Goblin 1' })).toHaveCount(0)
    await screen.getByRole('textbox', { name: 'Initiative of Goblins' }).fill('12')

    await screen.getByRole('button', { name: 'Begin' }).click()
    await expect(screen).toHaveCount(0)

    // Round 1: Aria (30), then the Group (12); Goblin 3 waits under Not in combat.
    const turnOrder = tracker.getByRole('list', { name: 'Turn order' })
    await expect(tracker.getByText('Round 1')).toBeVisible()
    const names = () => turnOrder.getByRole('listitem').evaluateAll((items) => items.map((i) => i.getAttribute('aria-label')))
    expect(await names()).toEqual(['Aria', 'Group Goblins', 'Goblin 1', 'Goblin 2'])
    await tracker.getByText('Not in combat (1)').click()
    await tracker.getByRole('list', { name: 'Not in combat' }).getByRole('button', { name: 'Add to combat' }).click()
    await expect(turnOrder.getByRole('listitem', { name: 'Goblin 3', exact: true })).toBeVisible()

    // A Token placed during Combat joins at once, marked new until the DM changes it.
    await dm.evaluate(async () => {
      const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
      await window.dndSplitter.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 525, y: 105 } })
    })
    const goblin4 = turnOrder.getByRole('listitem', { name: 'Goblin 4', exact: true })
    await expect(goblin4.getByText('new', { exact: true })).toBeVisible()
    await goblin4.getByRole('textbox', { name: 'Damage or heal Goblin 4' }).fill('-1')
    await goblin4.getByRole('textbox', { name: 'Damage or heal Goblin 4' }).press('Enter')
    await expect(goblin4.getByText('new', { exact: true })).toHaveCount(0)
  }))

test('with the Combat Tracker closed, Start combat is in the toolbar and Begin opens the tracker; Undo of End combat leaves it closed', () =>
  withApp(async (_app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 105, y: 105 } })
    }, png)
    const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
    const toolbarStart = dm.locator('header.toolbar').getByRole('button', { name: 'Start combat' })
    await expect(toolbarStart).toHaveCount(0)
    await tracker.getByRole('button', { name: 'Close the Combat Tracker' }).click()
    await expect(tracker).toHaveCount(0)

    await toolbarStart.click()
    await dm.getByRole('dialog', { name: 'Start combat' }).getByRole('button', { name: 'Begin' }).click()
    await expect(tracker.getByText('Round 1')).toBeVisible()
    await expect(toolbarStart).toHaveCount(0)

    dm.once('dialog', (d) => void d.accept())
    await tracker.getByRole('button', { name: 'End combat' }).click()
    await expect(tracker.getByText('Round 1')).toHaveCount(0)
    await tracker.getByRole('button', { name: 'Close the Combat Tracker' }).click()
    await dm.getByRole('button', { name: 'Undo' }).click()
    // Combat is back, but only Start combat reopens the tracker.
    await expect(dm.getByRole('button', { name: 'Redo' })).toBeEnabled()
    await expect(toolbarStart).toHaveCount(0)
    await expect(tracker).toHaveCount(0)
  }))

import { expect, test } from '@playwright/test'
import { selectedDetails } from './dmPanels'
import { withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('adding a PC during Combat: Add PC with an initiative lands in place; Add to combat puts the cursor in its initiative box (#271)', () =>
  withApp(async (_app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      const g1 = await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 105, y: 105 } })
      const g2 = await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 245, y: 105 } })
      await api.dispatch({ type: 'addPc', name: 'Cora' })
      if (g1.ok && g2.ok) {
        const [a, b] = [g1.result.createdId!, g2.result.createdId!]
        await api.dispatch({ type: 'startCombat', tokenIds: [a, b], pcIds: [], initiatives: { [a]: 15, [b]: 5 } })
      }
    }, png)
    const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
    const turnOrder = tracker.getByRole('list', { name: 'Turn order' })
    const order = () => turnOrder.getByRole('listitem').evaluateAll((items) => items.map((i) => i.getAttribute('aria-label')))
    await expect(tracker.getByText('Round 1')).toBeVisible()
    expect(await order()).toEqual(['Goblin 1', 'Goblin 2'])

    // Name, Enter, initiative, Enter: Bram lands between the Goblins; Goblin 1 keeps the turn.
    await tracker.getByTitle('Add a PC to the Project; during Combat they join it').click()
    await tracker.getByRole('textbox', { name: 'New PC name' }).fill('Bram')
    await tracker.getByRole('textbox', { name: 'New PC name' }).press('Enter')
    await expect(tracker.getByRole('spinbutton', { name: 'New PC initiative' })).toBeFocused()
    await dm.keyboard.type('10')
    await dm.keyboard.press('Enter')
    await expect(turnOrder.getByRole('listitem', { name: 'Bram', exact: true })).toBeVisible()
    expect(await order()).toEqual(['Goblin 1', 'Bram', 'Goblin 2'])
    await expect(turnOrder.getByRole('listitem', { name: 'Goblin 1', exact: true })).toHaveAttribute('aria-current', 'step')

    // Add to combat on Cora, a PC already in the Project: she joins last and the cursor is in her initiative box.
    await tracker.getByText('Not in combat (1)').click()
    await tracker.getByRole('list', { name: 'Not in combat' }).getByRole('button', { name: 'Add to combat' }).click()
    const coraInit = selectedDetails(dm).getByRole('spinbutton', { name: 'Initiative of Cora' })
    await expect(coraInit).toBeFocused()
    await expect(coraInit).toHaveClass(/missing/)
    expect(await order()).toEqual(['Goblin 1', 'Bram', 'Goblin 2', 'Cora'])
    await dm.keyboard.type('12')
    await dm.keyboard.press('Enter')
    await expect.poll(order).toEqual(['Goblin 1', 'Cora', 'Bram', 'Goblin 2'])
  }))

import { expect, test } from '@playwright/test'
import { withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('the Start combat screen: sorted by initiative, untick, type a PC initiative with Tab, Add PC, Group, Begin; Add to combat; a placed Token joins as new', () =>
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
    await expect(rows.getByRole('button', { name: /takes part$/ })).toHaveCount(4)
    for (const toggle of await rows.getByRole('button', { name: /takes part$/ }).all()) await expect(toggle).toHaveAttribute('aria-pressed', 'true')
    // Monsters come pre-rolled (1-20 + 2); the PC's box is empty.
    expect(Number(await screen.getByRole('textbox', { name: 'Initiative of Goblin 1' }).inputValue())).toBeGreaterThanOrEqual(3)
    // The PC's box is empty and marked; Begin still works and says so.
    await expect(screen.getByRole('textbox', { name: 'Initiative of Aria' })).toHaveValue('')
    await expect(screen.getByRole('textbox', { name: 'Initiative of Aria' })).toHaveAttribute('aria-invalid', 'true')
    await expect(screen.getByRole('button', { name: 'Begin (1 PC without initiative)' })).toBeVisible()

    // A typed initiative moves its row once the DM leaves the box (Enter here), highest first.
    const names = () => rows.getByRole('listitem').evaluateAll((items) => items.flatMap((i) => (i.getAttribute('aria-label') ? [i.getAttribute('aria-label')] : [])))
    for (const [name, initiative] of [['Goblin 1', '5'], ['Goblin 2', '4'], ['Goblin 3', '3']]) {
      await screen.getByRole('textbox', { name: `Initiative of ${name}` }).fill(initiative)
      await screen.getByRole('textbox', { name: `Initiative of ${name}` }).press('Enter')
    }
    expect(await names()).toEqual(['Goblin 1', 'Goblin 2', 'Goblin 3', 'Aria'])

    // Goblin 3 sits this one out; Tab from Goblin 2's box skips its disabled one to Aria's.
    await screen.getByRole('button', { name: 'Goblin 3 takes part' }).click()
    await expect(screen.getByRole('button', { name: 'Goblin 3 takes part' })).toHaveAttribute('aria-pressed', 'false')
    await screen.getByRole('textbox', { name: 'Initiative of Goblin 2' }).focus()
    await dm.keyboard.press('Tab')
    await expect(screen.getByRole('textbox', { name: 'Initiative of Aria' })).toBeFocused()
    await dm.keyboard.type('30')
    await dm.keyboard.press('Tab')
    expect(await names()).toEqual(['Aria', 'Goblin 1', 'Goblin 2', 'Goblin 3'])
    await expect(screen.getByRole('button', { name: 'Begin', exact: true })).toBeVisible()

    // Add PC at the bottom: the PC joins ticked, at the bottom, its box focused.
    await screen.getByRole('textbox', { name: 'New PC name' }).fill('Bram')
    await screen.getByRole('button', { name: 'Add PC' }).click()
    await expect(screen.getByRole('textbox', { name: 'Initiative of Bram' })).toBeFocused()
    await expect(screen.getByRole('button', { name: 'Bram takes part' })).toHaveAttribute('aria-pressed', 'true')
    expect(await names()).toEqual(['Aria', 'Goblin 1', 'Goblin 2', 'Goblin 3', 'Bram'])

    // Ctrl-click two names and G: one Group, one initiative box.
    await rows.getByRole('listitem', { name: 'Goblin 1', exact: true }).locator('.row-name').click()
    await rows.getByRole('listitem', { name: 'Goblin 2', exact: true }).locator('.row-name').click({ modifiers: ['Control'] })
    await dm.keyboard.press('g')
    await expect(rows.getByRole('listitem', { name: 'Group Goblins' })).toBeVisible()
    await expect(screen.getByRole('textbox', { name: 'Initiative of Goblin 1' })).toHaveCount(0)
    await screen.getByRole('textbox', { name: 'Initiative of Goblins' }).fill('12')

    await screen.getByRole('button', { name: 'Begin (1 PC without initiative)' }).click()
    await expect(screen).toHaveCount(0)

    // Round 1: Aria (30), then the Group (12), then Bram with none yet; Goblin 3 waits under Not in combat.
    const turnOrder = tracker.getByRole('list', { name: 'Turn order' })
    await expect(tracker.getByText('Round 1')).toBeVisible()
    const order = () => turnOrder.getByRole('listitem').evaluateAll((items) => items.map((i) => i.getAttribute('aria-label')))
    expect(await order()).toEqual(['Aria', 'Group Goblins', 'Goblin 1', 'Goblin 2', 'Bram'])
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

test('with the Combat Tracker closed, the Tool Rail\'s Combat Tracker button and T reopen it for Start combat; Undo of End combat leaves it closed', () =>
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
    const trackerButton = dm.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Combat Tracker', exact: true })
    // Start combat lives only in the tracker's header (ADR-0033).
    await expect(dm.getByRole('button', { name: 'Start combat' })).toHaveCount(1)
    await expect(trackerButton).toHaveAttribute('aria-pressed', 'true')
    await trackerButton.click()
    await expect(tracker).toHaveCount(0)
    await expect(trackerButton).toHaveAttribute('aria-pressed', 'false')
    await dm.keyboard.press('t')
    await expect(tracker).toBeVisible()
    await dm.keyboard.press('t')
    await expect(tracker).toHaveCount(0)

    await trackerButton.click()
    await tracker.getByRole('button', { name: 'Start combat' }).click()
    await dm.getByRole('dialog', { name: 'Start combat' }).getByRole('button', { name: 'Begin' }).click()
    await expect(tracker.getByText('Round 1')).toBeVisible()

    await tracker.getByRole('button', { name: 'End combat' }).click()
    await dm.getByRole('alertdialog').getByRole('button', { name: 'End combat' }).click()
    await expect(tracker.getByText('Round 1')).toHaveCount(0)
    await tracker.getByRole('button', { name: 'Close the Combat Tracker' }).click()
    await dm.getByRole('button', { name: 'Undo' }).click()
    // Combat is back, but the tracker stays closed until the DM opens it.
    await expect(dm.getByRole('button', { name: 'Redo' })).toBeEnabled()
    await expect(tracker).toHaveCount(0)
    await trackerButton.click()
    await expect(tracker.getByText('Round 1')).toBeVisible()
  }))

test('dragging rows by their grip on the Start combat screen and in the tracker keeps initiatives, and Begin keeps the order', () =>
  withApp(async (_app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      for (const x of [105, 245]) await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x, y: 105 } })
      await api.dispatch({ type: 'addPc', name: 'Aria' })
    }, png)
    const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
    await tracker.getByRole('button', { name: 'Start combat' }).click()
    const screen = dm.getByRole('dialog', { name: 'Start combat' })
    const rows = screen.getByRole('list', { name: 'Combatants' })
    const names = () => rows.getByRole('listitem').evaluateAll((items) => items.flatMap((i) => (i.getAttribute('aria-label') ? [i.getAttribute('aria-label')] : [])))
    for (const [name, initiative] of [['Goblin 1', '15'], ['Goblin 2', '10'], ['Aria', '5']]) {
      await screen.getByRole('textbox', { name: `Initiative of ${name}` }).fill(initiative)
      await screen.getByRole('textbox', { name: `Initiative of ${name}` }).press('Enter')
    }
    expect(await names()).toEqual(['Goblin 1', 'Goblin 2', 'Aria'])

    // Aria dragged by her grip to the top: only the order changes.
    await rows.getByRole('button', { name: 'Drag Aria' }).dragTo(rows.getByRole('listitem', { name: 'Goblin 1', exact: true }))
    expect(await names()).toEqual(['Aria', 'Goblin 1', 'Goblin 2'])
    await expect(screen.getByRole('textbox', { name: 'Initiative of Aria' })).toHaveValue('5')

    // Tabbing through the boxes, or clicking in and out of one, changes no initiative, so the dragged order stays.
    await screen.getByRole('textbox', { name: 'Initiative of Aria' }).click()
    await dm.keyboard.press('Tab')
    await dm.keyboard.press('Tab')
    await dm.keyboard.press('Enter')
    expect(await names()).toEqual(['Aria', 'Goblin 1', 'Goblin 2'])

    // Begin keeps the order on the screen, though Aria's 5 is the lowest.
    await screen.getByRole('button', { name: 'Begin', exact: true }).click()
    const turnOrder = tracker.getByRole('list', { name: 'Turn order' })
    const order = () => turnOrder.getByRole('listitem').evaluateAll((items) => items.map((i) => i.getAttribute('aria-label')))
    await expect.poll(order).toEqual(['Aria', 'Goblin 1', 'Goblin 2'])

    // In the tracker too: Goblin 2 dragged above Goblin 1 keeps its 10.
    await turnOrder.getByRole('button', { name: 'Drag Goblin 2' }).dragTo(turnOrder.getByRole('listitem', { name: 'Goblin 1', exact: true }))
    await expect.poll(order).toEqual(['Aria', 'Goblin 2', 'Goblin 1'])
    await expect(turnOrder.getByRole('listitem', { name: 'Goblin 2', exact: true }).locator('.row-init')).toHaveText('10')
  }))

import { expect, test } from '@playwright/test'
import { startCombat, withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('the Combat Tracker runs a Combat: Start, N moves the turn without opening the detail window, damage, Undo, Esc', () =>
  withApp(async (_app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 }, savingThrows: { dex: 4 } } as const
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
      if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
      await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 105, y: 105 } })
      await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 245, y: 105 } })
    }, png)
    const sidebar = dm.locator('.sidebar')

    // The Combat Tracker opened by itself when the first Token was placed, and lists every Token outside Combat too.
    const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
    await expect(tracker.getByRole('list', { name: 'Tokens and PCs' }).getByRole('listitem', { name: 'Goblin 1', exact: true })).toBeVisible()
    await expect(sidebar.getByRole('region', { name: 'Tokens' })).toHaveCount(0)

    // A PC kept in the Project joins every Combat, with no initiative until the DM types one.
    await tracker.getByTitle('Add a PC to the Project; during Combat they join it').click()
    await tracker.getByRole('textbox', { name: 'New PC name' }).fill('Aria')
    await tracker.getByRole('textbox', { name: 'New PC name' }).press('Enter')
    await startCombat(dm)

    // During Combat the rows are the turn order.
    const turnOrder = tracker.getByRole('list', { name: 'Turn order' })
    const panel = dm.getByRole('region', { name: 'Detail window' })
    const pick = (name: string) => turnOrder.getByRole('listitem', { name, exact: true }).locator('.row-name').click()
    await expect(tracker.getByText('Round 1')).toBeVisible()
    await expect(turnOrder.getByRole('listitem')).toHaveCount(3)
    await expect(sidebar.getByRole('list', { name: 'Turn order' })).toHaveCount(0)

    // A row opens its detail window, where the initiative is typed.
    await pick('Aria')
    await panel.getByRole('spinbutton', { name: 'Initiative of Aria' }).fill('30')
    await panel.getByRole('spinbutton', { name: 'Initiative of Aria' }).press('Enter')
    await expect(turnOrder.getByRole('listitem').first()).toHaveAccessibleName('Aria')

    // Aria now goes first, but the turn stays with whoever had it. N moves it on: the Turn banner shows the new active
    // Combatant, and the detail window keeps showing what was selected.
    const activeName = () => turnOrder.locator('[aria-current="step"]').getAttribute('aria-label')
    const first = await activeName()
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    await dm.keyboard.press('n')
    await expect.poll(activeName).not.toBe(first)
    const who = dm.getByRole('region', { name: 'Turn banner' }).getByRole('region', { name: 'Whose turn' })
    await expect(who).toContainText((await activeName())!)
    await expect(panel.getByRole('heading', { level: 2 })).toContainText('Aria')

    // -5 in the HP box damages, and the row shows it; Ctrl+Z undoes it.
    const goblin1 = turnOrder.getByRole('listitem', { name: 'Goblin 1', exact: true })
    await pick('Goblin 1')
    await panel.getByRole('textbox', { name: 'Damage or heal Goblin 1' }).fill('-5')
    await panel.getByRole('textbox', { name: 'Damage or heal Goblin 1' }).press('Enter')
    await expect(goblin1.getByText('2/7')).toBeVisible()
    await expect(panel.getByRole('button', { name: 'Hide the Health Description of Goblin 1' })).toHaveText(/Bloodied/)
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    await dm.keyboard.press('Control+z')
    await expect(goblin1.getByText('7/7')).toBeVisible()

    // The row has the AC and the saves; the detail window has them and the Stat Block below the controls.
    await expect(goblin1.getByText('AC 15')).toBeVisible()
    await expect(goblin1.getByLabel('Saving throws')).toHaveText('Str −1 · Dex +4 · Con +0 · Int +0 · Wis −1 · Cha −1')
    await expect(panel.getByLabel('Saving throws')).toHaveText('Str −1 · Dex +4 · Con +0 · Int +0 · Wis −1 · Cha −1')
    await expect(panel.getByRole('article', { name: 'Goblin Stat Block' })).toBeVisible()
    if (process.env.COMBAT_SCREENSHOT) await dm.screenshot({ path: process.env.COMBAT_SCREENSHOT })

    // Esc closes the detail window.
    await dm.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)
    await expect(sidebar.getByRole('region', { name: 'Areas' })).toBeVisible()

    await dm.on('dialog', (d) => d.accept())
    await tracker.getByRole('button', { name: 'End combat' }).click()
    await expect(tracker.getByRole('button', { name: 'Start combat' })).toBeVisible()

    // Outside Combat HP still changes from the row's HP box: a plain number damages, +N heals.
    const goblin2Box = tracker.getByRole('textbox', { name: 'Damage or heal Goblin 2' })
    await goblin2Box.fill('3')
    await goblin2Box.press('Enter')
    await expect(tracker.getByRole('listitem', { name: 'Goblin 2', exact: true }).getByText('4/7')).toBeVisible()
    await goblin2Box.fill('+2')
    await goblin2Box.press('Enter')
    await expect(tracker.getByRole('listitem', { name: 'Goblin 2', exact: true }).getByText('6/7')).toBeVisible()

    // The close button and T close and open it; once closed it stays closed.
    await tracker.getByRole('button', { name: 'Close the Combat Tracker' }).click()
    await expect(tracker).toHaveCount(0)
    await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'addPc', name: 'Bo' }))
    await expect(tracker).toHaveCount(0)
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    await dm.keyboard.press('t')
    await expect(tracker).toBeVisible()
  }))

test('Conditions: toggle one on with a duration; Next turn ends it with a notice and Previous turn brings it back', () =>
  withApp(async (_app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
      if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
      await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 105, y: 105 } })
      await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 245, y: 105 } })
      await api.dispatch({ type: 'startCombat' })
    }, png)
    const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
    const turnOrder = tracker.getByRole('list', { name: 'Turn order' })
    await expect(turnOrder.locator('.tracker-row')).toHaveCount(2)
    const active = (await turnOrder.locator('[aria-current="step"]').getAttribute('aria-label'))!
    const other = active === 'Goblin 1' ? 'Goblin 2' : 'Goblin 1'
    await turnOrder.getByRole('listitem', { name: active, exact: true }).locator('.row-name').click()
    const row = dm.getByRole('region', { name: 'Detail window' })
    const activeRow = turnOrder.getByRole('listitem', { name: active, exact: true })

    // Stunned until the start of the other Goblin's next turn, which comes on the next N. A tag has no duration.
    await row.getByRole('button', { name: `Conditions of ${active}` }).click()
    await row.getByRole('textbox', { name: `New tag on ${active}` }).fill('Hexed')
    await row.getByRole('button', { name: 'Add tag' }).click()
    await row.getByRole('checkbox', { name: 'Ends after a duration' }).check()
    await row.getByRole('combobox', { name: 'Start or end of the turn' }).selectOption('start')
    await row.getByRole('combobox', { name: 'Whose turn' }).selectOption({ label: other })
    await row.getByRole('button', { name: 'Stunned' }).click()
    // A Condition with a duration shows its turns left; its tooltip says when it ends.
    const chips = row.getByRole('list', { name: `Conditions on ${active}` })
    await expect(chips.getByRole('listitem')).toHaveText(['Hexed', 'Stunned (1)'])
    await expect(chips.getByRole('listitem').nth(1)).toHaveAttribute('title', `Stunned, until the start of ${other}'s turn, Round 1`)

    await expect(activeRow.getByRole('list', { name: `Conditions on ${active}` }).getByRole('listitem')).toHaveText(['Hexed', 'Stunned (1)'])
    const banner = dm.getByRole('region', { name: 'Turn banner' })
    await expect(banner.getByRole('list', { name: 'Conditions this turn' }).getByRole('listitem')).toHaveText(['Hexed', 'Stunned (1)'])

    // Next moves the turn to the other Goblin, shown in the Turn banner while the detail window stays on the one
    // selected; the notice sits under the Combat Tracker's header.
    const who = banner.getByRole('region', { name: 'Whose turn' })
    await expect(who).toContainText(active)
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    await dm.keyboard.press('n')
    await expect(tracker.getByRole('status')).toHaveText(`Ended: Stunned on ${active}`)
    await expect(who).toContainText(other)
    await expect(row.getByRole('heading', { level: 2 })).toContainText(active)
    await expect(activeRow.getByRole('list', { name: `Conditions on ${active}` }).getByRole('listitem')).toHaveText([/^Hexed/])

    // Previous moves the turn back, with the Condition restored.
    await dm.keyboard.press('Shift+N')
    await expect(who).toContainText(active)
    await expect(chips.getByRole('listitem')).toHaveText(['Hexed', 'Stunned (1)'])
    await expect(tracker.getByRole('status')).toHaveCount(0)
  }))

test('reaction ticks, legendary actions and one Lair that two NPCs with lair actions share', () =>
  withApp(async (_app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      const base = { size: 'medium', ac: 15, hp: 50, speed: '30 ft.' } as const
      const knight = { ...base, id: 'knight', name: 'Knight', reactions: [{ name: 'Parry', text: '+2 AC.' }] }
      const dragon = { ...base, id: 'dragon', name: 'Dragon', legendaryActions: [{ name: 'Tail', text: 'Tail attack.' }], lairActions: [{ name: 'Magma Eruption', text: 'Magma erupts.' }] }
      const lich = { ...base, id: 'lich', name: 'Lich', lairActions: [{ name: 'Tether', text: 'A tether forms.' }] }
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
      if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
      await api.dispatch({ type: 'addToken', statBlock: knight, at: { x: 105, y: 105 } })
      await api.dispatch({ type: 'addToken', statBlock: dragon, at: { x: 245, y: 105 } })
      await api.dispatch({ type: 'addPc', name: 'Aria' })
      await api.dispatch({ type: 'startCombat' })
      const lich1 = await api.dispatch({ type: 'addToken', statBlock: lich, at: { x: 385, y: 105 } })
      if (lich1.ok) await api.dispatch({ type: 'addToCombat', tokenIds: [lich1.result.createdId!] })
    }, png)
    const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
    const turnOrder = tracker.getByRole('list', { name: 'Turn order' })
    const panel = dm.getByRole('region', { name: 'Detail window' })
    const pick = (name: string) => turnOrder.getByRole('listitem', { name, exact: true }).locator('.row-name').click()

    // One Lair lists both NPCs' lair actions, each under its name, in its detail window.
    await expect(turnOrder.getByRole('listitem', { name: 'Lair', exact: true })).toHaveCount(1)
    await pick('Lair')
    await expect(panel.getByText('Magma Eruption.')).toBeVisible()
    await expect(panel.getByText('Tether.')).toBeVisible()
    await panel.getByRole('checkbox', { name: 'Used this round: Lair' }).check()
    await expect(panel.getByRole('checkbox', { name: 'Used this round: Lair' })).toBeChecked()
    // The Lair has no reaction.
    await expect(panel.getByRole('checkbox', { name: /^Reaction used/ })).toHaveCount(0)

    // Every monster and PC has a reaction to tick; only the Dragon counts legendary actions.
    await pick('Knight 1')
    await panel.getByRole('checkbox', { name: 'Reaction used: Knight 1' }).check()
    await expect(panel.getByRole('checkbox', { name: 'Reaction used: Knight 1' })).toBeChecked()
    // The row shows the same pip.
    await expect(turnOrder.getByRole('listitem', { name: 'Knight 1', exact: true }).getByRole('checkbox', { name: 'Reaction used: Knight 1' })).toBeChecked()
    // A Stat Block without reactions still has a reaction tick.
    await pick('Lich 1')
    await expect(panel.getByRole('heading', { level: 2 })).toContainText('Lich 1')
    await expect(panel.getByRole('checkbox', { name: 'Reaction used: Lich 1' })).not.toBeChecked()
    // So does a PC, on its row; the Detail window shows the same tick.
    const ariaTick = turnOrder.getByRole('listitem', { name: 'Aria', exact: true }).getByRole('checkbox', { name: 'Reaction used: Aria' })
    await ariaTick.check()
    await expect(ariaTick).toBeChecked()
    await pick('Aria')
    await expect(panel.getByRole('checkbox', { name: 'Reaction used: Aria' })).toBeChecked()
    // On Aria's turn the Turn banner has it too (cleared, as a turn starts), and ticks the same reaction.
    const who = dm.getByRole('region', { name: 'Turn banner' }).getByRole('region', { name: 'Whose turn' })
    await expect(async () => {
      if ((await who.locator('.turn-name').textContent()) !== 'Aria') {
        await dm.locator('body').click({ position: { x: 5, y: 5 } })
        await dm.keyboard.press('n')
      }
      await expect(who.locator('.turn-name')).toHaveText('Aria', { timeout: 500 })
    }).toPass()
    await expect(who.getByRole('checkbox', { name: 'Reaction used: Aria' })).not.toBeChecked()
    await who.getByRole('checkbox', { name: 'Reaction used: Aria' }).check()
    await expect(ariaTick).toBeChecked()
    await pick('Dragon 1')
    await panel.getByRole('button', { name: 'Legendary action 2' }).click()
    await expect(panel.getByRole('group', { name: 'Legendary actions used by Dragon 1: 2 of 3' })).toBeVisible()

    // A lair action typed for the place, from the Combat Tracker's Lair menu, joins the same Lair.
    await tracker.getByTitle('Lair actions of this place').click()
    await tracker.getByRole('textbox', { name: 'New lair action name' }).fill('Falling Rocks')
    await tracker.getByRole('textbox', { name: 'New lair action text' }).fill('Rocks fall.')
    await tracker.getByRole('button', { name: 'Add lair action' }).click()
    await tracker.getByTitle('Lair actions of this place').click()
    await pick('Lair')
    await expect(panel.getByText('Falling Rocks.')).toBeVisible()
    await expect(turnOrder.getByRole('listitem', { name: 'Lair', exact: true })).toHaveCount(1)
  }))

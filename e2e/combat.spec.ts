import { expect, test } from '@playwright/test'
import { withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('the Tracker Bar runs a Combat: Start, N follows the turn, damage in the Combatant panel, Undo, Esc', () =>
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

    // A PC kept in the Project joins every Combat, with no initiative until the DM types one.
    await sidebar.getByRole('textbox', { name: 'New PC name' }).fill('Aria')
    await sidebar.getByRole('button', { name: 'Add PC' }).click()
    await sidebar.getByRole('button', { name: 'Start combat' }).click()

    // The turn order is in the Tracker Bar, not the right panel.
    const bar = dm.getByRole('region', { name: 'Tracker Bar' })
    const turnOrder = bar.getByRole('list', { name: 'Turn order' })
    const panel = sidebar.getByRole('region', { name: 'Combatant' })
    await expect(bar.getByText('Round 1')).toBeVisible()
    await expect(turnOrder.getByRole('listitem')).toHaveCount(3)
    await expect(sidebar.getByRole('list', { name: 'Turn order' })).toHaveCount(0)

    // A chip opens its Combatant panel, where the initiative is typed.
    await turnOrder.getByRole('listitem', { name: 'Aria' }).click()
    await panel.getByRole('spinbutton', { name: 'Initiative of Aria' }).fill('30')
    await panel.getByRole('spinbutton', { name: 'Initiative of Aria' }).press('Enter')
    await expect(turnOrder.getByRole('listitem').first()).toHaveAccessibleName('Aria')

    // Aria now goes first, but the turn stays with whoever had it; N moves it on and opens the new active Combatant.
    const activeName = () => turnOrder.locator('[aria-current="step"]').getAttribute('aria-label')
    const first = await activeName()
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    await dm.keyboard.press('n')
    await expect.poll(activeName).not.toBe(first)
    await expect(panel.getByRole('heading', { level: 2 })).toContainText((await activeName())!)

    // -5 in the HP box damages, and the chip shows it; Ctrl+Z undoes it.
    const goblin1 = turnOrder.getByRole('listitem', { name: 'Goblin 1' })
    await goblin1.click()
    await panel.getByRole('textbox', { name: 'Damage or heal Goblin 1' }).fill('-5')
    await panel.getByRole('textbox', { name: 'Damage or heal Goblin 1' }).press('Enter')
    await expect(goblin1.getByText('2/7')).toBeVisible()
    await expect(panel.getByRole('button', { name: 'Hide the Health Description of Goblin 1' })).toHaveText(/Bloodied/)
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    await dm.keyboard.press('Control+z')
    await expect(goblin1.getByText('7/7')).toBeVisible()

    // The Combatant panel has the saves and the Stat Block below the controls.
    await expect(panel.getByLabel('Saving throws')).toHaveText('Str −1 · Dex +4 · Con +0 · Int +0 · Wis −1 · Cha −1')
    await expect(panel.getByRole('article', { name: 'Goblin Stat Block' })).toBeVisible()
    if (process.env.COMBAT_SCREENSHOT) await dm.screenshot({ path: process.env.COMBAT_SCREENSHOT })

    // Esc goes back to the lists.
    await dm.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)
    await expect(sidebar.getByRole('region', { name: 'Tokens' })).toBeVisible()

    await dm.on('dialog', (d) => d.accept())
    await bar.getByRole('button', { name: 'End combat' }).click()
    await expect(sidebar.getByRole('button', { name: 'Start combat' })).toBeVisible()
    await expect(bar).toHaveCount(0)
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
    const bar = dm.getByRole('region', { name: 'Tracker Bar' })
    const turnOrder = bar.getByRole('list', { name: 'Turn order' })
    await expect(turnOrder.getByRole('listitem')).toHaveCount(2)
    const active = (await turnOrder.locator('[aria-current="step"]').getAttribute('aria-label'))!
    const other = active === 'Goblin 1' ? 'Goblin 2' : 'Goblin 1'
    await turnOrder.getByRole('listitem', { name: active }).click()
    const row = dm.locator('.sidebar').getByRole('region', { name: 'Combatant' })

    // Stunned until the start of the other Goblin's next turn, which comes on the next N. A tag has no duration.
    await row.getByRole('button', { name: `Conditions of ${active}` }).click()
    await row.getByRole('textbox', { name: `New tag on ${active}` }).fill('Hexed')
    await row.getByRole('button', { name: 'Add tag' }).click()
    await row.getByRole('checkbox', { name: 'Ends after a duration' }).check()
    await row.getByRole('combobox', { name: 'Start or end of the turn' }).selectOption('start')
    await row.getByRole('combobox', { name: 'Whose turn' }).selectOption({ label: other })
    await row.getByRole('button', { name: 'Stunned' }).click()
    const chips = row.getByRole('list', { name: `Conditions on ${active}` })
    await expect(chips.getByRole('listitem')).toHaveText([/^Hexed/, /^Stunned/])

    await expect(turnOrder.getByRole('listitem', { name: active }).getByLabel('Conditions: Hexed, Stunned')).toBeVisible()

    // Next follows the turn to the other Goblin; the notice sits under the Tracker Bar.
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    await dm.keyboard.press('n')
    await expect(bar.getByRole('status')).toHaveText(`Ended: Stunned on ${active}`)
    await expect(row.getByRole('heading', { level: 2 })).toContainText(other)
    await expect(turnOrder.getByRole('listitem', { name: active }).getByLabel('Conditions: Hexed')).toBeVisible()

    // Previous follows the turn back, with the Condition restored.
    await dm.keyboard.press('Shift+N')
    await expect(row.getByRole('heading', { level: 2 })).toContainText(active)
    await expect(chips.getByRole('listitem')).toHaveText([/^Hexed/, /^Stunned/])
    await expect(bar.getByRole('status')).toHaveCount(0)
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
      await api.dispatch({ type: 'startCombat' })
      const lich1 = await api.dispatch({ type: 'addToken', statBlock: lich, at: { x: 385, y: 105 } })
      if (lich1.ok) await api.dispatch({ type: 'addToCombat', tokenIds: [lich1.result.createdId!] })
    }, png)
    const bar = dm.getByRole('region', { name: 'Tracker Bar' })
    const turnOrder = bar.getByRole('list', { name: 'Turn order' })
    const panel = dm.locator('.sidebar').getByRole('region', { name: 'Combatant' })

    // One Lair lists both NPCs' lair actions, each under its name, in its Combatant panel.
    await expect(turnOrder.getByRole('listitem', { name: 'Lair', exact: true })).toHaveCount(1)
    await turnOrder.getByRole('listitem', { name: 'Lair', exact: true }).click()
    await expect(panel.getByText('Magma Eruption.')).toBeVisible()
    await expect(panel.getByText('Tether.')).toBeVisible()
    await panel.getByRole('checkbox', { name: 'Used this round: Lair' }).check()
    await expect(panel.getByRole('checkbox', { name: 'Used this round: Lair' })).toBeChecked()

    // Only the Knight has a reaction to tick; only the Dragon counts legendary actions.
    await turnOrder.getByRole('listitem', { name: 'Knight 1' }).click()
    await panel.getByRole('checkbox', { name: 'Reaction used: Knight 1' }).check()
    await expect(panel.getByRole('checkbox', { name: 'Reaction used: Knight 1' })).toBeChecked()
    await turnOrder.getByRole('listitem', { name: 'Lich 1' }).click()
    await expect(panel.getByRole('heading', { level: 2 })).toContainText('Lich 1')
    await expect(panel.getByRole('checkbox')).toHaveCount(0)
    await turnOrder.getByRole('listitem', { name: 'Dragon 1' }).click()
    await panel.getByRole('button', { name: 'Legendary action 2' }).click()
    await expect(panel.getByRole('group', { name: 'Legendary actions used by Dragon 1: 2 of 3' })).toBeVisible()

    // A lair action typed for the place, from the Tracker Bar's Lair menu, joins the same Lair.
    await bar.getByTitle('Lair actions of this place').click()
    await bar.getByRole('textbox', { name: 'New lair action name' }).fill('Falling Rocks')
    await bar.getByRole('textbox', { name: 'New lair action text' }).fill('Rocks fall.')
    await bar.getByRole('button', { name: 'Add lair action' }).click()
    await turnOrder.getByRole('listitem', { name: 'Lair', exact: true }).click()
    await expect(panel.getByText('Falling Rocks.')).toBeVisible()
    await expect(turnOrder.getByRole('listitem', { name: 'Lair', exact: true })).toHaveCount(1)
  }))

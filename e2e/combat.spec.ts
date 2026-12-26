import { expect, test, type Locator } from '@playwright/test'
import { areasList, combatColumnResizer, openEffectMarkers, openOnThisMap, selectedDetails } from './dmPanels'
import { openConditionsBox, showTableViewWindow, startCombat, windowFor, withApp, tick } from './electronApp'
import { drawingIn, phosphor } from './icons'
import { solidPng } from './pngFixture'

/** Leaves the field in use by a click on nothing, which keeps what is selected; one on the bare Map would not. */
const leaveField = (tracker: Locator) => tracker.locator('.tracker-round').click()

test('the Combat Tracker runs a Combat: Start, N moves the turn without opening the Details, damage, Undo, Esc', { tag: '@core' }, () =>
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
    const lists = await openOnThisMap(dm)

    // The Combat Tracker opened by itself when the first Token was placed, and lists every Token outside Combat too.
    const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
    await expect(tracker.getByRole('list', { name: 'Tokens and PCs' }).getByRole('listitem', { name: 'Goblin 1', exact: true })).toBeVisible()
    await expect(lists.getByRole('region', { name: 'Tokens' })).toHaveCount(0)

    // A PC kept in the Project joins every Combat, with no initiative until the DM types one.
    await tracker.getByTitle('Add a PC to the Project; during Combat they join it').click()
    await tracker.getByRole('textbox', { name: 'New PC name' }).fill('Aria')
    await tracker.getByRole('textbox', { name: 'New PC name' }).press('Enter')
    await startCombat(dm)

    // During Combat the rows are the turn order.
    const turnOrder = tracker.getByRole('list', { name: 'Turn order' })
    const panel = selectedDetails(dm)
    const pick = (name: string) => turnOrder.getByRole('listitem', { name, exact: true }).locator('.row-name').click()
    await expect(tracker.getByText('Round 1')).toBeVisible()
    await expect(turnOrder.getByRole('listitem')).toHaveCount(3)
    await expect(lists.getByRole('list', { name: 'Turn order' })).toHaveCount(0)

    // A row opens its Details, where the initiative is typed.
    await pick('Aria')
    await panel.getByRole('spinbutton', { name: 'Initiative of Aria' }).fill('30')
    await panel.getByRole('spinbutton', { name: 'Initiative of Aria' }).press('Enter')
    await expect(turnOrder.getByRole('listitem').first()).toHaveAccessibleName('Aria')

    // Aria now goes first, but the turn stays with whoever had it. N moves it on: the Turn box shows the new active
    // Combatant once nothing is selected, and until then the Details keep showing what was.
    const activeName = () => turnOrder.locator('[aria-current="step"]').getAttribute('aria-label')
    const first = await activeName()
    await leaveField(tracker)
    await dm.keyboard.press('n')
    await expect.poll(activeName).not.toBe(first)
    const who = dm.getByRole('region', { name: 'Turn box' }).getByRole('region', { name: 'Whose turn' })
    await expect(panel.getByRole('heading', { level: 2 })).toContainText('Aria')
    await dm.keyboard.press('Escape')
    await expect(who).toContainText((await activeName())!)

    // -5 in the HP box damages, and the row shows it; Ctrl+Z undoes it.
    const goblin1 = turnOrder.getByRole('listitem', { name: 'Goblin 1', exact: true })
    await pick('Goblin 1')
    await panel.getByRole('textbox', { name: 'Damage or heal Goblin 1' }).fill('-5')
    await panel.getByRole('textbox', { name: 'Damage or heal Goblin 1' }).press('Enter')
    await expect(goblin1.getByText('2/7')).toBeVisible()
    await expect(panel.getByRole('button', { name: 'Hide the Health Description of Goblin 1' })).toHaveText(/Bloodied/)
    await leaveField(tracker)
    await dm.keyboard.press('Control+z')
    await expect(goblin1.getByText('7/7')).toBeVisible()

    // The row has the AC and the saves; the Details have them and the Stat Block below the controls.
    await expect(goblin1.getByText('AC 15')).toBeVisible()
    await expect(goblin1.getByLabel('Saving throws')).toHaveText('Str −1 · Dex +4 · Con +0 · Int +0 · Wis −1 · Cha −1')
    await expect(panel.getByLabel('Saving throws')).toHaveText('Str −1 · Dex +4 · Con +0 · Int +0 · Wis −1 · Cha −1')
    await expect(panel.getByRole('article', { name: 'Goblin Stat Block' })).toBeVisible()
    if (process.env.COMBAT_SCREENSHOT) await dm.screenshot({ path: process.env.COMBAT_SCREENSHOT })

    // Esc closes the Details.
    await dm.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)
    await expect(areasList(dm)).toBeVisible()

    await tracker.getByRole('button', { name: 'End combat' }).click()
    await dm.getByRole('alertdialog').getByRole('button', { name: 'End combat' }).click()
    await expect(tracker.getByRole('button', { name: 'Start combat' })).toBeVisible()

    // Outside Combat HP still changes from the row's HP box: a plain number damages, +N heals.
    // Typing straight after the question works (#139: a native confirm() used to stop keys becoming text).
    const goblin2Box = tracker.getByRole('textbox', { name: 'Damage or heal Goblin 2' })
    await goblin2Box.click()
    await goblin2Box.pressSequentially('3')
    await expect(goblin2Box).toHaveValue('3')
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
    const row = selectedDetails(dm)
    const activeRow = turnOrder.getByRole('listitem', { name: active, exact: true })

    // A Tag, until taken off: Enter on typed text that matches nothing picks the Tag, never a Custom Condition.
    let box = await openConditionsBox(dm, active)
    await box.getByRole('combobox', { name: `Find a Condition for ${active}` }).fill('Hexed')
    await box.getByRole('combobox', { name: `Find a Condition for ${active}` }).press('Enter')
    await expect(box.getByText('"Hexed" as a Tag (DM only)')).toBeVisible()
    await expect(box.getByRole('radio', { name: 'Until I take it off' })).toBeChecked()
    await dm.keyboard.press('Enter')
    await expect(box).toHaveCount(0)
    // Stunned until the start of the other Goblin's next turn, which comes on the next N. Changing a duration field
    // picks the timed option.
    box = await openConditionsBox(dm, active)
    await box.getByRole('option', { name: 'Stunned', exact: true }).click()
    await box.getByRole('combobox', { name: 'Start or end of the turn' }).selectOption('start')
    await expect(box.getByRole('radio', { name: 'Ends at the' })).toBeChecked()
    await box.getByRole('combobox', { name: 'Whose turn' }).selectOption({ label: other })
    await box.getByRole('button', { name: `Put on ${active}` }).click()
    await expect(box).toHaveCount(0)
    // A Condition with a duration shows its turns left; its tooltip says when it ends.
    const chips = row.getByRole('list', { name: `Conditions on ${active}` })
    await expect(chips.getByRole('listitem')).toHaveText(['Hexed', 'Stunned (1)'])
    await expect(chips.getByRole('listitem').first()).toHaveAttribute('title', 'Hexed (DM only)')
    await expect(chips.getByRole('listitem').nth(1)).toHaveAttribute('title', `Stunned, until the start of ${other}'s turn, Round 1`)

    await expect(activeRow.getByRole('list', { name: `Conditions on ${active}` }).getByRole('listitem')).toHaveText(['Hexed', 'Stunned (1)'])
    const turnBox = dm.getByRole('region', { name: 'Turn box' })
    await dm.keyboard.press('Escape')
    await expect(turnBox.getByRole('list', { name: 'Conditions this turn' }).getByRole('listitem')).toHaveText(['Hexed', 'Stunned (1)'])

    // Next moves the turn to the other Goblin while the Details stay on the one selected; deselected, the Turn box shows the
    // turn. The notice sits under the Combat Tracker's header.
    const who = turnBox.getByRole('region', { name: 'Whose turn' })
    await expect(who).toContainText(active)
    await activeRow.locator('.row-name').click()
    await leaveField(tracker)
    await dm.keyboard.press('n')
    await expect(tracker.getByRole('status')).toHaveText(`Ended: Stunned on ${active}`)
    await expect(row.getByRole('heading', { level: 2 })).toContainText(active)
    await dm.keyboard.press('Escape')
    await expect(who).toContainText(other)
    await expect(activeRow.getByRole('list', { name: `Conditions on ${active}` }).getByRole('listitem')).toHaveText([/^Hexed/])

    // Previous moves the turn back, with the Condition restored.
    await dm.keyboard.press('Shift+N')
    await expect(who).toContainText(active)
    await activeRow.locator('.row-name').click()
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
      const dragon = { ...base, id: 'dragon', name: 'Dragon', actions: [{ name: 'Bite', text: 'Bite attack.' }], legendaryActions: [{ name: 'Tail', text: 'Tail attack.' }], lairActions: [{ name: 'Magma Eruption', text: 'Magma erupts.' }] }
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
    const panel = selectedDetails(dm)
    const pick = (name: string) => turnOrder.getByRole('listitem', { name, exact: true }).locator('.row-name').click()

    // One Lair lists both NPCs' lair actions, each under its name, in its Details.
    await expect(turnOrder.getByRole('listitem', { name: 'Lair', exact: true })).toHaveCount(1)
    await pick('Lair')
    await expect(panel.getByText('Magma Eruption.')).toBeVisible()
    await expect(panel.getByText('Tether.')).toBeVisible()
    await panel.getByRole('button', { name: 'Used this round: Lair' }).click()
    await expect(panel.getByRole('button', { name: 'Used this round: Lair' })).toHaveAttribute('aria-pressed', 'true')
    // The Lair has no reaction.
    await expect(panel.getByRole('button', { name: /^Reaction used/ })).toHaveCount(0)

    // Every monster and PC has a reaction to tick; only the Dragon counts legendary actions.
    await pick('Knight 1')
    await panel.getByRole('button', { name: 'Reaction used: Knight 1' }).click()
    await expect(panel.getByRole('button', { name: 'Reaction used: Knight 1' })).toHaveAttribute('aria-pressed', 'true')
    // The row shows the same pip.
    await expect(turnOrder.getByRole('listitem', { name: 'Knight 1', exact: true }).getByRole('button', { name: 'Reaction used: Knight 1' })).toHaveAttribute('aria-pressed', 'true')
    // A Stat Block without reactions still has a reaction tick.
    await pick('Lich 1')
    await expect(panel.getByRole('heading', { level: 2 })).toContainText('Lich 1')
    await expect(panel.getByRole('button', { name: 'Reaction used: Lich 1' })).toHaveAttribute('aria-pressed', 'false')
    // So does a PC, on its row; the Details show the same tick.
    const ariaTick = turnOrder.getByRole('listitem', { name: 'Aria', exact: true }).getByRole('button', { name: 'Reaction used: Aria' })
    await ariaTick.click()
    await expect(ariaTick).toHaveAttribute('aria-pressed', 'true')
    await pick('Aria')
    await expect(panel.getByRole('button', { name: 'Reaction used: Aria' })).toHaveAttribute('aria-pressed', 'true')
    // On Aria's turn the Turn box has it too (cleared, as a turn starts), and ticks the same reaction.
    const who = dm.getByRole('region', { name: 'Turn box' }).getByRole('region', { name: 'Whose turn' })
    const turnTo = (name: string) =>
      expect(async () => {
        if ((await who.locator('.turn-name').textContent()) !== name) {
          await dm.locator('body').click({ position: { x: 5, y: 5 } })
          await dm.keyboard.press('n')
        }
        await expect(who.locator('.turn-name')).toHaveText(name, { timeout: 500 })
      }).toPass()
    await dm.keyboard.press('Escape')
    await turnTo('Aria')
    // The Who's icon follows the Combatant, as in the Combat Tracker: a person for a PC (#227).
    expect(await drawingIn(who.locator('.turn-name'))).toBe(await phosphor('user'))
    await expect(who.getByRole('button', { name: 'Reaction used: Aria' })).toHaveAttribute('aria-pressed', 'false')
    await who.getByRole('button', { name: 'Reaction used: Aria' }).click()
    await expect(ariaTick).toHaveAttribute('aria-pressed', 'true')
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

    // The Lair row takes the stat-block heading colour, gold being the Legendary's alone (#227).
    const themeColour = (name: string) =>
      dm.evaluate((name) => {
        const probe = document.body.appendChild(document.createElement('i'))
        probe.style.color = `var(${name})`
        const colour = getComputedStyle(probe).color
        probe.remove()
        return colour
      }, name)
    const heading = await themeColour('--heading')
    const gold = await themeColour('--gold')
    await expect(turnOrder.getByRole('listitem', { name: 'Lair', exact: true }).locator('.row-name')).toHaveCSS('color', heading)
    // In the Turn box, a monster's Who, Actions and Traits read as one card: no line cuts it. Legendary and Lair
    // headings are bars in their colour with their icon, after a plain divider.
    await dm.keyboard.press('Escape')
    await turnTo('Dragon 1')
    expect(await drawingIn(who.locator('.turn-name'))).toBe(await phosphor('sword'))
    await expect(who).toHaveCSS('border-bottom-style', 'none')
    const box = dm.getByRole('region', { name: 'Turn box' })
    const legendary = box.getByRole('region', { name: 'Legendary' })
    const lair = box.getByRole('region', { name: 'Lair' })
    await expect(legendary.locator('h4')).toHaveCSS('background-color', gold)
    await expect(lair.locator('h4')).toHaveCSS('background-color', heading)
    await expect(legendary.locator('.fold-title svg')).toBeVisible()
    await expect(lair.locator('.fold-title svg')).toBeVisible()
    await expect(legendary).toHaveCSS('border-top-style', 'solid')
    await expect(lair).toHaveCSS('border-top-style', 'none')
    // On the Lair's own turn, its Who wears the castle in the heading colour, still parted from the Legendary below; a
    // ticked Used keeps the bar's text colour so it stays readable.
    await turnTo('Lair')
    expect(await drawingIn(who.locator('.turn-name'))).toBe(await phosphor('castle-turret'))
    await expect(who.locator('.turn-name svg')).toHaveCSS('color', heading)
    await expect(who).toHaveCSS('border-bottom-style', 'solid')
    const used = lair.getByRole('button', { name: 'Used this round: Lair' })
    if ((await used.getAttribute('aria-pressed')) !== 'true') await used.click()
    await expect(used).toHaveAttribute('aria-pressed', 'true')
    await expect(lair.locator('h4 .used-tick')).toHaveCSS('color', await lair.locator('h4').evaluate((h) => getComputedStyle(h).color))
  }))

test('Concentrating: damage reminds the DM of the save; Lost ends it and offers its Effect Marker for removal', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 30, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
      if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
      const goblin1 = await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 105, y: 105 } })
      await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 245, y: 105 } })
      await api.dispatch({ type: 'startCombat' })
      // Goblin 1 casts Hold Person: its Effect Marker names Goblin 1's Token as its caster.
      if (goblin1.ok) {
        const tokenId = goblin1.result.createdId!
        await api.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 385, y: 385 }, sizeFt: 5, label: 'Hold Person', duration: { rounds: 10, tokenId } } })
      }
    }, png)
    const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
    const turnOrder = tracker.getByRole('list', { name: 'Turn order' })
    const panel = selectedDetails(dm)
    const markers = (await openEffectMarkers(dm)).getByRole('listitem')
    await expect(markers).toHaveText([/Hold Person/])
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    const strip = player.getByRole('list', { name: 'Turn Order Strip' })
    await expect(strip.getByRole('listitem')).toHaveCount(2)
    const goblin1 = turnOrder.getByRole('listitem', { name: 'Goblin 1', exact: true })
    await goblin1.locator('.row-name').click()

    // The Conditions box marks Goblin 1 Concentrating on Hold Person; its row and Details show the mark.
    const box = await openConditionsBox(dm, 'Goblin 1')
    await box.getByRole('combobox', { name: 'Find a Condition for Goblin 1' }).fill('conc')
    await box.getByRole('combobox', { name: 'Find a Condition for Goblin 1' }).press('Enter')
    await box.getByRole('textbox', { name: 'Spell' }).fill('Hold Person')
    await box.getByRole('textbox', { name: 'Spell' }).press('Enter')
    await expect(box).toHaveCount(0)
    await expect(goblin1.getByRole('list', { name: 'Conditions on Goblin 1' }).getByRole('listitem')).toHaveText(['Concentrating: Hold Person'])
    await expect(panel.getByRole('list', { name: 'Conditions on Goblin 1' }).getByRole('listitem')).toHaveText(['Concentrating: Hold Person'])
    // Players see only a symbol on its Strip card, never the spell.
    await expect(strip.getByRole('listitem', { name: 'G1' }).getByRole('img', { name: 'Concentrating' })).toBeVisible()
    await expect(strip.getByText('Hold Person')).toHaveCount(0)

    // 24 damage leaves it standing, with a Concentration save to make: DC 12.
    await panel.getByRole('textbox', { name: 'Damage or heal Goblin 1' }).fill('24')
    await panel.getByRole('textbox', { name: 'Damage or heal Goblin 1' }).press('Enter')
    const notice = tracker.getByRole('status').filter({ hasText: 'Concentration save' })
    await expect(notice).toHaveText(/Goblin 1: Concentration save, DC 12/)

    // Lost ends the mark and offers the Hold Person marker for removal; nothing goes by itself.
    await notice.getByRole('button', { name: 'Lost' }).click()
    await expect(goblin1.getByRole('list', { name: 'Conditions on Goblin 1' })).toHaveCount(0)
    await expect(notice).toHaveCount(0)
    const offer = tracker.getByRole('status').filter({ hasText: 'Goblin 1 stopped concentrating on Hold Person' })
    await offer.getByRole('button', { name: 'Remove Hold Person' }).click()
    await expect(offer).toHaveCount(0)
    await dm.keyboard.press('Escape')
    await expect(markers).toHaveCount(0)
  }))

test('Concentrating: its duration changes without ending it, and a long name on the Strip keeps the symbol', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 30, speed: '30 ft.' } as const
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
      if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
      const goblin1 = await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 105, y: 105 } })
      await api.dispatch({ type: 'startCombat' })
      // Goblin 1 casts Hold Person, so ending its mark would offer the marker for removal.
      if (goblin1.ok) {
        const tokenId = goblin1.result.createdId!
        await api.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 385, y: 385 }, sizeFt: 5, label: 'Hold Person', duration: { rounds: 10, tokenId } } })
        await api.dispatch({ type: 'updateToken', tokenId, changes: { label: 'Goblin Warchief of the Sunken Marsh' } })
      }
    }, png)
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
    const goblin1 = tracker.getByRole('list', { name: 'Turn order' }).getByRole('listitem', { name: 'Goblin 1', exact: true })
    await goblin1.locator('.row-name').click()
    let cbox = await openConditionsBox(dm, 'Goblin 1')
    await cbox.getByRole('option', { name: 'Concentrating', exact: true }).click()
    await cbox.getByRole('textbox', { name: 'Spell' }).fill('Hold Person')
    await cbox.getByRole('button', { name: 'Put on Goblin 1' }).click()
    const chips = goblin1.getByRole('list', { name: 'Conditions on Goblin 1' }).getByRole('listitem')
    await expect(chips).toHaveText(['Concentrating: Hold Person'])

    // Its duration changes without ending it, from the action on its chip in the cbox: no removal offer.
    const setDuration = async (timed: boolean) => {
      cbox = await openConditionsBox(dm, 'Goblin 1')
      await cbox.getByRole('button', { name: "Set the duration of Goblin 1's Concentrating" }).click()
      await tick(cbox.getByRole('radio', { name: timed ? 'Ends at the' : 'Until I take it off' }))
      await cbox.getByRole('button', { name: 'Set duration' }).click()
      await expect(cbox).toHaveCount(0)
    }
    await setDuration(true)
    await expect(chips).toHaveText(['Concentrating: Hold Person (1)'])
    await setDuration(false)
    await expect(chips).toHaveText(['Concentrating: Hold Person'])
    await expect(tracker.getByRole('status').filter({ hasText: 'stopped concentrating' })).toHaveCount(0)

    // A name too long for its Strip card is cut short, but the symbol stays on the card.
    await dm.getByRole('button', { name: /^Send/ }).click()
    const card = player.getByRole('list', { name: 'Turn Order Strip' }).getByRole('listitem', { name: 'Goblin Warchief of the Sunken Marsh' })
    const symbol = card.getByRole('img', { name: 'Concentrating' })
    await expect(symbol).toBeVisible()
    const [box, mark] = [(await card.boundingBox())!, (await symbol.boundingBox())!]
    expect(mark.x).toBeGreaterThanOrEqual(box.x - 1)
    expect(mark.y).toBeGreaterThanOrEqual(box.y - 1)
    expect(mark.x + mark.width).toBeLessThanOrEqual(box.x + box.width + 1)
    expect(mark.y + mark.height).toBeLessThanOrEqual(box.y + box.height + 1)
  }))

test('the header stays one row at 440 and 280 px, its menus drop inside the tracker, and the turn buttons sit at its foot (ADR-0033)', () =>
  withApp(async (_app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 105, y: 105 } })
      await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 245, y: 105 } })
    }, png)
    const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
    const header = tracker.getByRole('toolbar', { name: 'Combat Tracker controls' })
    const close = header.getByRole('button', { name: 'Close the Combat Tracker' })
    const box = async (l: Locator) => (await l.boundingBox())!
    // One row: the header is less than two buttons tall.
    const check = async () => {
      expect((await box(header)).height).toBeLessThan((await box(close)).height * 2)
      for (const name of ['Add PC', 'Lair actions']) {
        await header.getByLabel(name, { exact: true }).click()
        const [menu, t] = [await box(tracker.locator('.tracker-menu[open] .tracker-menu-body')), await box(tracker)]
        expect(menu.x).toBeGreaterThanOrEqual(t.x)
        expect(menu.x + menu.width).toBeLessThanOrEqual(t.x + t.width)
        await header.getByLabel(name, { exact: true }).click()
      }
    }

    const foot = tracker.locator('footer')
    await expect(tracker).toHaveCSS('width', '440px')
    await expect(foot).toHaveCount(0)
    await check()
    await startCombat(dm)
    await expect(header).toContainText('Round 1')
    await check()

    // At its narrowest, still one row.
    await combatColumnResizer(dm).focus()
    await expect(async () => {
      await dm.keyboard.press('ArrowLeft')
      expect(await tracker.evaluate((el) => el.getBoundingClientRect().width)).toBe(280)
    }).toPass()
    await check()

    // Previous and the Next turn button, at the foot under the rows, move the turn as Shift+N and N do.
    const turnOrder = tracker.getByRole('list', { name: 'Turn order' })
    const activeName = () => turnOrder.locator('[aria-current="step"]').getAttribute('aria-label')
    const first = await activeName()
    const rows = await box(turnOrder)
    expect((await box(foot)).y).toBeGreaterThanOrEqual(rows.y + rows.height - 1)
    await foot.getByRole('button', { name: 'Next turn' }).click()
    await expect.poll(activeName).not.toBe(first)
    await foot.getByRole('button', { name: 'Previous turn' }).click()
    await expect.poll(activeName).toBe(first)

    // End combat still asks first; outside Combat the header leads with Start combat, still on one row.
    await header.getByRole('button', { name: 'End combat' }).click()
    await dm.getByRole('alertdialog').getByRole('button', { name: 'End combat' }).click()
    await expect(header.getByRole('button', { name: 'Start combat' })).toBeVisible()
    await expect(foot).toHaveCount(0)
    await check()
  }))

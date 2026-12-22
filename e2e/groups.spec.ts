import { expect, test } from '@playwright/test'
import { withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('Groups: Ctrl-click two monster rows, G groups them under a header; rename it, then Ungroup', () =>
  withApp(async (_app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
      const wolf = { id: 'wolf', name: 'Wolf', size: 'medium', ac: 13, hp: 11, speed: '40 ft.', abilities: { str: 12, dex: 15, con: 12, int: 3, wis: 12, cha: 6 } } as const
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
      if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
      await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 105, y: 105 } })
      await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 245, y: 105 } })
      await api.dispatch({ type: 'addToken', statBlock: wolf, at: { x: 385, y: 105 } })
    }, png)
    const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
    // Initiatives typed rather than rolled, so the Goblins' order in their Group is known: members keep their turn order.
    await tracker.getByRole('button', { name: 'Start combat' }).click()
    const screen = dm.getByRole('dialog', { name: 'Start combat' })
    for (const [name, initiative] of [['Goblin 1', '15'], ['Goblin 2', '10'], ['Wolf 1', '5']]) {
      await screen.getByRole('textbox', { name: `Initiative of ${name}` }).fill(initiative)
    }
    await screen.getByRole('button', { name: 'Begin' }).click()
    await expect(screen).toHaveCount(0)
    const turnOrder = tracker.getByRole('list', { name: 'Turn order' })
    const row = (name: string) => turnOrder.getByRole('listitem', { name, exact: true }).locator('.row-name')
    const groupButton = tracker.getByRole('button', { name: 'Group', exact: true })
    await expect(groupButton).toBeDisabled()

    // Ctrl-click selects a second row; the Group button then joins them.
    await row('Goblin 1').click()
    await row('Goblin 2').click({ modifiers: ['Control'] })
    await expect(groupButton).toBeEnabled()
    await dm.keyboard.press('g')

    const header = turnOrder.getByRole('listitem', { name: 'Group Goblins' })
    await expect(header).toBeVisible()
    const names = await turnOrder.getByRole('listitem').evaluateAll((items) => items.map((i) => i.getAttribute('aria-label')))
    const at = names.indexOf('Group Goblins')
    expect(names.slice(at, at + 3)).toEqual(['Group Goblins', 'Goblin 1', 'Goblin 2'])

    // The header's small Friendly button marks the whole Group.
    const friendly = header.getByRole('button', { name: 'Friendly: Goblins' })
    await friendly.click()
    await expect(friendly).toHaveAttribute('aria-pressed', 'true')
    await friendly.click()
    await expect(friendly).toHaveAttribute('aria-pressed', 'false')

    // Renamed; then Ungroup takes the header away and leaves both rows.
    await header.getByRole('textbox').fill('Ambushers')
    await header.getByRole('textbox').press('Enter')
    const renamed = turnOrder.getByRole('listitem', { name: 'Group Ambushers' })
    await expect(renamed).toBeVisible()
    await renamed.getByRole('button', { name: 'Ungroup Ambushers' }).click()
    await expect(turnOrder.getByRole('listitem', { name: /^Group / })).toHaveCount(0)
    await expect(turnOrder.getByRole('listitem')).toHaveCount(3)
  }))

import { expect, test, type Page } from '@playwright/test'
import { withApp } from './electronApp'
import { solidPng } from './pngFixture'

/**
 * A new Map with two Goblins in Combat, all revealed; returns the detail window of the Goblin whose turn it is. Importing
 * into a Project with Maps adds a Map (ADR-0029), so any earlier Combat ends first.
 */
async function newFight(dm: Page, name: string) {
  const png = [...solidPng(700, 700, [60, 90, 60])]
  await dm.evaluate(
    async ({ bytes, name }) => {
      const api = window.dndSplitter
      const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
      await api.dispatch({ type: 'endCombat' })
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
      if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
      await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 105, y: 105 } })
      await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 245, y: 105 } })
      await api.dispatch({ type: 'startCombat' })
    },
    { bytes: png, name },
  )
  const turnOrder = dm.getByRole('complementary', { name: 'Combat Tracker' }).getByRole('list', { name: 'Turn order' })
  await expect(turnOrder.locator('.tracker-row')).toHaveCount(2)
  const active = (await turnOrder.locator('[aria-current="step"]').getAttribute('aria-label'))!
  await turnOrder.getByRole('listitem', { name: active, exact: true }).locator('.row-name').click()
  const detail = dm.getByRole('region', { name: 'Detail window' })
  await detail.getByRole('button', { name: `Conditions of ${active}` }).click()
  return { detail, active }
}

test('a Custom Condition named in one Combat is suggested on the next Map, and can be edited and deleted in the Library', () =>
  withApp(async (_app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()

    // A new name goes on the monster and into the Library at once, with its description.
    const first = await newFight(dm, 'Swamp')
    await first.detail.getByRole('textbox', { name: `New Custom Condition on ${first.active}` }).fill('Hexed')
    await first.detail.getByRole('textbox', { name: 'Description of the new Custom Condition' }).fill('Cursed by the warlock')
    await first.detail.getByRole('textbox', { name: `New Custom Condition on ${first.active}` }).press('Enter')
    const chip = first.detail.getByRole('list', { name: `Conditions on ${first.active}` }).getByRole('listitem')
    await expect(chip).toHaveText([/^Hexed/])
    await expect(chip).toHaveAttribute('title', /Cursed by the warlock/)
    await expect(chip).not.toHaveAttribute('title', /DM only/)

    // On another Map, typing shows it; Down highlights it and Enter puts it on.
    const second = await newFight(dm, 'Keep')
    const box = second.detail.getByRole('textbox', { name: `New Custom Condition on ${second.active}` })
    await box.fill('he')
    const suggestions = second.detail.getByRole('list', { name: 'Saved Custom Conditions' })
    await expect(suggestions.getByRole('button', { name: 'Hexed', exact: true })).toBeVisible()
    await box.press('ArrowDown')
    await expect(suggestions.getByRole('button', { name: 'Hexed', exact: true })).toHaveAttribute('aria-current', 'true')
    await box.press('Enter')
    const chips = second.detail.getByRole('list', { name: `Conditions on ${second.active}` }).getByRole('listitem')
    await expect(chips).toHaveText([/^Hexed/])
    await expect(chips).toHaveAttribute('title', /Cursed by the warlock/)

    // Putting it on again says why nothing happened.
    await box.fill('hexed')
    await box.press('Enter')
    await expect(second.detail.getByText('Already Hexed')).toBeVisible()
    await expect(chips).toHaveText([/^Hexed/])

    // The Library's Conditions tab edits its description, and deletes it after asking; the chip already placed stays.
    await dm.getByRole('button', { name: 'Library', exact: true }).click()
    const library = dm.getByRole('complementary', { name: 'Library' })
    await library.getByRole('tab', { name: 'Conditions' }).click()
    const customs = library.getByRole('table', { name: 'Custom Conditions' })
    const description = customs.getByRole('textbox', { name: 'Description of Hexed' })
    await expect(description).toHaveValue('Cursed by the warlock')
    await description.fill('Disadvantage on one ability')
    await description.press('Enter')
    await expect
      .poll(() => dm.evaluate(async () => {
        const r = await window.dndSplitter.loadLibrary()
        return r.ok ? r.library.customConditions : null
      }))
      .toEqual([{ name: 'Hexed', description: 'Disadvantage on one ability' }])
    await customs.getByRole('button', { name: 'Delete Hexed' }).click()
    await dm.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(customs.getByRole('row')).toHaveCount(0)
    await library.getByRole('button', { name: 'Close Library' }).click()
    await expect(chips).toHaveText([/^Hexed/])
    const saved = await dm.evaluate(async () => {
      const r = await window.dndSplitter.loadLibrary()
      return r.ok ? r.library.customConditions : null
    })
    expect(saved).toEqual([])
  }))

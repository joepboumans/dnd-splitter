import { expect, test, type Page } from '@playwright/test'
import { openConditionsBox, withApp } from './electronApp'
import { solidPng } from './pngFixture'

/**
 * A new Map with two Goblins in Combat, all revealed; returns the detail window of the Goblin whose turn it is, opened. Importing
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
  return { detail, active }
}

test('a Custom Condition named in one Combat is suggested on the next Map, and can be edited and deleted in the Library', () =>
  withApp(async (_app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()

    // A new name goes on the monster and into the Library at once; players see it.
    const first = await newFight(dm, 'Swamp')
    let box = await openConditionsBox(dm, first.active)
    await box.getByRole('combobox', { name: `Find a Condition for ${first.active}` }).fill('Hexed')
    await box.getByRole('combobox', { name: `Find a Condition for ${first.active}` }).press('ArrowDown')
    await box.getByRole('combobox', { name: `Find a Condition for ${first.active}` }).press('Enter')
    await box.getByRole('button', { name: `Put on ${first.active}` }).click()
    const chip = first.detail.getByRole('list', { name: `Conditions on ${first.active}` }).getByRole('listitem')
    await expect(chip).toHaveText([/^Hexed/])
    await expect(chip).not.toHaveAttribute('title', /DM only/)
    await expect
      .poll(() => dm.evaluate(async () => {
        const r = await window.dndSplitter.loadLibrary()
        return r.ok ? r.library.customConditions : null
      }))
      .toEqual([{ name: 'Hexed' }])

    // On another Map, typing shows it with its icon's letters; Enter puts on the highlighted one.
    const second = await newFight(dm, 'Keep')
    box = await openConditionsBox(dm, second.active)
    const search = box.getByRole('combobox', { name: `Find a Condition for ${second.active}` })
    await search.fill('he')
    const hexed = box.getByRole('listbox', { name: 'Conditions to choose from' }).getByRole('option', { name: 'Hexed', exact: true })
    await expect(hexed).toHaveAttribute('aria-selected', 'true')
    await expect(search).toHaveAttribute('aria-activedescendant', (await hexed.getAttribute('id'))!)
    await expect(hexed).toContainText('He')
    await search.press('Enter')
    await dm.keyboard.press('Enter')
    const chips = second.detail.getByRole('list', { name: `Conditions on ${second.active}` }).getByRole('listitem')
    await expect(chips).toHaveText([/^Hexed/])

    // Choosing it again takes it off without asking and closes the box; Ctrl+Z puts it back.
    box = await openConditionsBox(dm, second.active)
    await search.fill('hexed')
    await expect(hexed).toHaveAttribute('aria-checked', 'true')
    await search.press('Enter')
    await expect(box).toHaveCount(0)
    await expect(chips).toHaveCount(0)
    await expect(second.detail.getByRole('button', { name: '+ Condition…' })).toBeFocused()
    await dm.keyboard.press('Control+z')
    await expect(chips).toHaveText([/^Hexed/])

    // The Library's Conditions tab edits its description, and deletes it after asking; the chip already placed stays.
    await dm.getByRole('button', { name: 'Library', exact: true }).click()
    const library = dm.getByRole('complementary', { name: 'Library' })
    await library.getByRole('tab', { name: 'Conditions' }).click()
    const customs = library.getByRole('table', { name: 'Custom Conditions' })
    const description = customs.getByRole('textbox', { name: 'Description of Hexed' })
    await expect(description).toHaveValue('')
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

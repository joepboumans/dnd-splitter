import { expect, test, type Page } from '@playwright/test'
import { openConditionsBox, playerScreenSettings, withApp } from './electronApp'
import { solidPng } from './pngFixture'

/** Screenshots for review go here when CONDITIONS_BOX_SCREENSHOTS names a folder. */
const shots = process.env.CONDITIONS_BOX_SCREENSHOTS
const shot = (dm: Page, name: string) => (shots ? dm.screenshot({ path: `${shots}/${name}.png` }) : Promise.resolve())

/** A Map with two Goblins in Combat, all revealed. */
async function fight(dm: Page) {
  const png = [...solidPng(700, 700, [60, 90, 60])]
  await dm.evaluate(async (bytes) => {
    const api = window.dndSplitter
    const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.' } as const
    await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
    await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
    const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
    if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
    await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 105, y: 105 } })
    await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 245, y: 105 } })
    await api.dispatch({ type: 'startCombat' })
  }, png)
  const turnOrder = dm.getByRole('complementary', { name: 'Combat Tracker' }).getByRole('list', { name: 'Turn order' })
  await expect(turnOrder.locator('.tracker-row')).toHaveCount(2)
  return { row: (name: string) => turnOrder.getByRole('listitem', { name, exact: true }) }
}

test('the Conditions box opens beside a Combat Tracker row’s + or the Detail window’s button, and gives focus back', () =>
  withApp(async (_app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const { row } = await fight(dm)

    // A row's + keeps its space, showing on hover, selection or keyboard focus.
    const plus = row('Goblin 2').getByRole('button', { name: 'Add a Condition to Goblin 2' })
    await expect(plus).toHaveAttribute('title', 'Add a Condition to Goblin 2')
    await dm.mouse.move(5, 5)
    await expect(plus).toHaveCSS('opacity', '0')
    await plus.focus()
    await expect(plus).toHaveCSS('opacity', '1')

    // Opened from the row: beside the +, inside the window, focus in its search field; the screen is not dimmed.
    let box = await openConditionsBox(dm, 'Goblin 2', plus)
    const search = box.getByRole('textbox', { name: 'Find a Condition for Goblin 2' })
    await expect(search).toBeFocused()
    const [b, p] = [(await box.boundingBox())!, (await plus.boundingBox())!]
    expect(b.x).toBeGreaterThanOrEqual(p.x + p.width)
    const viewport = dm.viewportSize() ?? (await dm.evaluate(() => ({ width: innerWidth, height: innerHeight })))
    expect(b.y + b.height).toBeLessThanOrEqual(viewport.height)
    await expect(dm.locator('.modal-backdrop')).toHaveCount(0)
    await shot(dm, 'box-from-tracker-row')
    // Esc closes it and focus goes back to the +.
    await dm.keyboard.press('Escape')
    await expect(box).toHaveCount(0)
    await expect(plus).toBeFocused()

    // A click outside closes it too.
    box = await openConditionsBox(dm, 'Goblin 2', plus)
    await dm.getByRole('region', { name: 'Turn banner' }).click({ position: { x: 5, y: 5 } })
    await expect(box).toHaveCount(0)

    // The calmer Detail window: chips and one + Condition… button.
    await row('Goblin 1').locator('.row-name').click()
    const detail = dm.getByRole('region', { name: 'Detail window' })
    await expect(detail.getByRole('button', { name: '+ Condition…' })).toBeVisible()
    await expect(detail.getByPlaceholder('Tag (DM only)')).toHaveCount(0)
    await shot(dm, 'detail-window')

    // With the Fog Edge and Backdrop menu open, Esc closes only the box: from step 2 back to step 1, then the box.
    await (await playerScreenSettings(dm)).getByRole('button', { name: 'Fog Edge and Backdrop…' }).click()
    const fogMenu = dm.getByRole('dialog', { name: 'Fog Edge and Backdrop' })
    await expect(fogMenu).toBeVisible()
    box = await openConditionsBox(dm, 'Goblin 1')
    await shot(dm, 'box-from-detail-step1')
    await box.getByRole('button', { name: 'Poisoned', exact: true }).click()
    await expect(box.getByRole('radio', { name: 'Until I take it off' })).toBeChecked()
    // Tabbing past the duration fields leaves "Until I take it off" chosen.
    await box.getByRole('radio', { name: 'Until I take it off' }).focus()
    for (let i = 0; i < 4; i++) await dm.keyboard.press('Tab')
    await expect(box.getByRole('radio', { name: 'Until I take it off' })).toBeChecked()
    await shot(dm, 'box-from-detail-step2')
    await dm.keyboard.press('Escape')
    await expect(box.getByRole('textbox', { name: 'Find a Condition for Goblin 1' })).toBeFocused()
    await dm.keyboard.press('Escape')
    await expect(box).toHaveCount(0)
    await expect(fogMenu).toBeVisible()
    await expect(detail.getByRole('button', { name: '+ Condition…' })).toBeFocused()
    await dm.keyboard.press('Escape')
    await expect(fogMenu).toHaveCount(0)

    // Back goes to step 1 too; a click on a duration field picks the timed option.
    box = await openConditionsBox(dm, 'Goblin 1')
    await box.getByRole('button', { name: 'Prone', exact: true }).click()
    await box.getByRole('button', { name: 'Back' }).click()
    await box.getByRole('button', { name: 'Prone', exact: true }).click()
    await box.getByRole('spinbutton', { name: 'Rounds' }).click()
    await expect(box.getByRole('radio', { name: 'Ends at the' })).toBeChecked()
    await box.getByRole('spinbutton', { name: 'Rounds' }).fill('3')
    await dm.keyboard.press('Enter')
    await expect(box).toHaveCount(0)
    await expect(row('Goblin 1').getByRole('list', { name: 'Conditions on Goblin 1' }).getByRole('listitem')).toHaveText([/^Prone \(\d\)/])
  }))

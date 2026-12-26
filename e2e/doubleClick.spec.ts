import { expect, test, type Page } from '@playwright/test'
import { selectedArea, selectedDetails } from './dmPanels'
import { mapFollowed, mapPoint, resizeDm, withApp } from './electronApp'
import { dispatch } from './pixels'
import { solidPng } from './pngFixture'

// The first click of a double-click on the Map opens a panel under the pointer; the second is still for the Map (#38, #383).

const shots = process.env.E2E_SHOTS
const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.' } as const

/** What a DM's double-click is: two clicks at one place, long enough apart for the panel to be drawn between them. */
async function doubleClickAsADm(dm: Page, at: { x: number; y: number }, between: () => Promise<unknown>) {
  await dm.mouse.move(at.x, at.y)
  await dm.mouse.down({ clickCount: 1 })
  await dm.mouse.up({ clickCount: 1 })
  const started = Date.now()
  await between()
  await dm.waitForTimeout(Math.max(0, 200 - (Date.now() - started)))
  await dm.mouse.down({ clickCount: 2 })
  await dm.mouse.up({ clickCount: 2 })
}

const areaNow = (dm: Page) =>
  dm.evaluate(() => new Promise<{ name: string; revealed: boolean }[]>((done) => {
    const stop = window.dndSplitter.onDmModel((m) => (stop(), done(m.areas.map(({ name, revealed }) => ({ name, revealed })))))
    window.dndSplitter.ready()
  }))

async function openMap(dm: Page) {
  await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Crypt' }), [...solidPng(1200, 800, [60, 90, 60])])
  await dispatch(dm, { type: 'setCalibration', calibration: { pixelsPerSquare: 50, offsetX: 0, offsetY: 0 } })
  await mapFollowed(dm)
}

for (const size of [[1280, 800], [1910, 1070]] as const)
  test(`double-clicking an Area whose details open under the pointer reveals it, and presses nothing in them, in a ${size.join('x')} window`, () =>
    withApp(async (app, dm) => {
      await resizeDm(app, dm, size[0], size[1])
      await openMap(dm)
      // Zoomed in, so the Area reaches under the whole panel.
      await dispatch(dm, { type: 'addArea', name: 'Hall', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 1200, y: 800 } }] })
      const middle = await mapPoint(dm, 600, 400)
      await dm.mouse.move(middle.x, middle.y)
      await dm.mouse.wheel(0, -700)
      await mapFollowed(dm)
      await dm.mouse.click(middle.x, middle.y)
      const details = selectedArea(dm)
      const middleOf = async (name: string) => {
        const b = (await details.getByRole('button', { name }).boundingBox())!
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
      }
      const buttons = { Reveal: await middleOf('Reveal Hall'), Rename: await middleOf('Rename'), Delete: await middleOf('Delete Area') }

      let revealed = false
      for (const [name, at] of Object.entries(buttons)) {
        await dm.keyboard.press('Escape')
        await expect(details).toHaveCount(0)
        // A double-click of its own, not the end of the last one.
        await dm.waitForTimeout(700)
        await doubleClickAsADm(dm, at, () => expect(details).toBeVisible())
        revealed = !revealed
        await expect.poll(() => areaNow(dm), { message: `over ${name}` }).toEqual([{ name: 'Hall', revealed }])
        await expect(details.getByRole('button', { name: revealed ? 'Hide Hall' : 'Reveal Hall' })).toBeVisible()
        await expect(details.getByRole('textbox')).toHaveCount(0)
        await expect(dm.getByRole('alertdialog')).toHaveCount(0)
        if (shots) await dm.screenshot({ path: `${shots}/double-click-area-${name}-${size[0]}.png` })
      }

      // The panel's own buttons work again at once when the pointer goes to them, and without moving a moment later.
      const hide = { x: buttons.Reveal.x, y: buttons.Reveal.y }
      await dm.keyboard.press('Escape')
      await expect(details).toHaveCount(0)
      await dm.mouse.click(hide.x - 12, hide.y + 40)
      await expect(details).toBeVisible()
      await dm.mouse.move(hide.x, hide.y)
      await dm.mouse.down()
      await dm.mouse.up()
      await expect.poll(() => areaNow(dm), { message: 'its button' }).toEqual([{ name: 'Hall', revealed: !revealed }])
      await dm.waitForTimeout(700)
      await dm.mouse.down()
      await dm.mouse.up()
      await expect.poll(() => areaNow(dm), { message: 'its button again' }).toEqual([{ name: 'Hall', revealed }])
    }))

test('double-clicking a Token whose Details open under the pointer keeps it selected, and reaches neither the Details nor the Area under it', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    await openMap(dm)
    await dispatch(dm, { type: 'addArea', name: 'Hall', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 1200, y: 800 } }] })
    await dispatch(dm, { type: 'addToken', statBlock: goblin, at: { x: 325, y: 225 } })
    // Only the Details open: over the Token, where they were not before.
    const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
    await expect(tracker).toBeVisible()
    await dm.keyboard.press('t')
    await expect(tracker).toHaveCount(0)
    const details = selectedDetails(dm)
    const token = await mapPoint(dm, 325, 225)
    // Pan it under Delete Token.
    await dm.mouse.click(token.x, token.y)
    const button = (await details.getByRole('button', { name: 'Delete Token' }).boundingBox())!
    const at = { x: button.x + button.width / 2, y: button.y + button.height / 2 }
    await dm.keyboard.press('Escape')
    await expect(details).toHaveCount(0)
    await dm.mouse.move(token.x, token.y)
    await dm.mouse.down({ button: 'right' })
    await dm.mouse.move(at.x, at.y, { steps: 6 })
    await dm.mouse.up({ button: 'right' })
    await dm.waitForTimeout(700)
    await doubleClickAsADm(dm, at, () => expect(details).toBeVisible())
    await expect(details).toContainText('Goblin 1')
    await expect(dm.getByRole('dialog')).toHaveCount(0)
    expect(await areaNow(dm)).toEqual([{ name: 'Hall', revealed: false }])
    await expect(selectedArea(dm)).toHaveCount(0)
    if (shots) await dm.screenshot({ path: `${shots}/double-click-token.png` })
  }))

test('double-clicking an Area reveals it, though the first click closes the Details', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    await openMap(dm)
    for (const [name, x] of [['West', 0], ['East', 600]] as const) await dispatch(dm, { type: 'addArea', name, shapes: [{ kind: 'rectangle', from: { x, y: 0 }, to: { x: x + 600, y: 800 } }] })
    await dispatch(dm, { type: 'addToken', statBlock: goblin, at: { x: 625, y: 125 } })
    const token = await mapPoint(dm, 625, 125)
    await dm.mouse.click(token.x, token.y)
    await expect(selectedDetails(dm)).toBeVisible()
    await doubleClickAsADm(dm, await mapPoint(dm, 575, 500), () => expect(selectedDetails(dm)).toHaveCount(0))
    await expect.poll(() => areaNow(dm)).toEqual([{ name: 'West', revealed: true }, { name: 'East', revealed: false }])
  }))

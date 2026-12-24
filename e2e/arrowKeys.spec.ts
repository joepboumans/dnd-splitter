import { expect, test, type Page } from '@playwright/test'
import { mapFit, mapFollowed, openNarrowCombatTracker, showTableViewWindow, unsent, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'

/** A 700 x 700 Map with 70 px Squares, a revealed Area over all of it and a Goblin Token centred at (245, 245). */
async function mapWithGoblin(dm: Page) {
  // The Map is fitted to the view when it arrives, so let the view come up, with the Combat Tracker open, first.
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  await openNarrowCombatTracker(dm)
  const png = [...solidPng(700, 700, [60, 90, 60])]
  await dm.evaluate(async (bytes) => {
    const api = window.dndSplitter
    await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Cave' })
    await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
    const all = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
    if (all.ok) await api.dispatch({ type: 'setRevealed', areaIds: [all.result.createdId!], revealed: true })
    await api.dispatch({ type: 'addToken', statBlock: { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.' }, at: { x: 245, y: 245 } })
  }, png)
  await showTableViewWindow(dm)
  return mapFit(dm)
}

test('the arrow keys move a selected Token one Square per press; players see it after Send', () =>
  withApp(async (app, dm) => {
    const { onPage } = await mapWithGoblin(dm)
    const player = await windowFor(app, 'player.html')
    const send = dm.getByRole('button', { name: /^Send/ })
    await send.click()
    const playersToken = () => player.evaluate(() => window.__playerModel?.tokens[0]?.centre ?? null)
    await expect.poll(playersToken).toEqual({ x: 245, y: 245 })

    const detail = dm.getByRole('region', { name: 'Detail window' })
    await dm.mouse.click(onPage(245, 245).x, onPage(245, 245).y)
    await expect(detail).toContainText('Goblin 1')
    await dm.keyboard.press('ArrowRight')
    await dm.keyboard.press('ArrowRight')

    // Players see it only after Send, two Squares to the right.
    await expect(unsent(dm)).toHaveText('1 Unsent Change')
    expect(await playersToken()).toEqual({ x: 245, y: 245 })
    await send.click()
    await expect.poll(playersToken).toEqual({ x: 385, y: 245 })

    // On the DM Screen it is there too: the old spot is empty, the new one selects it.
    await dm.keyboard.press('Escape')
    await expect(detail).toHaveCount(0)
    await mapFollowed(dm)
    await dm.mouse.click(onPage(245, 245).x, onPage(245, 245).y)
    await expect(detail).toHaveCount(0)
    await dm.mouse.click(onPage(385, 245).x, onPage(385, 245).y)
    await expect(detail).toContainText('Goblin 1')

    // The two presses are one undo step.
    await dm.keyboard.press('Control+z')
    await expect(unsent(dm)).toHaveText('1 Unsent Change')
    await send.click()
    await expect.poll(playersToken).toEqual({ x: 245, y: 245 })
  }))

test('with nothing selected the arrow keys pan the DM Screen view one Square', () =>
  withApp(async (app, dm) => {
    const { onPage } = await mapWithGoblin(dm)
    const player = await windowFor(app, 'player.html')
    const send = dm.getByRole('button', { name: /^Send/ })
    await send.click()
    await expect.poll(() => player.evaluate(() => window.__playerModel?.tokens.length ?? null)).toBe(1)

    await dm.keyboard.press('ArrowRight')

    // The view moved one Square to the right, so the Goblin is drawn one Square further left; nothing to Send.
    await expect(unsent(dm)).toHaveText('Players see everything')
    const detail = dm.getByRole('region', { name: 'Detail window' })
    await dm.mouse.click(onPage(245, 245).x, onPage(245, 245).y)
    await expect(detail).toHaveCount(0)
    await dm.mouse.click(onPage(175, 245).x, onPage(175, 245).y)
    await expect(detail).toContainText('Goblin 1')
  }))

test('in the Table View tool the arrow keys nudge the Table View rectangle, even with a Token selected', () =>
  withApp(async (app, dm) => {
    const { onPage } = await mapWithGoblin(dm)
    const player = await windowFor(app, 'player.html')
    const send = dm.getByRole('button', { name: /^Send/ })
    await send.click()
    const playersView = () => player.evaluate(() => window.__playerModel?.tableViewRect.square ?? null)
    await expect.poll(() => player.evaluate(() => window.__playerModel?.tokens[0]?.centre ?? null)).toEqual({ x: 245, y: 245 })
    const before = (await playersView())!

    await dm.mouse.click(onPage(245, 245).x, onPage(245, 245).y)
    await expect(dm.getByRole('region', { name: 'Detail window' })).toContainText('Goblin 1')
    await dm.keyboard.press('v')
    await dm.keyboard.press('ArrowDown')
    await send.click()

    await expect.poll(playersView).toEqual({ col: before.col, row: before.row + 1 })
    expect(await player.evaluate(() => window.__playerModel?.tokens[0]?.centre)).toEqual({ x: 245, y: 245 })
  }))

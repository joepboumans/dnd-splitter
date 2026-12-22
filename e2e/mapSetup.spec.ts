import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import type { DmScreenModel } from '../src/core/types'
import { mapFit, withApp } from './electronApp'
import { dmPixel } from './pixels'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

/** Keeps the DM Screen's latest model on the page and returns a reader for it. */
async function watchModel(dm: Page) {
  await dm.evaluate(() => {
    const w = window as unknown as { __model?: DmScreenModel }
    window.dndSplitter.onDmModel((m) => (w.__model = m))
  })
  return {
    pieces: () => dm.evaluate(() => ((window as unknown as { __model?: DmScreenModel }).__model?.map?.pieces ?? []).map(({ name, col, row, rotation }) => ({ name, col, row, rotation }))),
    markerRotations: () => dm.evaluate(() => ((window as unknown as { __model?: DmScreenModel }).__model?.effectMarkers ?? []).map((m) => m.rotation)),
  }
}

test('Map Pieces and Calibrate are in each Map tab’s menu, open their Map and panel, and Esc or a rail tool leaves them (#345)', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await dm.evaluate(
      async ({ tavern, cave }) => {
        const api = window.dndSplitter
        await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(tavern), name: 'Tavern' })
        await api.dispatch({ type: 'addMap', bytes: new Uint8Array(cave), name: 'Cave' })
      },
      { tavern: [...solidPng(700, 700, [60, 90, 60])], cave: [...solidPng(420, 280, [90, 60, 60])] },
    )
    const tabs = dm.getByRole('tablist', { name: 'Maps' })
    const tab = (name: string) => tabs.getByRole('tab', { name, exact: true })
    const rail = dm.getByRole('navigation', { name: 'Tools' })
    const lit = rail.locator('button[aria-pressed="true"]:not([aria-label="Combat Tracker"])')
    const panel = (name: string) => dm.getByRole('region', { name: `${name} options` })
    const pick = async (map: string, item: string) => {
      await tabs.getByRole('button', { name: `${map} menu` }).click()
      await tabs.getByRole('menuitem', { name: item, exact: true }).click()
      await expect(tabs.getByRole('menu')).toHaveCount(0)
    }
    await expect(tab('Cave')).toHaveAttribute('aria-selected', 'true')
    await expect(rail.getByRole('button', { name: /Map Pieces|Calibrate/ })).toHaveCount(0)

    // The menu: every item whole, one under the other, inside the window and in the theme's colour.
    await tabs.getByRole('button', { name: 'Tavern menu' }).click()
    const menu = tabs.getByRole('menu', { name: 'Tavern menu' })
    const items = menu.getByRole('menuitem')
    await expect(items).toHaveText(['Rename', 'Map Pieces…', 'Calibrate…', 'Move left', 'Move right', 'Delete…'])
    const menuBox = (await menu.boundingBox())!
    expect(menuBox.width).toBeLessThanOrEqual(240)
    let bottom = menuBox.y
    for (const item of await items.all()) {
      const box = (await item.boundingBox())!
      expect(box.y).toBeGreaterThanOrEqual(bottom)
      bottom = box.y + box.height
      expect(box.x).toBeGreaterThanOrEqual(menuBox.x)
      expect(box.x + box.width).toBeLessThanOrEqual(menuBox.x + menuBox.width)
      expect(await item.evaluate((b) => b.scrollWidth <= b.clientWidth && b.scrollHeight <= b.clientHeight)).toBe(true)
    }
    expect(bottom).toBeLessThanOrEqual(menuBox.y + menuBox.height)
    expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(await dm.evaluate(() => window.innerHeight))
    const themeColour = await dm.locator('.rail').evaluate((el) => getComputedStyle(el).backgroundColor)
    await expect(menu).toHaveCSS('background-color', themeColour)
    if (shots) await dm.screenshot({ path: `${shots}/map-tab-menu.png` })

    // On a Map that is not open: it opens first, then the panel shows; no rail button is lit.
    await items.filter({ hasText: 'Map Pieces…' }).click()
    await expect(tab('Tavern')).toHaveAttribute('aria-selected', 'true')
    await expect(panel('Map Pieces').getByRole('heading', { name: 'Map Pieces', exact: true })).toBeVisible()
    await expect(panel('Map Pieces').getByRole('list', { name: 'Map Pieces, front first' })).toContainText('Tavern')
    await expect(lit).toHaveCount(0)
    if (shots) await dm.screenshot({ path: `${shots}/map-pieces-panel.png` })
    await dm.keyboard.press('Escape')
    await expect(panel('Map Pieces')).toHaveCount(0)
    await expect(lit).toHaveAttribute('aria-label', 'Select')

    // Calibrate the same way; a corner clicked on one Map is not kept for another.
    await pick('Cave', 'Calibrate…')
    await expect(tab('Cave')).toHaveAttribute('aria-selected', 'true')
    await expect(panel('Calibrate').getByText(/^Cave is /)).toBeVisible()
    await dm.locator('.map-host canvas').click()
    await expect(panel('Calibrate').getByText('2. Now click a second Grid corner.')).toBeVisible()
    await pick('Tavern', 'Calibrate…')
    await expect(tab('Tavern')).toHaveAttribute('aria-selected', 'true')
    await expect(panel('Calibrate').getByText('1. Click a Grid corner on the Map.')).toBeVisible()
    await expect(panel('Calibrate').getByText(/^Tavern is /)).toBeVisible()
    if (shots) await dm.screenshot({ path: `${shots}/calibrate-panel.png` })
    await dm.keyboard.press('Escape')
    await expect(panel('Calibrate')).toHaveCount(0)
    await expect(lit).toHaveAttribute('aria-label', 'Select')

    // The Library is in the right panel's place, so it makes way for the options; a rail tool leaves them too.
    await rail.getByRole('button', { name: 'Library', exact: true }).click()
    await expect(dm.getByRole('complementary', { name: 'Library' })).toBeVisible()
    await pick('Tavern', 'Calibrate…')
    await expect(dm.getByRole('complementary', { name: 'Library' })).toBeHidden()
    await expect(panel('Calibrate')).toBeVisible()
    await rail.getByRole('button', { name: 'Polygon', exact: true }).click()
    await expect(panel('Calibrate')).toHaveCount(0)
    await expect(panel('Polygon')).toBeVisible()

    // Add Map Piece in the File dialog opens Map Pieces with the new piece selected, the Library making way again.
    const yard = join(await app.evaluate(({ app }) => app.getPath('userData')), 'Yard.png')
    writeFileSync(yard, solidPng(140, 140, [60, 60, 90]))
    await app.evaluate(({ dialog }, filePaths) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths })) as typeof dialog.showOpenDialog
    }, [yard])
    await rail.getByRole('button', { name: 'Library', exact: true }).click()
    await rail.getByRole('button', { name: 'File', exact: true }).click()
    await dm.getByRole('dialog', { name: 'File' }).getByRole('button', { name: /^Add Map Piece/ }).click()
    await expect(panel('Map Pieces').getByRole('listitem').filter({ hasText: 'Yard' })).toHaveClass(/selected/)
    await expect(panel('Map Pieces').getByRole('button', { name: '↻ Turn' })).toBeVisible()
  }))

test('a right-click turns a Map Piece, during a drag too as one undo step; a right-drag pans; I, C and R do nothing (#345)', () =>
  withApp(async (_app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const { pieces, markerRotations } = await watchModel(dm)
    // 10 × 6 Squares, with a Cone on it.
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Hall' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      await api.dispatch({ type: 'addEffectMarker', marker: { kind: 'cone', origin: { x: 140, y: 140 }, sizeFt: 15, rotation: 0 } })
    }, [...solidPng(700, 420, [60, 90, 60])])
    await expect.poll(markerRotations).toEqual([0])
    const hall = (over = {}) => [{ name: 'Hall', col: 0, row: 0, rotation: 0, ...over }]
    const lit = dm.getByRole('navigation', { name: 'Tools' }).locator('button[aria-pressed="true"]')

    // The marker box's turn buttons no longer name a key, and R leaves the marker alone.
    await dm.getByRole('region', { name: 'Effect Markers' }).getByText('Cone · 15 ft').click()
    const box = dm.getByRole('region', { name: 'Selected Effect Marker' })
    await expect(box.getByRole('button', { name: 'Rotate 45° right', exact: true })).toBeVisible()
    for (const key of ['r', 'Shift+R', 'i', 'c']) await dm.keyboard.press(key)
    await box.getByRole('button', { name: 'Rotate 45° right', exact: true }).click()
    await expect.poll(markerRotations).toEqual([45])
    await expect(lit).toHaveAttribute('aria-label', 'Select')
    await dm.keyboard.press('Escape')

    await dm.getByRole('button', { name: 'Hall menu' }).click()
    await dm.getByRole('menuitem', { name: 'Map Pieces…' }).click()
    const options = dm.getByRole('region', { name: 'Map Pieces options' })
    await expect(options).toBeVisible()
    await dm.waitForTimeout(300)
    const { onPage } = await mapFit(dm, 700, 420)
    const middle = onPage(350, 210)

    // A right-click turns it about its middle, to 6 × 10 Squares, and selects it; no context menu opens.
    await dm.mouse.click(middle.x, middle.y, { button: 'right' })
    await expect.poll(pieces).toEqual(hall({ col: 8, row: -2, rotation: 90 }))
    await expect(dm.getByRole('menu')).toHaveCount(0)
    await expect(options.getByRole('button', { name: '↻ Turn' })).toHaveAttribute('title', 'Turn 90° clockwise (right-click)')
    for (const key of ['r', 'Shift+R', 'i', 'c']) await dm.keyboard.press(key)
    await expect(options).toBeVisible()
    await options.getByRole('button', { name: '↺ Turn' }).click()
    await expect.poll(pieces).toEqual(hall())

    // During a drag: the preview turns at once, and one Undo takes back the move and the turn.
    const gold = [255, 211, 77]
    const isGold = async (x: number, y: number) => {
      const at = onPage(x, y)
      return (await dmPixel(dm, at)).every((c, i) => Math.abs(c - gold[i]) < 40)
    }
    await dm.mouse.move(middle.x, middle.y)
    await dm.mouse.down()
    const to = onPage(350 + 140, 210)
    await dm.mouse.move(to.x, to.y, { steps: 4 })
    await dm.mouse.down({ button: 'right' })
    await dm.mouse.up({ button: 'right' })
    // Turned about its middle and 2 Squares to the right, its left edge is at 280 (Map pixels) and its top at -140.
    await expect.poll(() => isGold(280, 210)).toBe(true)
    // A screenshot (isGold's too) sends the page a move from the hidden screen's own cursor, so put the mouse back.
    await dm.mouse.move(to.x, to.y)
    if (shots) await dm.screenshot({ path: `${shots}/turn-mid-drag.png` })
    expect(await pieces()).toEqual(hall())
    await dm.mouse.move(to.x, to.y)
    await dm.mouse.up()
    await expect.poll(pieces).toEqual(hall({ col: 10, row: -2, rotation: 90 }))
    await dm.keyboard.press('Control+z')
    await expect.poll(pieces).toEqual(hall())

    // Letting go of the left button first, with the right one still down, drops it there and then.
    await dm.mouse.move(middle.x, middle.y)
    await dm.mouse.down()
    await dm.mouse.move(to.x, to.y, { steps: 4 })
    await dm.mouse.down({ button: 'right' })
    await dm.mouse.up()
    await expect.poll(pieces).toEqual(hall({ col: 10, row: -2, rotation: 90 }))
    await dm.mouse.up({ button: 'right' })
    await dm.keyboard.press('Control+z')
    await expect.poll(pieces).toEqual(hall())

    // A right-drag pans the view and turns nothing: the piece's corner moves with it.
    const corner = onPage(0, 0)
    const inside = { x: corner.x + 6, y: corner.y + 6 }
    // The Map's green shows darker through the Fog; the empty canvas around it is grey.
    const green = (c: number[]) => c[1] > c[0] + 10
    expect(green(await dmPixel(dm, inside))).toBe(true)
    await dm.mouse.move(middle.x, middle.y)
    await dm.mouse.down({ button: 'right' })
    await dm.mouse.move(middle.x + 80, middle.y + 60, { steps: 4 })
    await dm.mouse.up({ button: 'right' })
    await expect.poll(async () => green(await dmPixel(dm, inside))).toBe(false)
    expect(green(await dmPixel(dm, { x: inside.x + 80, y: inside.y + 60 }))).toBe(true)
    expect(await pieces()).toEqual(hall())

    // Escape during a drag drops the move and the turn, and goes back to Select.
    await dm.mouse.move(middle.x, middle.y)
    await dm.mouse.down()
    await dm.mouse.move(middle.x + 150, middle.y, { steps: 4 })
    await dm.mouse.down({ button: 'right' })
    await dm.mouse.up({ button: 'right' })
    await dm.keyboard.press('Escape')
    await dm.mouse.up()
    await expect(lit).toHaveAttribute('aria-label', 'Select')
    expect(await pieces()).toEqual(hall())
  }))

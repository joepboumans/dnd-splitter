import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { openAreas, selectedArea, selectedDetails, setDetailsWidth } from './dmPanels'
import { mapFollowed, withApp } from './electronApp'
import { pixelsAt } from './pixels'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

/** The demo Map's size, in one colour no panel has; a Square is 50 px. */
const MAP = { width: 1200, height: 800, colour: [60, 90, 60] }
const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.' } as const

/**
 * A 1600 x 1000 window with the demo-size Map, revealed as two Areas: West (0-600) and East (600-1200).
 * The Detail window is narrow enough to dock beside the Map with the Combat Tracker open, not float over it; in a
 * `full` window, about the size of a 1920 x 1080 screen, it docks at its default width.
 */
async function openMap(app: ElectronApplication, dm: Page, full = false) {
  const size = full ? [1910, 1070] : [1600, 1000]
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  await app.evaluate(({ BrowserWindow }, [width, height]) => {
    const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('dm.html'))!
    win.unmaximize()
    win.setFullScreen(false)
    win.setSize(width, height)
  }, size)
  await expect.poll(() => dm.evaluate(() => [window.outerWidth, window.outerHeight])).toEqual(size)
  await canvasFillsColumn(dm)
  if (!full) await setDetailsWidth(dm, 280)
  await dm.evaluate(async ({ bytes, width, height }) => {
    const api = window.dndSplitter
    await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Demo' })
    await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 50, offsetX: 0, offsetY: 0 } })
    // No Grid lines over the Map's colour, which the pixels are read for.
    await api.dispatch({ type: 'setGridOverlay', screen: 'dm', visible: false })
    for (const [name, left] of [['West', 0], ['East', width / 2]] as const) {
      const area = await api.dispatch({ type: 'addArea', name, shapes: [{ kind: 'rectangle', from: { x: left, y: 0 }, to: { x: left + width / 2, y: height } }] })
      if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
    }
  }, { bytes: [...solidPng(MAP.width, MAP.height, MAP.colour as [number, number, number])], width: MAP.width, height: MAP.height })
  await expect.poll(async () => (await mapOnPage(dm)) !== null).toBe(true)
}

/** How far the Areas' outline, 2 px with a dark edge of 1.25 px to each side (#428), covers the Map along its border, at every zoom. */
const OUTLINE = 2.25

/** The canvas has caught up with the size of the Map's column. */
const canvasFillsColumn = (dm: Page) =>
  expect.poll(() => dm.evaluate(() => {
    const [host, canvas] = ['.map-host', '.map-host canvas'].map((s) => document.querySelector(s)!.getBoundingClientRect())
    return Math.abs(host.width - canvas.width) + Math.abs(host.height - canvas.height)
  })).toBeLessThan(2)

/** The Map's column on the page. */
const column = async (dm: Page) => (await dm.locator('.map-host').boundingBox())!

/**
 * Where the DM sees the Map, read from the window's pixels: its left and right edge along a line at 40% of the
 * column's height, clear of the boxes in its corners, and its top and bottom edge down the middle of what is seen.
 * The Areas' outline hides the outermost pixels of the Map, so it is added. Null while no Map shows.
 */
async function mapOnPage(dm: Page) {
  const col = await column(dm)
  const isMap = ([r, g, b]: number[]) => Math.abs(r - MAP.colour[0]) < 4 && Math.abs(g - MAP.colour[1]) < 4 && Math.abs(b - MAP.colour[2]) < 4
  const ends = async (points: { x: number; y: number }[]) => {
    const on = (await pixelsAt(dm, dm, points)).map(isMap)
    return on.includes(true) ? [on.indexOf(true), on.lastIndexOf(true) + 1] : null
  }
  const y = col.y + col.height * 0.4
  const across = await ends(Array.from({ length: Math.floor(col.width) }, (_, i) => ({ x: col.x + i, y })))
  if (!across) return null
  const x = col.x + across[0] + (across[1] - across[0]) * 0.45
  const down = await ends(Array.from({ length: Math.floor(col.height) }, (_, i) => ({ x, y: col.y + i })))
  if (!down) return null
  return { left: col.x + across[0] - OUTLINE, right: col.x + across[1] + OUTLINE, top: col.y + down[0] - OUTLINE, bottom: col.y + down[1] + OUTLINE }
}

/** The Map as the DM sees it, once two looks in a row agree. */
async function settledMap(dm: Page) {
  await mapFollowed(dm)
  let last = ''
  await expect.poll(async () => {
    const before = last
    last = JSON.stringify([await mapOnPage(dm), await column(dm)])
    return last === before
    // Reading the window's pixels is slow while the suite's other shards run.
  }, { timeout: 15_000 }).toBe(true)
  return (await mapOnPage(dm))!
}

/** The page point of a Map point while the Map is whole in view, as `map` was measured. */
const pageAt = (map: { left: number; right: number; top: number }, x: number, y: number) => {
  const zoom = (map.right - map.left) / MAP.width
  return { x: map.left + x * zoom, y: map.top + y * zoom }
}

/** The Map is whole, centred in its column and as large as fits (95% of it). */
async function expectFitted(dm: Page) {
  const map = await settledMap(dm)
  const col = await column(dm)
  const zoom = Math.min(col.width / MAP.width, col.height / MAP.height) * 0.95
  expect(Math.abs(map.right - map.left - MAP.width * zoom), 'width').toBeLessThanOrEqual(5)
  expect(Math.abs(map.bottom - map.top - MAP.height * zoom), 'height').toBeLessThanOrEqual(5)
  expect(Math.abs((map.left + map.right) / 2 - (col.x + col.width / 2)), 'centred across').toBeLessThanOrEqual(5)
  expect(Math.abs((map.top + map.bottom) / 2 - (col.y + col.height / 2)), 'centred down').toBeLessThanOrEqual(5)
}

const tracker = (dm: Page) => dm.getByRole('complementary', { name: 'Combat Tracker' })
const detail = selectedDetails

const addGoblin = (dm: Page, x: number, y: number) =>
  dm.evaluate(({ statBlock, at }) => window.dndSplitter.dispatch({ type: 'addToken', statBlock, at }), { statBlock: goblin, at: { x, y } })

test('placing the first Token opens the Combat Tracker, and the whole Map stays in view beside it; closing it gives the Map its size back (#216)', () =>
  withApp(async (app, dm) => {
    await openMap(app, dm)
    await expect(tracker(dm)).toHaveCount(0)
    const before = await settledMap(dm)

    // Three Tokens near the Map's left edge, where the tracker used to hide them.
    await addGoblin(dm, 75, 125)
    await expect(tracker(dm)).toBeVisible()
    await addGoblin(dm, 175, 225)
    await addGoblin(dm, 325, 625)
    await settledMap(dm)
    if (shots) await dm.screenshot({ path: `${shots}/tracker-open-fitted.png` })
    const beside = await settledMap(dm)
    const col = await column(dm)
    // Background shows on both sides of the Map: no part of it is under the tracker or the right panel.
    expect(beside.left, 'clear of the tracker').toBeGreaterThan(col.x + 5)
    expect(beside.right, 'clear of the right panel').toBeLessThan(col.x + col.width - 5)
    await expectFitted(dm)

    // The leftmost Token can be clicked where it is drawn; its detail window narrows the column again.
    const token = pageAt(beside, 75, 125)
    await dm.mouse.click(token.x, token.y)
    await expect(detail(dm)).toContainText('Goblin 1')
    await expectFitted(dm)
    await dm.keyboard.press('Escape')
    await expect(detail(dm)).toHaveCount(0)
    expect(await settledMap(dm)).toEqual(beside)

    await dm.keyboard.press('t')
    await expect(tracker(dm)).toHaveCount(0)
    expect(await settledMap(dm)).toEqual(before)
    await expectFitted(dm)
  }))

const movedViews: [string, (dm: Page, from: { x: number; y: number }) => Promise<void>][] = [
  ['zoomed', (dm) => dm.mouse.wheel(0, 300)],
  ['dragged', async (dm, from) => {
    await dm.mouse.down()
    await dm.mouse.move(from.x + 45, from.y + 30, { steps: 5 })
    await dm.mouse.up()
  }],
  ['moved by the arrow keys', (dm) => dm.keyboard.press('ArrowLeft')],
]
for (const [how, change] of movedViews)
  test(`a view the DM ${how} keeps its place in the column as the Combat Tracker opens, and comes back exactly as it closes (#216)`, () =>
    withApp(async (app, dm) => {
      await openMap(app, dm)
      const fitted = await settledMap(dm)
      const from = pageAt(fitted, 300, 300)
      await dm.mouse.move(from.x, from.y)
      await change(dm, from)
      await expect.poll(() => mapOnPage(dm)).not.toEqual(fitted)

      const map = await settledMap(dm)
      const col = await column(dm)
      expect(map.left).toBeGreaterThan(col.x + 5)
      await dm.keyboard.press('t')
      await expect(tracker(dm)).toBeVisible()
      const beside = await settledMap(dm)
      if (shots) await dm.screenshot({ path: `${shots}/tracker-open-${how.split(' ')[0]}.png` })
      const narrower = await column(dm)
      expect(narrower.x).toBeGreaterThan(col.x + 200)
      expect(beside.left - narrower.x).toBeCloseTo(map.left - col.x, 0)
      expect([beside.top, beside.bottom]).toEqual([map.top, map.bottom])

      await dm.keyboard.press('t')
      await expect(tracker(dm)).toHaveCount(0)
      expect(await settledMap(dm)).toEqual(map)
    }))

test('a Token dragged as its Detail window opens stays under the pointer, and the Map is fitted again once it is let go (#216)', () =>
  withApp(async (app, dm) => {
    await openMap(app, dm)
    await addGoblin(dm, 325, 225)
    await expect(tracker(dm)).toBeVisible()
    const map = await settledMap(dm)
    const from = pageAt(map, 325, 225)
    const to = pageAt(map, 475, 325)
    // The press selects the Token, which docks its detail window beside the Map.
    await dm.mouse.move(from.x, from.y)
    await dm.mouse.down()
    await expect(detail(dm)).toContainText('Goblin 1')
    await canvasFillsColumn(dm)
    await dm.mouse.move(to.x, to.y, { steps: 6 })
    await dm.mouse.up()

    // Three Squares right and two down, as far as the pointer went on the Map it saw.
    await settledMap(dm)
    if (shots) await dm.screenshot({ path: `${shots}/token-dragged.png` })
    await expectFitted(dm)
    await dm.keyboard.press('Escape')
    await expect(detail(dm)).toHaveCount(0)
    const after = await settledMap(dm)
    const left = pageAt(after, 325, 225)
    await dm.mouse.click(left.x, left.y)
    await mapFollowed(dm)
    await expect(detail(dm)).toHaveCount(0)
    const landed = pageAt(after, 475, 325)
    await dm.mouse.click(landed.x, landed.y)
    await expect(detail(dm)).toContainText('Goblin 1')
  }))

test('a Token dragged as its Detail window opens leaves a view the DM zoomed at the same place in the column (#216)', () =>
  withApp(async (app, dm) => {
    await openMap(app, dm)
    await addGoblin(dm, 325, 225)
    await expect(tracker(dm)).toBeVisible()
    const fitted = await settledMap(dm)
    const middle = pageAt(fitted, 600, 400)
    await dm.mouse.move(middle.x, middle.y)
    await dm.mouse.wheel(0, 300)
    await expect.poll(() => mapOnPage(dm)).not.toEqual(fitted)
    const map = await settledMap(dm)
    const col = await column(dm)
    const from = pageAt(map, 325, 225)
    const to = pageAt(map, 475, 325)
    await dm.mouse.move(from.x, from.y)
    await dm.mouse.down()
    await expect(detail(dm)).toContainText('Goblin 1')
    await canvasFillsColumn(dm)
    await dm.mouse.move(to.x, to.y, { steps: 6 })
    await dm.mouse.up()

    const after = await settledMap(dm)
    if (shots) await dm.screenshot({ path: `${shots}/token-dragged-zoomed.png` })
    const narrower = await column(dm)
    expect(narrower.x).toBeGreaterThan(col.x + 200)
    expect(after.left - narrower.x).toBeCloseTo(map.left - col.x, 0)
    expect([after.top, after.bottom]).toEqual([map.top, map.bottom])
  }))

for (const view of ['untouched', 'panned'] as const)
  test(`a double-click on a Token keeps it selected and its Detail window open, though the first click docks that window: ${view} view (#216)`, () =>
    withApp(async (app, dm) => {
      await openMap(app, dm, true)
      await addGoblin(dm, 925, 225)
      await expect(tracker(dm)).toBeVisible()
      let map = await settledMap(dm)
      if (view === 'panned') {
        const middle = pageAt(map, 600, 500)
        await dm.mouse.move(middle.x, middle.y)
        await dm.mouse.down()
        await dm.mouse.move(middle.x + 40, middle.y + 20, { steps: 5 })
        await dm.mouse.up()
        await expect.poll(() => mapOnPage(dm)).not.toEqual(map)
        map = await settledMap(dm)
      }
      const col = await column(dm)
      const token = pageAt(map, 925, 225)
      // The pauses are long enough for the window to dock between the two clicks.
      await dm.mouse.dblclick(token.x, token.y, { delay: 80 })
      const after = await settledMap(dm)
      if (shots) await dm.screenshot({ path: `${shots}/double-click-token-${view}.png` })
      await expect(detail(dm)).toContainText('Goblin 1')
      const narrower = await column(dm)
      expect(narrower.x, 'the window docks beside the Map').toBeGreaterThan(col.x + 200)
      // Neither click reached the Area under the Token: it is not selected, so the list shows, and is still revealed.
      const areas = await openAreas(dm)
      await expect(areas.getByRole('button', { name: 'Hide East' })).toBeVisible()
      await expect(areas.getByRole('button', { name: 'Reveal East' })).toHaveCount(0)
      if (view === 'untouched') await expectFitted(dm)
      else expect(after.left - narrower.x).toBeCloseTo(map.left - col.x, 0)
    }))

test('zooming right after a click that docks the Detail window zooms the Map fitted beside it, which then stays put (#216)', () =>
  withApp(async (app, dm) => {
    await openMap(app, dm)
    await addGoblin(dm, 925, 225)
    await expect(tracker(dm)).toBeVisible()
    const token = pageAt(await settledMap(dm), 925, 225)
    await dm.mouse.click(token.x, token.y)
    await expect(detail(dm)).toBeVisible()
    await canvasFillsColumn(dm)
    await dm.mouse.wheel(0, 300)
    const after = await settledMap(dm)
    // One wheel turn shrinks the Map to 64% around the pointer.
    const col = await column(dm)
    const fitted = MAP.width * Math.min(col.width / MAP.width, col.height / MAP.height) * 0.95
    const fittedLeft = col.x + (col.width - fitted) / 2
    expect(Math.abs(after.right - after.left - fitted * 0.638), 'width').toBeLessThanOrEqual(5)
    expect(Math.abs(after.left - (token.x - (token.x - fittedLeft) * 0.638)), 'left edge').toBeLessThanOrEqual(5)
  }))

test('a double-click hides the revealed Area it is on, though its first click closes the Detail window and moves the Map (#216)', () =>
  withApp(async (app, dm) => {
    await openMap(app, dm)
    await addGoblin(dm, 75, 125)
    await expect(tracker(dm)).toBeVisible()
    const token = pageAt(await settledMap(dm), 75, 125)
    await dm.mouse.click(token.x, token.y)
    await expect(detail(dm)).toBeVisible()
    // Just inside West; once the column is wide again, that place in the window is over East.
    const west = pageAt(await settledMap(dm), 575, 325)
    await dm.mouse.dblclick(west.x, west.y, { delay: 80 })
    await expect(detail(dm)).toHaveCount(0)
    await settledMap(dm)
    if (shots) await dm.screenshot({ path: `${shots}/double-click.png` })
    await expect(selectedArea(dm).getByRole('button', { name: 'Reveal West' })).toBeVisible()
    // East is still revealed, as the list says once West is no longer selected.
    await dm.keyboard.press('Escape')
    const areas = await openAreas(dm)
    await expect(areas.getByRole('button', { name: 'Reveal West' })).toBeVisible()
    await expect(areas.getByRole('button', { name: 'Hide East' })).toBeVisible()
    await expect(areas.getByRole('button', { name: 'Reveal East' })).toHaveCount(0)
  }))

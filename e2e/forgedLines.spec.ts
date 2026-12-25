import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import type { Command, Point } from '../src/core/types'
import { mapFollowed, openNarrowCombatTracker, pickEffectMarkerTool, resizeDm, showTableViewWindow, windowFor, withApp } from './electronApp'
import { pixelsAt } from './pixels'
import { solidPng } from './pngFixture'

// The Forged look of the lines on the Map (#428), on a light Map, where lines without a dark edge are hard to see.
const shots = process.env.E2E_SHOTS
const PALE: [number, number, number] = [236, 226, 200]
/** The Theme's colours in Default (#364). */
const C = { revealed: '#a6e3a1', hidden: '#f38ba8', path: '#89b4fa', tableView: '#94e2d5', zoomed: '#fab387', placer: '#89b4fa', selection: '#cba6f7' }

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const is = (pixel: number[], hex: string) => rgb(hex).every((v, i) => Math.abs(v - pixel[i]) <= 24)
/** Mostly the dark edge, next to the light Map or a light line. */
const dark = (pixel: number[]) => Math.max(...pixel) < 130
/** Tinted at least half as strongly as `hex`, as a pixel a thin line only partly covers is; the Map and dark edge, both nearly grey, are not. */
function tinted(pixel: number[], hex: string) {
  const tint = (c: number[]) => c.map((v) => v - (c[0] + c[1] + c[2]) / 3)
  const [own, full] = [tint(pixel), tint(rgb(hex))]
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  return dot(own, full) > dot(full, full) / 2
}

/** Where Map points are on a screen’s page. */
const onScreen = (page: Page, points: Point[]) =>
  page.evaluate((points) => {
    const { left, top } = document.querySelector('canvas')!.getBoundingClientRect()
    return points.map((p) => {
      const { x, y } = window.__tokenLayer!.view.toGlobal(p)
      return { x: left + x, y: top + y }
    })
  }, points)

/** The pixels within `reach` of a page point, along `step`: across a line, what it is made of. */
async function across(page: Page, dm: Page, at: Point, step: Point, reach = 8) {
  return pixelsAt(page, dm, Array.from({ length: reach * 2 + 1 }, (_, i) => ({ x: at.x + step.x * (i - reach), y: at.y + step.y * (i - reach) })))
}

/** How many separate bits of a colour there are in a row of pixels. */
const bits = (row: number[][], hex: string) => row.filter((p, i) => tinted(p, hex) && !(i > 0 && tinted(row[i - 1], hex))).length

/** How many pixels across a line are its colour, and whether it is dark just past them on both sides (a pixel between may be half of each). */
function lineIn(row: number[][], hex: string) {
  const own = row.map((p) => is(p, hex))
  const [first, last] = [own.indexOf(true), own.lastIndexOf(true)]
  const edge = (...at: number[]) => at.some((i) => row[i] && dark(row[i]))
  return first < 0 ? { px: 0, edged: false } : { px: last - first + 1, edged: edge(first - 1, first - 2) && edge(last + 1, last + 2) }
}

/** The pixels along a line `inward` screen pixels in from the page segment a-b (clockwise outline), clear of its ends. */
async function rowAlong(dm: Page, a: Point, b: Point, inward: number) {
  const length = Math.hypot(b.x - a.x, b.y - a.y)
  const u = { x: (b.x - a.x) / length, y: (b.y - a.y) / length }
  const row = Array.from({ length: Math.floor(length) - 24 }, (_, i) => ({ x: a.x + u.x * (i + 12) - u.y * inward, y: a.y + u.y * (i + 12) + u.x * inward }))
  return pixelsAt(dm, dm, row)
}

/** How often a colour shows along that line. */
const along = async (dm: Page, a: Point, b: Point, inward: number, hex: string) => bits(await rowAlong(dm, a, b, inward), hex)

/** The whole dashes of a colour in a row of pixels, each from its first pixel to its last. */
function dashesIn(row: number[][], hex: string) {
  const own = row.map((p) => tinted(p, hex))
  const starts = own.flatMap((is, i) => (is && i > 0 && !own[i - 1] ? [i] : []))
  return starts.map((from) => [from, own.indexOf(false, from) - 1]).filter(([, to]) => to >= 0)
}

/** How many pixels wide a colour is across a Path's last stretch, at each pixel back along `back` from `skip` Map pixels before its `end`. */
async function pathWidths(page: Page, dm: Page, end: Point, back: Point, skip: number, hex: string) {
  const [at, from] = await onScreen(page, [end, { x: end.x + back.x * skip, y: end.y + back.y * skip }])
  const start = Math.hypot(from.x - at.x, from.y - at.y)
  const steps = Array.from({ length: 30 }, (_, i) => start + i)
  const rows = steps.flatMap((d) => Array.from({ length: 31 }, (_, k) => ({ x: at.x + back.x * d + back.y * (k - 15), y: at.y + back.y * d + back.x * (k - 15) })))
  const pixels = await pixelsAt(page, dm, rows)
  return steps.map((_, i) => pixels.slice(i * 31, (i + 1) * 31).filter((p) => is(p, hex)).length)
}

/** Those widths are an arrowhead's: it widens from its tip to its back, then only the dashed line goes on. */
function expectArrowhead(wide: number[]) {
  const widest = wide.indexOf(Math.max(...wide))
  expect(widest).toBeGreaterThan(10)
  expect(wide[widest - 10]).toBeLessThan(wide[widest] / 2)
  expect(Math.max(...wide.slice(widest + 3))).toBeLessThanOrEqual(5)
}

const dispatch = (dm: Page, command: Command) =>
  dm.evaluate(async (command) => {
    const r = await window.dndSplitter.dispatch(command)
    if (!r.ok) throw new Error(r.error)
    return r.result.createdId
  }, command)

async function paleMap(app: ElectronApplication, dm: Page, width = 1400, height = 700) {
  await resizeDm(app, dm, 1500, 900)
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' }), [...solidPng(width, height, PALE)])
  await dispatch(dm, { type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
  await dispatch(dm, { type: 'setGridOverlay', screen: 'dm', visible: false })
  await dispatch(dm, { type: 'fitTableViewRectToMap' })
  await mapFollowed(dm)
}

const rectangle = (x: number, y: number, right: number, bottom: number): Point[] => [{ x, y }, { x: right, y }, { x: right, y: bottom }, { x, y: bottom }]

const shoot = async (page: Page, name: string, clip?: { x: number; y: number; width: number; height: number }) => {
  if (shots) await page.screenshot({ path: `${shots}/forged-${name}.png`, clip })
}

/** Turns the wheel over a page point. */
async function zoomBy(dm: Page, at: Point, deltaY: number) {
  await dm.mouse.move(at.x, at.y)
  const zoom = () => dm.evaluate(() => window.__tokenLayer!.view.worldTransform.a)
  const before = await zoom()
  await dm.mouse.wheel(0, deltaY)
  await expect.poll(zoom).not.toBe(before)
}

test('a hidden Area has ticks inside its outline, an Inverse Area outside; a revealed one has none (#428)', () =>
  withApp(async (app, dm) => {
    await paleMap(app, dm)
    /** The ends of an outline's first side, on the page. */
    const edge = async (outline: Point[]) => (await onScreen(dm, outline.slice(0, 2))) as [Point, Point]
    const area = async (name: string, points: Point[], { revealed = false, inverse = false } = {}) => {
      const id = await dispatch(dm, { type: 'addArea', name, shapes: [{ kind: 'polygon', points: points.map((p) => ({ ...p, offGrid: true })) }], inverse })
      if (revealed) await dispatch(dm, { type: 'setRevealed', areaIds: [id!], revealed: true })
      return points
    }
    const cellar = await area('Cellar', rectangle(490, 455, 770, 595), { inverse: true })
    await dm.mouse.move(0, 0)
    await expect.poll(async () => along(dm, ...(await edge(cellar)), -5, C.hidden)).toBeGreaterThan(8)
    await shoot(dm, 'inverse-area-hidden')
    const hall = await area('Hall', rectangle(70, 70, 350, 210), { revealed: true })
    const vault = await area('Vault', rectangle(490, 70, 770, 210))
    const needle = await area('Needle', [{ x: 70, y: 300 }, { x: 490, y: 325 }, { x: 70, y: 350 }])
    const closet = await area('Closet', rectangle(560, 300, 584, 324))
    const clearing = await area('Clearing', rectangle(70, 455, 350, 595), { revealed: true, inverse: true })
    const spit = await area('Spit', [{ x: 840, y: 90 }, { x: 1260, y: 115 }, { x: 840, y: 140 }], { inverse: true })
    const well = await area('Well', rectangle(910, 300, 934, 324), { inverse: true })
    const ticks = async (outline: Point[], inward: number, colour: string) => {
      const [a, b] = await edge(outline)
      return along(dm, a, b, inward, colour)
    }
    // The ticks come and go along the top edge, 5 px inside it.
    await expect.poll(() => ticks(vault, 5, C.hidden)).toBeGreaterThan(8)
    await shoot(dm, 'areas')
    const [corner, far] = await edge(vault)
    // One about every 14 px, and none outside.
    expect(Math.abs((await ticks(vault, 5, C.hidden)) - (far.x - corner.x - 24) / 14)).toBeLessThan(2)
    expect(await ticks(vault, -5, C.hidden)).toBe(0)
    for (const side of [5, -5]) expect(await ticks(hall, side, C.revealed)).toBe(0)
    // Both outlines are unbroken.
    expect(await ticks(hall, 0, C.revealed)).toBe(1)
    expect(await ticks(vault, 0, C.hidden)).toBe(1)

    // An Inverse Area's outline is a line of long dashes, each with several ticks on the side it hides and none in the gaps.
    const [cellarTop, clearingTop] = [await edge(cellar), await edge(clearing)]
    const dashes = dashesIn(await rowAlong(dm, ...cellarTop, 0), C.hidden)
    const above = await rowAlong(dm, ...cellarTop, -5)
    expect(dashes.length).toBeGreaterThan(1)
    for (const [from, to] of dashes) {
      expect(to - from).toBeGreaterThan(24)
      expect(bits(above.slice(from, to + 1), C.hidden)).toBeGreaterThanOrEqual(3)
    }
    dashes.slice(1).forEach(([from], i) => {
      const gap = [dashes[i][1] + 1, from]
      expect(gap[1] - gap[0]).toBeGreaterThan(4)
      expect(bits(above.slice(...gap), C.hidden)).toBe(0)
    })
    expect(await ticks(cellar, 5, C.hidden)).toBe(0)
    // Revealed, it is the same dashed line without ticks.
    const plain = dashesIn(await rowAlong(dm, ...clearingTop, 0), C.revealed)
    expect(plain).toHaveLength(dashes.length)
    plain.forEach(([from, to], i) => expect(Math.abs(to - from - (dashes[i][1] - dashes[i][0]))).toBeLessThanOrEqual(2))
    for (const side of [5, -5]) expect(await ticks(clearing, side, C.revealed)).toBe(0)

    // Nothing sticks out of the hidden side at a sharp corner or of a very small Area: its colour is nowhere past the
    // outline's own line. The hidden side of an Inverse Area is outside.
    for (const [outline, side] of [[needle, 1], [closet, 1], [spit, -1], [well, -1]] as const) {
      const page = await onScreen(dm, outline)
      const [xs, ys] = [page.map((p) => p.x), page.map((p) => p.y)]
      const grid: Point[] = []
      for (let x = Math.min(...xs) - 12; x <= Math.max(...xs) + 12; x++) for (let y = Math.min(...ys) - 12; y <= Math.max(...ys) + 12; y++) grid.push({ x, y })
      const pixels = await pixelsAt(dm, dm, grid)
      const beyond = (p: Point) =>
        side * Math.max(...page.map((a, i) => {
          const b = page[(i + 1) % page.length]
          return ((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) / Math.hypot(b.x - a.x, b.y - a.y)
        }))
      const drawn = grid.filter((_, i) => tinted(pixels[i], C.hidden))
      // Pointed corners reach a little further than the line is wide.
      expect(drawn.filter((p) => beyond(p) > 2.5)).toEqual([])
      // Its ticks are there: the colour also shows clear of the outline, on the hidden side.
      expect(drawn.filter((p) => beyond(p) < -3).length).toBeGreaterThan(3)
    }

    /** A line's colour and dark edge across it, counted in pixels. */
    const thickness = async (outline: Point[], colour: string) => {
      const [a, b] = await edge(outline)
      const row = await across(dm, dm, { x: (a.x + b.x) / 2, y: a.y }, { x: 0, y: 1 })
      const { px, edged } = lineIn(row, colour)
      expect(edged, `dark on both sides of ${row.join(' ')}`).toBe(true)
      expect(is(row[0], '#ece2c8') && is(row.at(-1)!, '#ece2c8'), `the Map beside it ${row.join(' ')}`).toBe(true)
      return px
    }
    const thin = await thickness(hall, C.revealed)
    expect(thin).toBeGreaterThanOrEqual(1)
    expect(thin).toBeLessThanOrEqual(3)

    // Zoomed in on the Hall, its line is as thick as before.
    const [hallTop] = await onScreen(dm, [{ x: 210, y: 90 }])
    await zoomBy(dm, hallTop, -800)
    await expect.poll(async () => Math.abs((await thickness(hall, C.revealed)) - thin)).toBeLessThanOrEqual(1)

    // Panned to the Vault, which was far out of view: its ticks are there too, still 14 px apart.
    const canvas = (await dm.locator('.map-host canvas').boundingBox())!
    const middle = { x: canvas.x + canvas.width / 2, y: canvas.y + canvas.height / 2 }
    for (let i = 0; i < 12; i++) {
      const [at] = await onScreen(dm, [{ x: 630, y: 70 }])
      const by = { x: Math.max(-canvas.width / 3, Math.min(canvas.width / 3, middle.x - at.x)), y: Math.max(-canvas.height / 3, Math.min(canvas.height / 3, middle.y - at.y)) }
      if (Math.hypot(by.x, by.y) < 2) break
      await dm.mouse.move(middle.x, middle.y)
      await dm.mouse.down({ button: 'right' })
      await dm.mouse.move(middle.x + by.x, middle.y + by.y, { steps: 4 })
      await dm.mouse.up({ button: 'right' })
    }
    await dm.mouse.move(0, 0)
    const [left, right] = await onScreen(dm, [{ x: 600, y: 70 }, { x: 660, y: 70 }])
    await expect.poll(async () => Math.abs((await along(dm, left, right, 5, C.hidden)) - (right.x - left.x - 24) / 14)).toBeLessThan(2)
    await shoot(dm, 'areas-zoomed')
  }))

/** Turns the wheel to and fro over a page point, a step every 30 ms, until the returned function is called: the DM goes on zooming. */
async function keepZooming(dm: Page, at: Point) {
  await dm.evaluate(({ x, y }) => {
    let by = 1
    const step = () => document.querySelector('.map-host canvas')!.dispatchEvent(new WheelEvent('wheel', { clientX: x, clientY: y, deltaY: (by = -by), bubbles: true, cancelable: true }))
    Object.assign(window, { zooming: setInterval(step, 30) })
    step()
  }, at)
  return () => dm.evaluate(() => clearInterval((window as unknown as { zooming: number }).zooming))
}

test('while the DM zooms a Map with very many hidden Areas their ticks wait and their outlines stay; a few Areas keep their ticks (#364)', () =>
  withApp(async (app, dm) => {
    await paleMap(app, dm)
    /** Hides cells of 20 to a row, by number. */
    const hide = (from: number, to: number) =>
      dm.evaluate(
        async ([from, to]) => {
          for (let i = from; i < to; i++) {
            const [x, y] = [70 * (i % 20), 70 * Math.floor(i / 20)]
            const points = [[7, 7], [63, 7], [63, 63], [7, 63]].map(([dx, dy]) => ({ x: x + dx, y: y + dy, offGrid: true }))
            const r = await window.dndSplitter.dispatch({ type: 'addArea', name: `Cell ${i}`, shapes: [{ kind: 'polygon', points }] })
            if (!r.ok) throw new Error(r.error)
          }
        },
        [from, to],
      )
    /** The ticks under the top of cell 110, in the middle, and how many pixels thick that top is. */
    const cell = async () => {
      const [a, b] = await onScreen(dm, [{ x: 707, y: 357 }, { x: 763, y: 357 }])
      const row = await pixelsAt(dm, dm, Array.from({ length: Math.floor(b.x - a.x) - 12 }, (_, i) => ({ x: a.x + 6 + i, y: a.y + 5 })))
      // Clear of the ticks, which are below it.
      const line = await across(dm, dm, { x: (a.x + b.x) / 2, y: a.y - 2 }, { x: 0, y: 1 }, 3)
      return { ticks: bits(row, C.hidden), outline: line.filter((p) => tinted(p, C.hidden)).length }
    }
    const [at] = await onScreen(dm, [{ x: 700, y: 350 }])

    await hide(100, 140)
    await dm.mouse.move(0, 0)
    await expect.poll(async () => (await cell()).ticks).toBeGreaterThan(1)
    const { outline } = await cell()
    expect(outline).toBeGreaterThanOrEqual(2)
    let stop = await keepZooming(dm, at)
    for (let i = 0; i < 4; i++) expect((await cell()).ticks).toBeGreaterThan(1)
    if (shots) await shoot(dm, 'some-areas-zooming')
    await stop()

    await hide(0, 100)
    await hide(140, 200)
    await expect.poll(async () => (await cell()).ticks).toBeGreaterThan(1)
    stop = await keepZooming(dm, at)
    await expect.poll(async () => (await cell()).ticks).toBe(0)
    if (shots) await shoot(dm, 'many-areas-zooming')
    expect(await cell()).toEqual({ ticks: 0, outline })
    await stop()
    // They are back by themselves.
    await expect.poll(async () => (await cell()).ticks, { timeout: 2000 }).toBeGreaterThan(1)
    if (shots) await shoot(dm, 'many-areas-zoomed')
  }))

test('the Path ends in an arrowhead along its last stretch, on the DM View only (#428)', () =>
  withApp(async (app, dm) => {
    await paleMap(app, dm)
    const all = await dispatch(dm, { type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 1400, y: 700 } }] })
    await dispatch(dm, { type: 'setRevealed', areaIds: [all!], revealed: true })
    const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', colour: '#5b8c3a', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
    const across = await dispatch(dm, { type: 'addToken', statBlock: goblin, at: { x: 175, y: 175 } })
    const up = await dispatch(dm, { type: 'addToken', statBlock: { ...goblin, id: 'boss' }, at: { x: 875, y: 175 } })
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await dispatch(dm, { type: 'send' })
    await expect.poll(() => player.evaluate(() => window.__playerModel?.tokens.length)).toBe(2)
    // Down, then right; and right, then up.
    await dispatch(dm, { type: 'moveTokenAlongPath', tokenId: across!, waypoints: [{ x: 175, y: 455 }, { x: 595, y: 455 }] })
    await dispatch(dm, { type: 'moveTokenAlongPath', tokenId: up!, waypoints: [{ x: 1225, y: 595 }, { x: 1225, y: 175 }] })
    await mapFollowed(dm)

    // From the Token's edge.
    const widths = (page: Page, end: Point, back: Point) => pathWidths(page, dm, end, back, 35, C.path)
    for (const [end, back] of [[{ x: 595, y: 455 }, { x: -1, y: 0 }], [{ x: 1225, y: 175 }, { x: 0, y: 1 }]] as const) {
      await expect.poll(async () => Math.max(...(await widths(dm, end, back)))).toBeGreaterThan(11)
      expectArrowhead(await widths(dm, end, back))
      // Players never see a Path (ADR-0026).
      expect(Math.max(...(await widths(player, end, back)))).toBe(0)
    }
    await shoot(dm, 'path')

    // A dark edge along a dash, on both sides.
    const [start] = await onScreen(dm, [{ x: 175, y: 455 }])
    const around = await pixelsAt(dm, dm, Array.from({ length: 40 * 17 }, (_, i) => ({ x: start.x + 20 + (i % 40), y: start.y - 8 + Math.floor(i / 40) })))
    const rowIs = (y: number, what: (p: number[]) => boolean) => around.slice(y * 40, (y + 1) * 40).filter(what).length
    const line = Array.from({ length: 17 }, (_, y) => rowIs(y, (p) => is(p, C.path)))
    const first = line.findIndex((n) => n > 10)
    const last = line.map((n) => n > 10).lastIndexOf(true)
    expect(first).toBeGreaterThan(0)
    const edge = (...rows: number[]) => Math.max(...rows.map((y) => rowIs(y, dark)))
    expect(edge(first - 1, first - 2)).toBeGreaterThan(10)
    expect(edge(last + 1, last + 2)).toBeGreaterThan(10)
  }))

test('a Path being drawn has its arrowhead too, along the stretch to the mouse (#428)', () =>
  withApp(async (app, dm) => {
    await paleMap(app, dm)
    // The first Token opens the Combat Tracker, which moves the Map.
    await openNarrowCombatTracker(dm)
    const all = await dispatch(dm, { type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 1400, y: 700 } }] })
    await dispatch(dm, { type: 'setRevealed', areaIds: [all!], revealed: true })
    await dispatch(dm, { type: 'addToken', statBlock: { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', colour: '#5b8c3a' }, at: { x: 175, y: 175 } })
    await mapFollowed(dm)
    const hover = async (at: Point) => {
      await mapFollowed(dm)
      const [page] = await onScreen(dm, [at])
      await dm.mouse.move(page.x, page.y)
    }
    const click = async (at: Point) => {
      await hover(at)
      await dm.mouse.down()
      await dm.mouse.up()
    }
    await click({ x: 175, y: 175 })
    await expect(dm.getByRole('region', { name: 'Detail window' })).toContainText('Goblin 1')
    await dm.keyboard.press('w')
    await expect(dm.getByRole('button', { name: 'Path' })).toHaveAttribute('aria-pressed', 'true')

    const [right, down] = [{ x: 1, y: 0 }, { x: 0, y: 1 }]
    const back = (p: Point) => ({ x: -p.x, y: -p.y })
    const arrowAt = async (end: Point, along: Point) => {
      const widths = () => pathWidths(dm, dm, end, back(along), 0, C.selection)
      await expect.poll(async () => Math.max(...(await widths())), { message: `the arrowhead at ${end.x}, ${end.y}` }).toBeGreaterThan(11)
      expectArrowhead(await widths())
    }
    // Before the first click it already points to the mouse.
    await hover({ x: 175, y: 455 })
    await arrowAt({ x: 175, y: 455 }, down)
    // On a waypoint just clicked its tip is not under a dot.
    await click({ x: 175, y: 455 })
    await arrowAt({ x: 175, y: 455 }, down)
    // Moving on, it turns with the last stretch; only a dot stays at the waypoint.
    await hover({ x: 595, y: 455 })
    await arrowAt({ x: 595, y: 455 }, right)
    expect(Math.max(...(await pathWidths(dm, dm, { x: 175, y: 455 }, back(down), 0, C.selection)).slice(6))).toBeLessThanOrEqual(5)
    await shoot(dm, 'path-drawing')
    await dm.keyboard.press('Escape')
    await hover({ x: 175, y: 175 })
    await expect.poll(async () => Math.max(...(await pathWidths(dm, dm, { x: 595, y: 455 }, back(right), 0, C.selection)))).toBe(0)
  }))

test('the Table View rectangle has heavy corners, a thick top and its text in a tab, zoomed or not (#428)', () =>
  withApp(async (app, dm) => {
    // Bigger than the rectangle, so all its sides are on the light Map.
    await paleMap(app, dm, 2100, 1400)
    const all = await dispatch(dm, { type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 2100, y: 1400 } }] })
    await dispatch(dm, { type: 'setRevealed', areaIds: [all!], revealed: true })
    const rectOf = () =>
      dm.evaluate(
        () =>
          new Promise<{ x: number; y: number; width: number; height: number }>((done) => {
            const stop = window.dndSplitter.onDmModel((m) => (stop(), done(m.tableViewRect.mapRect)))
            window.dndSplitter.ready()
          }),
      )
    const check = async (colour: string, name: string) => {
      const r = await rectOf()
      const [a, b] = await onScreen(dm, [{ x: r.x, y: r.y }, { x: r.x + r.width, y: r.y + r.height }])
      const thick = async (at: Point, step: Point) => {
        const { px, edged } = lineIn(await across(dm, dm, at, step, 10), colour)
        return edged ? (px >= 5 && px <= 7 ? 'heavy' : px >= 1 && px <= 3 ? 'light' : px) : 'no dark edge'
      }
      const down = { x: 0, y: 1 }
      const right = { x: 1, y: 0 }
      const half = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      await expect.poll(() => thick({ x: half.x, y: b.y }, down), { message: `${name}: the bottom` }).toBe('light')
      await shoot(dm, `table-view-${name}`)
      expect(await thick({ x: b.x, y: half.y }, right)).toBe('light')
      // The top of the glass is thick all along, the other sides only at the corners (the Send box covers one).
      expect(await thick({ x: b.x - 50, y: a.y }, down)).toBe('heavy')
      expect(await thick({ x: a.x + 50, y: b.y }, down)).toBe('light')
      expect(await thick({ x: a.x + 14, y: b.y }, down)).toBe('heavy')
      expect(await thick({ x: a.x, y: b.y - 14 }, right)).toBe('heavy')
      expect(await thick({ x: b.x, y: a.y + 16 }, right)).toBe('heavy')
      expect(await thick({ x: a.x, y: a.y + 16 }, right)).toBe('heavy')
      // Dark text on a tab in the rectangle's colour, just above its top left corner.
      const tab = await pixelsAt(dm, dm, Array.from({ length: 200 * 20 }, (_, i) => ({ x: a.x + 2 + (i % 200), y: a.y - 24 + Math.floor(i / 200) })))
      expect(tab.filter((p) => is(p, colour)).length / tab.length).toBeGreaterThan(0.55)
      expect(tab.filter(dark).length / tab.length).toBeGreaterThan(0.05)
    }
    await dispatch(dm, { type: 'zoomTableViewRect', zoom: 1 })
    await dispatch(dm, { type: 'centreTableViewRect', centre: { x: 1050, y: 700 } })
    await check(C.tableView, 'table-scale')
    await dispatch(dm, { type: 'zoomTableViewRect', zoom: 0.8 })
    await check(C.zoomed, 'zoomed')
  }))

test('the placer and a Ping have a dark edge on both screens (#428)', () =>
  withApp(async (app, dm) => {
    await paleMap(app, dm)
    const all = await dispatch(dm, { type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 1400, y: 700 } }] })
    await dispatch(dm, { type: 'setRevealed', areaIds: [all!], revealed: true })
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await dispatch(dm, { type: 'send' })
    await expect.poll(() => player.evaluate(() => window.__playerModel?.areas[0]?.fogged)).toBe(false)
    await mapFollowed(dm)

    await pickEffectMarkerTool(dm, 'Cube')
    const [from, to] = await onScreen(dm, [{ x: 350, y: 350 }, { x: 630, y: 350 }])
    await dm.mouse.move(from.x, from.y)
    await dm.mouse.down()
    await dm.mouse.move(to.x, to.y, { steps: 3 })
    // Its far side is an upright line at x 630, clear of the Origin.
    for (const page of [dm, player]) {
      const edges = async () => {
        const [at] = await onScreen(page, [{ x: 630, y: 290 }])
        return lineIn(await across(page, dm, at, { x: 1, y: 0 }, 12), C.placer).edged
      }
      await expect.poll(edges).toBe(true)
    }
    await shoot(dm, 'placer-dm')
    await shoot(player, 'placer-table')
    await dm.keyboard.press('Escape')
    await dm.mouse.up()
    await dm.keyboard.press('Escape')
    await expect(dm.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Select', exact: true })).toHaveAttribute('aria-pressed', 'true')

    for (const page of [dm, player]) {
      const [at, square] = await onScreen(page, [{ x: 1050, y: 350 }, { x: 1120, y: 350 }])
      const size = square.x - at.x
      const row = Array.from({ length: Math.floor(size * 2) }, (_, i) => ({ x: at.x + i, y: at.y }))
      const darkest = async () => Math.min(...(await pixelsAt(page, dm, row)).map((p) => Math.max(...p)))
      await expect.poll(darkest).toBeGreaterThan(200)
      await dispatch(dm, { type: 'ping', target: { point: { x: 1050, y: 350 } } })
      // The rings themselves are light, so what is dark is their edge.
      await expect.poll(darkest, { intervals: [0, 20, 50], timeout: 2000 }).toBeLessThan(130)
      await shoot(page, page === dm ? 'ping-dm' : 'ping-table')
    }
  }))

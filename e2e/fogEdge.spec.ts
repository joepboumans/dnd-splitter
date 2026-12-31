import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import type { Command, FogEdge, Point } from '../src/core/types'
import { openAreas, openFile, openTableViewSettings, readUnsent } from './dmPanels'
import { followSends, mapFit, showTableViewWindow, unsent, windowFor, withApp } from './electronApp'
import { canvasPicture, dispatch as dispatchTo, onScreen, pixelsAt, playerRow } from './pixels'
import { solidPng } from './pngFixture'

// 30 x 20 Squares of 70 px. The Map is pale so the dark Fog, its wisps included, is told apart from it by brightness.
const MAP = { width: 2100, height: 1400 }
const PALE: [number, number, number] = [230, 230, 230]
/** Brighter than any Fog, mist wisps included. */
const FOG_AT_MOST = 80
/** Darker than any Map pixel. */
const MAP_AT_LEAST = 215
/** The revealed Area, 4 Squares wide, centred in the Table View rectangle. */
const AREA = { from: { x: 1050, y: 560 }, to: { x: 1330, y: 840 } }
const AREA_SQUARES = 4

/** The green channel of every pixel along a row of the Table View window, at a fraction of its height. */
async function playerGreens(player: Page, dm: Page, fy: number): Promise<number[]> {
  return (await playerRow(player, dm, fy)).map((rgb) => rgb[1])
}

/** Where Map points are on the Table View window, in the pixels of its screenshot. */
async function playerSpot(player: Page): Promise<(p: Point) => Point> {
  const { screen, tableViewRect, display } = await player.evaluate(() => ({
    screen: { width: innerWidth, height: innerHeight },
    tableViewRect: window.__playerModel!.tableViewRect.mapRect,
    display: window.__playerModel!.display,
  }))
  const fit = Math.min(screen.width / display.widthPx, screen.height / display.heightPx)
  const perMapPx = (display.widthPx * fit) / tableViewRect.width
  return (p) => ({
    x: screen.width / 2 + (p.x - tableViewRect.x - tableViewRect.width / 2) * perMapPx,
    y: screen.height / 2 + (p.y - tableViewRect.y - tableViewRect.height / 2) * perMapPx,
  })
}

test.setTimeout(180_000)

interface Ramp {
  /** Pixels between the last Fog pixel and the first Map pixel. */
  width: number
  /** Where the ramp is along the row. */
  centre: number
  /** The last pixel that is all Fog. */
  fog: number
}

/** The first ramp from Map out to Fog, going rightwards from `start` on the Map, or leftwards when `step` is -1. */
function rampFrom(row: number[], start: number, step: 1 | -1): Ramp {
  let lastMap = start
  while (row[lastMap + step] >= MAP_AT_LEAST) lastMap += step
  let firstFog = lastMap + step
  while (firstFog >= 0 && firstFog < row.length && row[firstFog] > FOG_AT_MOST) firstFog += step
  return { width: Math.abs(firstFog - lastMap) - 1, centre: (firstFog + lastMap) / 2, fog: firstFog }
}

test('a revealed Area has a Fog Edge on the Table View window: at softness 0.2 a short ramp from Fog to Map inside its outline, narrower than half a Square', () =>
  withApp(async (app, dm) => {
    const png = [...solidPng(MAP.width, MAP.height, PALE)]
    await dm.evaluate(
      async ({ bytes, area }) => {
        const api = window.dndSplitter
        await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Fog Edge' })
        await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
        await api.dispatch({ type: 'setFogEdge', changes: { softness: 0.2 } })
        await api.dispatch({ type: 'addArea', name: 'Room', shapes: [{ kind: 'rectangle', ...area }] })
        await api.dispatch({ type: 'centreTableViewRect', centre: { x: (area.from.x + area.to.x) / 2, y: (area.from.y + area.to.y) / 2 } })
      },
      { bytes: png, area: AREA },
    )
    await (await openAreas(dm)).getByRole('button', { name: 'Reveal Room' }).click()
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()

    // Once the reveal has faded in, the Area's middle shows the Map and the Table View window's left edge shows Fog.
    await expect
      .poll(
        async () => {
          const row = await playerGreens(player, dm, 0.5)
          return row[Math.round(row.length / 2)] >= MAP_AT_LEAST && row[Math.round(row.length * 0.05)] <= FOG_AT_MOST
        },
        { timeout: 10_000 },
      )
      .toBe(true)

    const row = await playerGreens(player, dm, 0.5)
    const middle = Math.round(row.length / 2)
    const left = rampFrom(row, middle, -1)
    const right = rampFrom(row, middle, 1)
    const squarePx = (right.centre - left.centre) / AREA_SQUARES
    // The ramp's midpoints are a Square apart for each of the Area's Squares: the edges were found, not a stray pixel.
    expect(squarePx).toBeGreaterThan(10)

    // The whole ramp is inside the outline.
    const spot = await playerSpot(player)
    expect(left.fog).toBeGreaterThanOrEqual(spot(AREA.from).x - 1)
    expect(right.fog).toBeLessThanOrEqual(spot(AREA.to).x)

    for (const ramp of [left, right]) {
      // Not a cut: several intermediate colours between Fog and Map.
      expect(ramp.width).toBeGreaterThanOrEqual(3)
      // Narrow: well within half a Square.
      expect(ramp.width).toBeLessThan(squarePx / 2)
    }
  }))

/** Imports the pale Map with its Table View rectangle on the whole Map, and shows the Table View window. */
async function paleMap(app: ElectronApplication, dm: Page, { width, height } = MAP): Promise<{ player: Page; dispatch: (command: Command) => Promise<string | undefined>; send: () => Promise<void> }> {
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  const dispatch = (command: Command) =>
    dm.evaluate(async (command) => {
      const r = await window.dndSplitter.dispatch(command)
      if (!r.ok) throw new Error(r.error)
      return r.result.createdId
    }, command)
  const png = [...solidPng(width, height, PALE)]
  await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Fog Edge' }), png)
  await dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
  await dispatch({ type: 'fitTableViewRectToMap' })
  await showTableViewWindow(dm)
  const player = await windowFor(app, 'player.html')
  const sentArrived = await followSends(app, player)
  await dispatch({ type: 'send' })
  await sentArrived()
  const send = async () => {
    await dispatch({ type: 'send' })
    await sentArrived()
  }
  return { player, dispatch, send }
}

/** Points along a closed outline, `by` further right-hand of its direction (for a clockwise outline on screen: inside). */
function along(outline: Point[], by: number): Point[] {
  return outline.flatMap((a, i) => {
    const b = outline[(i + 1) % outline.length]
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    const u = { x: (b.x - a.x) / length, y: (b.y - a.y) / length }
    const n = Math.floor(length / 4)
    return Array.from({ length: n }, (_, k) => ({ x: a.x + u.x * (k + 0.5) * (length / n) - u.y * by, y: a.y + u.y * (k + 0.5) * (length / n) + u.x * by }))
  })
}

const square = (x: number, y: number, size: number): Point[] => [
  { x, y },
  { x: x + size, y },
  { x: x + size, y: y + size },
  { x, y: y + size },
]
const circle = (centre: Point, radius: number): Point[] =>
  Array.from({ length: 60 }, (_, k) => ({ x: centre.x + radius * Math.cos((k / 30) * Math.PI), y: centre.y + radius * Math.sin((k / 30) * Math.PI) }))

const STYLES: FogEdge['style'][] = ['plain', 'ragged', 'curling', 'tendrils']
const polygon = (points: Point[]) => ({ kind: 'polygon' as const, points })

test('no style of Fog Edge, however wide, lets the Map through outside an Area, a Clearing or an Inverse Area', () =>
  withApp(async (app, dm) => {
    const { player, dispatch, send } = await paleMap(app, dm)
    const room = square(210, 210, 420)
    const cave = [{ x: 980, y: 140 }, { x: 1330, y: 420 }, { x: 1190, y: 770 }, { x: 770, y: 630 }]
    const hidden = [square(350, 350, 210), [{ x: 1050, y: 490 }, { x: 1400, y: 700 }, { x: 1120, y: 910 }]]
    const clearing = { centre: { x: 1600, y: 1000 }, radius: 250 }
    const areaIds = [
      await dispatch({ type: 'addArea', name: 'Room', shapes: [polygon(room), polygon(cave)] }),
      await dispatch({ type: 'addArea', name: 'Outside', inverse: true, shapes: hidden.map(polygon) }),
    ] as string[]
    const check = async (outlines: Point[][], outward: number, open: Point) => {
      const spot = await playerSpot(player)
      // A screen pixel and a half out.
      const points = outlines.flatMap((outline) => along(outline.map(spot), outward * 1.5))
      // At the widest, and as sharp as it goes, where the least slip outward would show.
      for (const [style, width] of [...STYLES.map((style) => [style, 0.5] as const), ['plain', 0] as const]) {
        await dispatch({ type: 'setFogEdge', changes: { style } })
        await dispatch({ type: 'setFogEdge', changes: { softness: width, reach: width } })
        await send()
        expect(await player.evaluate(() => window.__playerModel!.fogEdge)).toMatchObject({ style, softness: width, reach: width })
        const [middle, ...outside] = await pixelsAt(player, dm, [spot(open), ...points])
        expect(middle[1], `${style} ${width}: what is revealed is shown`).toBeGreaterThanOrEqual(MAP_AT_LEAST)
        expect(Math.max(...outside.map((rgb) => rgb[1])), `${style} ${width}: Fog just outside`).toBeLessThanOrEqual(FOG_AT_MOST)
      }
    }
    await dispatch({ type: 'setRevealed', areaIds: [areaIds[0]], revealed: true })
    await dispatch({ type: 'addClearingStroke', stroke: { op: 'clear', kind: 'circle', ...clearing } })
    await check([room, cave, circle(clearing.centre, clearing.radius)], -1, { x: 420, y: 420 })

    await dispatch({ type: 'fogEverything' })
    await dispatch({ type: 'setRevealed', areaIds: [areaIds[0]], revealed: false })
    await dispatch({ type: 'setRevealed', areaIds: [areaIds[1]], revealed: true })
    await check(hidden, 1, { x: 1750, y: 300 })
  }))

test('on a large Map a wall a few Map pixels thin stays under Fog, and where Shapes meet there is no seam', () =>
  withApp(async (app, dm) => {
    const { player, dispatch, send } = await paleMap(app, dm, { width: 8192, height: 4096 })
    const at = (...points: [number, number][]) => ({ kind: 'polygon' as const, points: points.map(([x, y]) => ({ x, y, offGrid: true })) })
    const box = (x: number, y: number, right: number, bottom: number) => at([x, y], [right, y], [right, bottom], [x, bottom])
    // Between the rooms, a wall straight down of 3 Map pixels and a slanted one of about 2.
    const rooms = [box(3800, 1800, 4099, 2200), at([4102, 1800], [4300, 1800], [4307, 2200], [4102, 2200]), at([4302.5, 1800], [4500, 1800], [4500, 2200], [4309.5, 2200])]
    // Sharing edges exactly, a slanted one included; meeting halfway along an edge; and overlapping.
    const joined = [at([3800, 2300], [4100, 2300], [4001, 2500], [3800, 2500]), at([4100, 2300], [4301, 2397], [4001, 2500]), at([4100, 2300], [4500, 2300], [4500, 2493]), at([4301, 2397], [4500, 2493], [4500, 2500], [4001, 2500]), box(3800, 2480, 4500, 2600)]
    const rooms1 = (await dispatch({ type: 'addArea', name: 'Rooms', shapes: rooms }))!
    for (const [i, shape] of joined.entries()) await dispatch({ type: 'setRevealed', areaIds: [(await dispatch({ type: 'addArea', name: `Part ${i}`, shapes: [shape] }))!], revealed: true })
    const inverse = (await dispatch({ type: 'addArea', name: 'Outside', inverse: true, shapes: [box(4099, 1800, 4102, 2200), at([4300, 1800], [4302.5, 1800], [4309.5, 2200], [4307, 2200])] }))!
    await dispatch({ type: 'centreTableViewRect', centre: { x: 4150, y: 2200 } })
    const colours = async (points: Point[]) => {
      const spot = await playerSpot(player)
      return (await pixelsAt(player, dm, points.map(spot))).map((rgb) => rgb[1])
    }
    const down = (x: number, slant = 0) => Array.from({ length: 80 }, (_, k) => ({ x: x + (slant * (k + 2)) / 80, y: 1800 + ((k + 2) * 400) / 84 }))

    for (const areaId of [rooms1, inverse]) {
      await dispatch({ type: 'setRevealed', areaIds: [rooms1, inverse], revealed: false })
      await dispatch({ type: 'setRevealed', areaIds: [areaId], revealed: true })
      await dispatch({ type: 'setFogEdge', changes: { softness: 0 } })
      // As close as a whole Map pixel needs.
      await dispatch({ type: 'zoomTableViewRect', zoom: 2 })
      await dispatch({ type: 'centreTableViewRect', centre: { x: 4200, y: 2000 } })
      await send()
      const spot = await playerSpot(player)
      expect(spot({ x: 1, y: 0 }).x - spot({ x: 0, y: 0 }).x).toBeGreaterThan(1)
      const which = areaId === rooms1 ? 'Area' : 'Inverse Area'
      const visible = (points: Point[]) => points.filter((p) => p.y > 1850 && p.y < 2150)
      expect(Math.max(...(await colours(visible(down(4100.5))))), `${which}: the straight wall`).toBeLessThanOrEqual(FOG_AT_MOST)
      expect(Math.max(...(await colours(visible(down(4301.3, 7))))), `${which}: the slanted wall`).toBeLessThanOrEqual(FOG_AT_MOST)
      expect(Math.min(...(await colours(visible(down(4085))))), `${which}: beside the wall`).toBeGreaterThanOrEqual(MAP_AT_LEAST)
      // The outline itself is where it was drawn, not a mask texel further in.
      const perMapPx = spot({ x: 1, y: 0 }).x - spot({ x: 0, y: 0 }).x
      expect(Math.min(...(await colours(visible(down(4099 - 1 / perMapPx))))), `${which}: right beside the wall`).toBeGreaterThanOrEqual(MAP_AT_LEAST)
    }

    await dispatch({ type: 'setRevealed', areaIds: [inverse], revealed: false })
    await dispatch({ type: 'centreTableViewRect', centre: { x: 4150, y: 2430 } })
    await dispatch({ type: 'setFogEdge', changes: { style: 'curling' } })
    await dispatch({ type: 'setFogEdge', changes: { softness: 0.5, reach: 0.5 } })
    await send()
    // Further than the Fog Edge reaches from where nothing is revealed, along and around every line the parts meet on.
    const meeting: [Point, Point][] = [
      [{ x: 4072, y: 2380 }, { x: 4022, y: 2490 }],
      [{ x: 4200, y: 2430 }, { x: 4030, y: 2490 }],
      [{ x: 4200, y: 2390 }, { x: 4420, y: 2460 }],
      [{ x: 3880, y: 2500 }, { x: 4420, y: 2500 }],
    ]
    const near = meeting.flatMap(([a, b]) => Array.from({ length: 60 }, (_, k) => [-3, -1, 0, 1, 3].map((off) => ({ x: a.x + ((b.x - a.x) * k) / 59 + off, y: a.y + ((b.y - a.y) * k) / 59 + off }))).flat())
    expect(Math.min(...(await colours(near)))).toBeGreaterThanOrEqual(MAP_AT_LEAST)
  }))

test('the Map edge has no Fog Edge, also where a room meets it inside the Shape of an Inverse Area that crosses it', () =>
  withApp(async (app, dm) => {
    const { player, dispatch, send } = await paleMap(app, dm)
    const id = (await dispatch({ type: 'addArea', name: 'Outside', inverse: true, shapes: [polygon([{ x: -280, y: 420 }, { x: 560, y: 420 }, { x: 560, y: 980 }, { x: -280, y: 980 }])] }))!
    const room = (await dispatch({ type: 'addArea', name: 'Gatehouse', shapes: [polygon(square(0, 490, 420))] }))!
    await dispatch({ type: 'setBackdropColour', colour: '#e6e6e6' })
    await dispatch({ type: 'setRevealed', areaIds: [id, room], revealed: true })
    await dispatch({ type: 'setFogEdge', changes: { softness: 0.5 } })
    await dispatch({ type: 'centreTableViewRect', centre: { x: 0, y: 700 } })
    const greens = async (points: Point[]) => {
      const spot = await playerSpot(player)
      return (await pixelsAt(player, dm, points.map(spot))).map((rgb) => rgb[1])
    }
    const edge = (x: number, from: number, to: number) => Array.from({ length: 40 }, (_, k) => ({ x, y: from + ((to - from) * k) / 39 }))
    await send()
    expect(Math.min(...(await greens(edge(4, 560, 840)))), 'the room at the Map edge').toBeGreaterThanOrEqual(MAP_AT_LEAST)
    expect(Math.max(...(await greens(edge(-4, 440, 960)))), 'past the Map edge').toBeLessThanOrEqual(FOG_AT_MOST)
    expect(Math.max(...(await greens(edge(-40, 440, 960)))), 'further past it').toBeLessThanOrEqual(FOG_AT_MOST)
    expect(Math.min(...(await greens([{ x: -4, y: 350 }, { x: 4, y: 350 }])))).toBeGreaterThanOrEqual(MAP_AT_LEAST)

    // A Clearing there, instead of an Area.
    await dispatch({ type: 'setRevealed', areaIds: [room], revealed: false })
    await dispatch({ type: 'addClearingStroke', stroke: { op: 'clear', kind: 'rectangle', x: -100, y: 490, width: 520, height: 420 } })
    await send()
    expect(Math.min(...(await greens(edge(4, 560, 840)))), 'the Clearing at the Map edge').toBeGreaterThanOrEqual(MAP_AT_LEAST)
    expect(Math.max(...(await greens(edge(-4, 440, 960)))), 'past the Map edge').toBeLessThanOrEqual(FOG_AT_MOST)
  }))

for (const scale of [1, 1.5])
  test(`wherever in a pixel the Map edge falls, players see no hidden Map along it, nor Fog over what is revealed up to it, at ${scale * 100}%`, () =>
    withApp(async (app, dm) => {
      await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Green' }), [...solidPng(700, 700, [0, 255, 0])])
      const box = (x: number, y: number, width: number, height: number) => polygon([{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }])
      // Two halls that cross in the middle of the Map.
      const halls = await dispatchTo(dm, { type: 'addArea', name: 'Halls', shapes: [box(280, 0, 140, 700), box(0, 280, 700, 140)] })
      await dispatchTo(dm, { type: 'setRevealed', areaIds: [halls], revealed: true })
      await dispatchTo(dm, { type: 'setBackdropColour', colour: '#0000ff' })
      await dispatchTo(dm, { type: 'fitTableViewRectToMap' })
      await showTableViewWindow(dm)
      const player = await windowFor(app, 'player.html')
      const sent = await followSends(app, player)
      const around = await dispatchTo(dm, { type: 'addArea', name: 'Around', inverse: true, shapes: [box(0, 0, 700, 700)] })
      await dispatchTo(dm, { type: 'setRevealed', areaIds: [around], revealed: true })
      for (const past of ['the Backdrop', 'nothing']) {
        if (past === 'nothing') await dispatchTo(dm, { type: 'removeArea', areaId: around })
        /** The least of a pixel the Map covered in part, by side. */
        const least = { left: 1, right: 1, top: 1, bottom: 1 }
        let perMapPx = 1
        // The whole Map is as high as the window, so its top and its bottom come into view one after the other. Each time a quarter of a pixel further.
        for (const y of [250, 450])
          for (const off of [0, 0.25, 0.5, 0.75]) {
            await dispatchTo(dm, { type: 'centreTableViewRect', centre: { x: 350 + off / perMapPx, y: y + off / perMapPx } })
            await dispatchTo(dm, { type: 'send' })
            await sent()
            const [from, to] = (await onScreen(player, [{ x: 0, y: 0 }, { x: 700, y: 700 }])).map((p) => ({ x: p.x * scale, y: p.y * scale }))
            perMapPx = (to.x - from.x) / 700
            const picture = await canvasPicture(player, dm)
            const inHall = (v: number, start: number) => Math.abs(v + 0.5 - start - 350 * perMapPx) < 70 * perMapPx + 1.5
            const at = `${past} past the Map, from ${from.x}, ${from.y} to ${to.x}, ${to.y}`
            // The mist is as good as grey.
            expect(picture.where(([r, g], x, y) => g > r + 20 && !inHall(x, from.x) && !inHall(y, from.y)).length, `${at}: pixels of hidden Map`).toBe(0)
            if (past === 'nothing') {
              // Half of a Grid line on the Map edge lies past it.
              const withGrid = async (visible: boolean) => {
                await dispatchTo(dm, { type: 'setGridOverlay', screen: 'player', visible })
                await dispatchTo(dm, { type: 'send' })
                await sent()
              }
              await withGrid(true)
              const grid = await canvasPicture(player, dm)
              await withGrid(false)
              expect(grid.where((rgb, x, y) => Math.max(...rgb) > 3 && Math.max(...picture.at(x, y)) <= 3 && !inHall(x, from.x) && !inHall(y, from.y)).length, `${at}: pixels of the Grid past the Fog`).toBe(0)
            }
            // In the middle of a hall, across the Map edge: only the Map and the Backdrop, neither of which has any red.
            const middle = [from.x + 350 * perMapPx, from.y + 350 * perMapPx].map(Math.floor)
            const sides = { left: from.x, right: to.x, top: from.y, bottom: to.y }
            for (const [side, edge] of Object.entries(sides) as [keyof typeof sides, number][]) {
              const across = side === 'left' || side === 'right'
              if (edge < 3 || edge > (across ? picture.clip.width : picture.clip.height) - 3) continue
              const seen = [-2, -1, 0, 1, 2].map((by) => (across ? picture.at(Math.floor(edge) + by, middle[1]) : picture.at(middle[0], Math.floor(edge) + by)))
              expect(seen.every(([r]) => r < 3), `${at}: ${side} end of a hall, ${JSON.stringify(seen)}`).toBe(true)
              const part = side === 'right' || side === 'bottom' ? edge - Math.floor(edge) : Math.ceil(edge) - edge
              // Less of the Map than an eighth of a pixel need not be drawn at all.
              if (part > 0.13) least[side] = Math.min(least[side], part)
            }
          }
        // Under half of a pixel its middle is past the Map edge, which is what this is about.
        for (const [side, part] of Object.entries(least)) expect(part, `the least of a pixel the Map covered at its ${side} edge`).toBeLessThan(0.45)
      }
    }, undefined, { scale }))

test('Curling mist moves on the Table View window unless its speed is 0, and never on the DM View', () =>
  withApp(async (app, dm) => {
    const { player, dispatch, send } = await paleMap(app, dm)
    const room = square(560, 280, 840)
    const id = (await dispatch({ type: 'addArea', name: 'Room', shapes: [polygon(room)] }))!
    await dispatch({ type: 'setRevealed', areaIds: [id], revealed: true })
    await dispatch({ type: 'setFogEdge', changes: { style: 'curling' } })
    await dispatch({ type: 'setFogEdge', changes: { softness: 0, reach: 0.5, speed: 3 } })
    await send()
    /** Points on a screen just inside the Area's outline, where the mist reaches; `on` says where a Map point is there. */
    const mistPoints = (on: (p: Point) => Point) =>
      [0.05, 0.1, 0.15, 0.2, 0.25, 0.3].flatMap((squares) => along(room.map(on), squares * (on({ x: 70, y: 0 }).x - on({ x: 0, y: 0 }).x)))
    /** The green of each point on `screen`, and again two seconds later. */
    const beforeAndAfter = async (screen: Page, points: Point[]) => {
      const before = await pixelsAt(screen, dm, points)
      await screen.waitForTimeout(2000)
      const after = await pixelsAt(screen, dm, points)
      return before.map((rgb, i) => [rgb[1], after[i][1]])
    }
    const spot = await playerSpot(player)
    const points = mistPoints(spot)
    // The mist's own movement never comes close to the step from Fog to this pale Map.
    const changed = async () => (await beforeAndAfter(player, points)).filter(([before, after]) => Math.abs(before - after) > 100).length
    expect(await changed()).toBeGreaterThan(20)

    // On the DM View the Fog is a tint: about 113 to the Map's 230, so 170 tells them apart. Pixels on lines there
    // differ by up to 16 from one frame to the next with nothing going on, so two whole screenshots are not always the
    // same (#444).
    const { onPage } = await mapFit(dm)
    const onDm = await beforeAndAfter(dm, mistPoints((p) => onPage(p.x, p.y)))
    const tinted = onDm.filter(([before]) => before < 170).length
    expect(tinted, 'the points take in Fog').toBeGreaterThan(20)
    expect(onDm.length - tinted, 'and Map').toBeGreaterThan(20)
    expect(onDm.filter(([before, after]) => Math.abs(before - after) > 50).length, 'points that changed between Fog and Map').toBe(0)

    await dispatch({ type: 'setFogEdge', changes: { speed: 0 } })
    await send()
    expect(await changed()).toBe(0)
  }))

test('the Fog Edge and Backdrop menu opens from Settings, previews a drag, and players see it after Send', () =>
  withApp(async (app, dm) => {
    const settings = await openTableViewSettings(dm)
    await expect(settings.getByRole('button', { name: 'Fog Edge and Backdrop…' })).toBeDisabled()
    await dm.keyboard.press('Escape')

    const { player, dispatch, send } = await paleMap(app, dm)
    const room = square(560, 280, 840)
    const id = (await dispatch({ type: 'addArea', name: 'Room', shapes: [polygon(room)] }))!
    await dispatch({ type: 'setRevealed', areaIds: [id], revealed: true })
    await send()

    await (await openTableViewSettings(dm)).getByRole('button', { name: 'Fog Edge and Backdrop…' }).click()
    await expect(settings).toBeHidden()
    const menu = dm.getByRole('dialog', { name: 'Fog Edge and Backdrop' })
    const panel = menu.getByRole('region', { name: 'Fog Edge', exact: true })
    await expect(menu.getByRole('region', { name: 'Backdrop' })).toBeVisible()
    await expect(panel.getByRole('slider')).toHaveCount(1)

    // 0.3 Square inside the outline is clear at the default softness, and half under Fog at the widest. A drag shows
    // that on the DM View before it is let go.
    const inside = { x: 560 + 21, y: 700 }
    const { onPage } = await mapFit(dm)
    const green = async () => (await pixelsAt(dm, dm, [onPage(inside.x, inside.y)]))[0][1]
    const clear = await green()
    const slider = (await panel.getByRole('slider', { name: 'Softness' }).boundingBox())!
    await dm.mouse.move(slider.x + slider.width * 0.06, slider.y + slider.height / 2)
    await dm.mouse.down()
    await dm.mouse.move(slider.x + slider.width * 0.6, slider.y + slider.height / 2, { steps: 5 })
    await dm.mouse.move(slider.x + slider.width + 5, slider.y + slider.height / 2, { steps: 5 })
    await expect.poll(green).toBeLessThan(clear - 15)
    await expect(panel.getByText('unsent', { exact: true })).toBeHidden()
    await dm.mouse.up()
    await expect(panel.getByText('unsent', { exact: true })).toBeVisible()
    await expect(panel.getByText('0.50')).toBeVisible()
    expect(await green()).toBeLessThan(clear - 15)
    // One undo step for the whole drag, with the slider still focused.
    await dm.keyboard.press('Control+z')
    await expect(panel.getByText('0.03')).toBeVisible()
    await expect.poll(green).toBe(clear)

    await panel.getByRole('button', { name: 'Tendrils' }).click()
    await expect(panel.getByRole('slider')).toHaveCount(4)
    await panel.getByRole('slider', { name: 'Softness' }).press('End')
    await expect(panel.getByText('0.50').first()).toBeVisible()
    await expect(unsent(dm)).toHaveText('1 Unsent Change')
    await expect(await readUnsent(dm)).toContainText('Fog Edge')
    const spot = await playerSpot(player)
    const seen = async () => (await pixelsAt(player, dm, [spot(inside)]))[0][1]
    expect(await seen()).toBeGreaterThanOrEqual(MAP_AT_LEAST)
    await send()
    expect(await seen()).toBeLessThan(MAP_AT_LEAST)

    await dm.keyboard.press('Escape')
    await expect(menu).toBeHidden()
  }))

test('a Fog Edge slider dragged back to where it was changes nothing, and what was undone can still be redone', () =>
  withApp(async (app, dm) => {
    const { dispatch, send } = await paleMap(app, dm)
    await dispatch({ type: 'setFogEdge', changes: { softness: 0.25 } })
    await send()
    await dispatch({ type: 'setFogEdge', changes: { softness: 0.4 } })
    await dispatch({ type: 'undo' })
    await (await openTableViewSettings(dm)).getByRole('button', { name: 'Fog Edge and Backdrop…' }).click()
    const panel = dm.getByRole('dialog', { name: 'Fog Edge and Backdrop' }).getByRole('region', { name: 'Fog Edge', exact: true })
    const slider = panel.getByRole('slider', { name: 'Softness' })
    await expect(slider).toHaveValue('0.25')
    const box = (await slider.boundingBox())!
    const y = box.y + box.height / 2
    await dm.mouse.move(box.x + box.width / 2, y)
    await dm.mouse.down()
    await dm.mouse.move(box.x + box.width * 0.8, y, { steps: 5 })
    await expect(slider).not.toHaveValue('0.25')
    await dm.mouse.move(box.x + box.width / 2, y, { steps: 5 })
    await expect(slider).toHaveValue('0.25')
    await dm.mouse.up()
    const redo = dm.getByRole('button', { name: 'Redo' })
    await expect(redo).toBeEnabled()
    await expect(panel.getByText('unsent', { exact: true })).toBeHidden()
    // Nothing of the drag is left over the Map's own Fog Edge.
    await redo.click()
    await expect(slider).toHaveValue('0.4')
    await dm.keyboard.press('Control+z')
    await expect(slider).toHaveValue('0.25')
  }))

test('Esc goes to a dialog over the Fog Edge and Backdrop menu or the text field in use before it closes the menu', () =>
  withApp(async (app, dm) => {
    const { dispatch } = await paleMap(app, dm)
    await (await openTableViewSettings(dm)).getByRole('button', { name: 'Fog Edge and Backdrop…' }).click()
    const menu = dm.getByRole('dialog', { name: 'Fog Edge and Backdrop' })
    await expect(menu).toBeVisible()

    // Renaming the Map: Esc drops the typed name.
    await dm.getByRole('tab', { name: 'Fog Edge' }).dblclick()
    const name = dm.getByRole('textbox', { name: 'Map name' })
    await name.fill('Not this')
    await name.press('Escape')
    await expect(dm.getByRole('tab', { name: 'Fog Edge' })).toBeVisible()
    await expect(dm.getByRole('tab', { name: 'Not this' })).toHaveCount(0)
    await expect(menu).toBeVisible()

    // A question asked over the menu.
    await dispatch({ type: 'addArea', name: 'Room', shapes: [polygon(square(210, 210, 420))] })
    await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'addMap', bytes: new Uint8Array(bytes), name: 'Cellar' }), [...solidPng(700, 700, PALE)])
    await dm.getByRole('button', { name: 'Cellar menu' }).click()
    await dm.getByRole('menuitem', { name: 'Delete…' }).click()
    const question = dm.getByRole('alertdialog')
    await expect(question).toBeVisible()
    await dm.keyboard.press('Escape')
    await expect(question).toBeHidden()
    await expect(menu).toBeVisible()

    // A dialog opened over it.
    const file = await openFile(dm)
    await expect(file).toBeVisible()
    await dm.keyboard.press('Escape')
    await expect(file).toBeHidden()
    await expect(menu).toBeVisible()

    // A slider in use is no text field.
    await menu.getByRole('slider', { name: 'Softness' }).focus()
    await dm.keyboard.press('Escape')
    await expect(menu).toBeHidden()
  }))

/** A screenshot for review goes here when FOG_EDGE_SCREENSHOTS names a folder. */
const shots = process.env.FOG_EDGE_SCREENSHOTS

test('during Combat the Fog Edge and Backdrop menu sits above the Send box, and nothing on the Map overlaps', () =>
  withApp(async (app, dm) => {
    await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('dm.html'))!
      win.unmaximize()
      win.setFullScreen(false)
      win.setSize(1280, 800)
    })
    await expect.poll(() => dm.evaluate(() => window.outerHeight)).toBe(800)
    const { dispatch } = await paleMap(app, dm)
    const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.' } as const
    await dispatch({ type: 'addToken', statBlock: goblin, at: { x: 105, y: 105 } })
    await dispatch({ type: 'startCombat' })
    const turnBox = dm.getByRole('region', { name: 'Turn box' })
    await expect(turnBox).toBeVisible()

    await (await openTableViewSettings(dm)).getByRole('button', { name: 'Fog Edge and Backdrop…' }).click()
    const menu = dm.getByRole('dialog', { name: 'Fog Edge and Backdrop' })
    await menu.getByRole('slider', { name: 'Softness' }).press('End')
    const sendBox = dm.getByRole('region', { name: 'Send box' })
    await expect(await readUnsent(dm)).toContainText('Fog Edge')
    if (shots) await dm.screenshot({ path: `${shots}/combat-fog-edge-menu.png` })

    // Top to bottom at the right edge, under the Dock: the menu, the Send box; the Turn box is left of both.
    const [m, t, s] = [(await menu.boundingBox())!, (await turnBox.boundingBox())!, (await sendBox.boundingBox())!]
    expect(m.y + m.height).toBeLessThanOrEqual(s.y)
    expect(t.x + t.width).toBeLessThanOrEqual(Math.min(m.x, s.x))

    // Enter still Sends with the menu open, and Esc closes it.
    await menu.getByRole('heading', { name: 'Fog Edge and Backdrop' }).click()
    await dm.keyboard.press('Enter')
    await expect(sendBox).toHaveClass(/\bpill\b/)
    await dm.keyboard.press('Escape')
    await expect(menu).toBeHidden()
  }))

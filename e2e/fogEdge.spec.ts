import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import type { Command, FogEdge, Point } from '../src/core/types'
import { mapFit, playerScreenSettings, showPlayerScreen, windowFor, withApp } from './electronApp'
import { pixelsAt, playerRow } from './pixels'
import { solidPng } from './pngFixture'

// 30 x 20 Squares of 70 px. The Map is pale so the dark Fog, its wisps included, is told apart from it by brightness.
const MAP = { width: 2100, height: 1400 }
const PALE: [number, number, number] = [230, 230, 230]
/** Brighter than any Fog, mist wisps included. */
const FOG_AT_MOST = 80
/** Darker than any Map pixel. */
const MAP_AT_LEAST = 215
/** The revealed Area, 4 Squares wide, centred in the Player Viewport. */
const AREA = { from: { x: 1050, y: 560 }, to: { x: 1330, y: 840 } }
const AREA_SQUARES = 4

/** The green channel of every pixel along a row of the Player Screen, at a fraction of its height. */
async function playerGreens(player: Page, dm: Page, fy: number): Promise<number[]> {
  return (await playerRow(player, dm, fy)).map((rgb) => rgb[1])
}

/** Where Map points are on the Player Screen, in the pixels of its screenshot. */
async function playerSpot(player: Page): Promise<(p: Point) => Point> {
  const { screen, viewport, display } = await player.evaluate(() => ({
    screen: { width: innerWidth, height: innerHeight },
    viewport: window.__playerModel!.viewport.mapRect,
    display: window.__playerModel!.display,
  }))
  const fit = Math.min(screen.width / display.widthPx, screen.height / display.heightPx)
  const perMapPx = (display.widthPx * fit) / viewport.width
  return (p) => ({
    x: screen.width / 2 + (p.x - viewport.x - viewport.width / 2) * perMapPx,
    y: screen.height / 2 + (p.y - viewport.y - viewport.height / 2) * perMapPx,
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

test('a revealed Area has a Fog Edge on the Player Screen: at softness 0.2 a short ramp from Fog to Map inside its outline, narrower than half a Square', () =>
  withApp(async (app, dm) => {
    const png = [...solidPng(MAP.width, MAP.height, PALE)]
    await dm.evaluate(
      async ({ bytes, area }) => {
        const api = window.dndSplitter
        await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Fog Edge' })
        await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
        await api.dispatch({ type: 'setFogEdge', changes: { softness: 0.2 } })
        await api.dispatch({ type: 'addArea', name: 'Room', shapes: [{ kind: 'rectangle', ...area }] })
        await api.dispatch({ type: 'centrePlayerViewport', centre: { x: (area.from.x + area.to.x) / 2, y: (area.from.y + area.to.y) / 2 } })
      },
      { bytes: png, area: AREA },
    )
    await dm.locator('.sidebar').getByRole('region', { name: 'Areas', exact: true }).getByRole('button', { name: 'Reveal Room' }).click()
    await showPlayerScreen(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()

    // Once the reveal has faded in, the Area's middle shows the Map and the Player Screen's left edge shows Fog.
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

/** Imports the pale Map with its Player Viewport on the whole Map, and shows the Player Screen. */
async function paleMap(app: ElectronApplication, dm: Page): Promise<{ player: Page; dispatch: (command: Command) => Promise<string | undefined>; send: () => Promise<void> }> {
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  const dispatch = (command: Command) =>
    dm.evaluate(async (command) => {
      const r = await window.dndSplitter.dispatch(command)
      if (!r.ok) throw new Error(r.error)
      return r.result.createdId
    }, command)
  const png = [...solidPng(MAP.width, MAP.height, PALE)]
  await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Fog Edge' }), png)
  await dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
  await dispatch({ type: 'fitPlayerViewportToMap' })
  await showPlayerScreen(dm)
  const player = await windowFor(app, 'player.html')
  await dispatch({ type: 'send' })
  await expect.poll(() => player.evaluate(() => !!window.__playerModel)).toBe(true)
  const send = async () => {
    await dispatch({ type: 'send' })
    // A reveal has faded open, and the last Send is drawn.
    await player.waitForTimeout(1500)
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

test('Curling mist moves on the Player Screen unless its speed is 0, and never on the DM Screen', () =>
  withApp(async (app, dm) => {
    const { player, dispatch, send } = await paleMap(app, dm)
    const room = square(560, 280, 840)
    const id = (await dispatch({ type: 'addArea', name: 'Room', shapes: [polygon(room)] }))!
    await dispatch({ type: 'setRevealed', areaIds: [id], revealed: true })
    await dispatch({ type: 'setFogEdge', changes: { style: 'curling' } })
    await dispatch({ type: 'setFogEdge', changes: { softness: 0, reach: 0.5, speed: 3 } })
    await send()
    const spot = await playerSpot(player)
    const points = [0.05, 0.1, 0.15, 0.2, 0.25, 0.3].flatMap((squares) => along(room.map(spot), squares * (spot({ x: 70, y: 0 }).x - spot({ x: 0, y: 0 }).x)))
    // The mist's own movement never comes close to the step from Fog to this pale Map.
    const changed = async () => {
      const before = await pixelsAt(player, dm, points)
      await player.waitForTimeout(2000)
      const after = await pixelsAt(player, dm, points)
      return before.filter((rgb, i) => Math.abs(rgb[1] - after[i][1]) > 100).length
    }
    expect(await changed()).toBeGreaterThan(20)
    const canvas = dm.locator('.map-host canvas')
    const still = await canvas.screenshot()
    await dm.waitForTimeout(1000)
    expect(still.equals(await canvas.screenshot())).toBe(true)

    await dispatch({ type: 'setFogEdge', changes: { speed: 0 } })
    await send()
    expect(await changed()).toBe(0)
  }))

test('the Fog Edge and Backdrop menu opens from the Player Screen dialog, previews a drag, and players see it after Send', () =>
  withApp(async (app, dm) => {
    const settings = await playerScreenSettings(dm)
    await expect(settings.getByRole('button', { name: 'Fog Edge and Backdrop…' })).toBeDisabled()
    await dm.keyboard.press('Escape')

    const { player, dispatch, send } = await paleMap(app, dm)
    const room = square(560, 280, 840)
    const id = (await dispatch({ type: 'addArea', name: 'Room', shapes: [polygon(room)] }))!
    await dispatch({ type: 'setRevealed', areaIds: [id], revealed: true })
    await send()

    await (await playerScreenSettings(dm)).getByRole('button', { name: 'Fog Edge and Backdrop…' }).click()
    await expect(settings).toBeHidden()
    const menu = dm.getByRole('dialog', { name: 'Fog Edge and Backdrop' })
    const panel = menu.getByRole('region', { name: 'Fog Edge', exact: true })
    await expect(menu.getByRole('region', { name: 'Backdrop' })).toBeVisible()
    await expect(panel.getByRole('slider')).toHaveCount(1)

    // 0.3 Square inside the outline is clear at the default softness, and half under Fog at the widest. A drag shows
    // that on the DM Screen before it is let go.
    const inside = { x: 560 + 21, y: 700 }
    const { onPage } = await mapFit(dm, MAP.width, MAP.height)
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
    await expect(dm.getByRole('button', { name: 'Send 1 change' })).toHaveAttribute('title', /Fog Edge/)
    const spot = await playerSpot(player)
    const seen = async () => (await pixelsAt(player, dm, [spot(inside)]))[0][1]
    expect(await seen()).toBeGreaterThanOrEqual(MAP_AT_LEAST)
    await send()
    expect(await seen()).toBeLessThan(MAP_AT_LEAST)

    await dm.keyboard.press('Escape')
    await expect(menu).toBeHidden()
  }))

// Animated Effect Markers (#285): the Marker Texture along the outline, growing in, and the Animations switch; and the
// textures the DM chooses, built-in ones (#451) and uploads (#286), per damage type and per Spell.
import { copyFileSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { growthClock, markersFullSize, textureClock } from './clocks'
import { closeLibrary, openLibrary, openTableViewSettings, pickEffectMarkerTool, setLibraryWidth } from './dmPanels'
import { mapPoint, mapFit, showTableViewWindow, windowFor, withApp } from './electronApp'
import { pixelsAt } from './pixels'
import { solidPng } from './pngFixture'
import type { EffectMarkerInput, Point } from '../src/core/types'

const shots = process.env.E2E_SHOTS

const MAP = [60, 90, 60]
/** Map pixels per Square. An upload's band is 0.3 Square wide, so it reaches 10 px to each side of the outline. */
const SQUARE = 70

const screens = ['dm', 'player'] as const
type Screen = (typeof screens)[number]

/** Points read together, in parts: a list of them, or by name. */
type Parts = Point[][] | Record<string, Point[]>
/** The colours at each part's points. */
type Read<P extends Parts> = { [K in keyof P]: number[][] }
/** Splits what one read of `parts`, one after the other, gave back into those parts. */
const split = <P extends Parts>(pixels: number[][], parts: P): Read<P> => {
  let at = 0
  const read = Object.entries<Point[]>(parts).map(([name, part]) => [name, pixels.slice(at, (at += part.length))] as const)
  return (Array.isArray(parts) ? read.map(([, part]) => part) : Object.fromEntries(read)) as Read<P>
}
/**
 * Moments spread over the 6 s Marker Textures go round in, on a stopped clock. What must hold all the time, such as that
 * nothing sticks out past the band, is checked at each: at one alone a flame that does could be missed.
 */
const MOMENTS = [1000, 2600, 4200, 5800]

/**
 * A Map of 1120 x 630 px (16 x 9 Squares), all revealed and Sent, that fills the 16:9 Table View window. Effect Markers
 * placed on it are full size at once, unless `growing`: only the tests about that wait for it. `aiming` is for a test that
 * reads the screens while the mouse aims or drags a marker, which reading only part of the DM View could move (`pixelsAt`).
 */
async function arena(app: ElectronApplication, dm: Page, { map = MAP, growing = false, aiming = false }: { map?: number[]; growing?: boolean; aiming?: boolean } = {}) {
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  await dm.evaluate(
    async ({ bytes, square }) => {
      const api = window.dndSplitter
      await api.setResolutionOverride({ widthPx: 1120, heightPx: 630 })
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: square, offsetX: 0, offsetY: 0 } })
      // 70 pixels per inch: the Map at its own size.
      await api.dispatch({ type: 'setDisplay', diagonalCm: (Math.hypot(1120, 630) / square) * 2.54 })
      for (const screen of ['dm', 'player'] as const) await api.dispatch({ type: 'setGridOverlay', screen, visible: false })
      const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 1120, y: 630 } }] })
      if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
      await api.dispatch({ type: 'moveTableViewRect', topLeft: { x: 0, y: 0 } })
    },
    { bytes: [...solidPng(1120, 630, map as [number, number, number])], square: SQUARE },
  )
  await showTableViewWindow(dm)
  const player = await windowFor(app, 'player.html')
  await dm.getByRole('button', { name: /^Send/ }).click()
  await expect.poll(() => player.evaluate(() => window.__playerModel?.map?.width)).toBe(1120)
  /** Where a Map point is in the DM View now: a drawer, or the Map box of a selected Effect Marker, changes how the Map is fitted. */
  const onPage = (x: number, y: number) => mapPoint(dm, x, y)
  const onPlayer = await player.evaluate(() => {
    const { mapRect } = window.__playerModel!.tableViewRect
    const fit = Math.min(innerWidth / mapRect.width, innerHeight / mapRect.height)
    return { x: mapRect.x, y: mapRect.y, fit, left: (innerWidth - mapRect.width * fit) / 2, top: (innerHeight - mapRect.height * fit) / 2 }
  })
  const toPlayer = (p: Point) => ({ x: onPlayer.left + (p.x - onPlayer.x) * onPlayer.fit, y: onPlayer.top + (p.y - onPlayer.y) * onPlayer.fit })
  const seenByPlayers = (points: Point[]) => pixelsAt(player, dm, points.map(toPlayer))
  /** The colours of Map points on each screen. */
  const onBoth = async (points: Point[]) => {
    const { onPage } = await mapFit(dm)
    const [onDm, onPlayer] = await Promise.all([pixelsAt(dm, dm, points.map((p) => onPage(p.x, p.y)), { partOnly: !aiming }), seenByPlayers(points)])
    return { dm: onDm, player: onPlayer }
  }
  /** Reads both screens until `check`, which asserts, passes on each in one reading, and gives that. It waits as long as a poll. */
  const untilBoth = async (points: Point[], check: (pixels: number[][], screen: Screen) => void) => {
    let seen!: Record<Screen, number[][]>
    await expect(async () => {
      seen = await onBoth(points)
      for (const screen of screens) check(seen[screen], screen)
    }).toPass({ timeout: 5_000, intervals: [50, 100, 250] })
    return seen
  }
  if (!growing) await markersFullSize([dm, player])
  const readParts = async <P extends Parts>(parts: P): Promise<Record<Screen, Read<P>>> => {
    const read = await onBoth(Object.values(parts).flat())
    return { dm: split(read.dm, parts), player: split(read.player, parts) }
  }
  /**
   * The finished picture of these `parts`, with the texture clock stopped: `check`, which asserts that they are drawn,
   * passes on each screen, and it is the same twice in a row; a graphics card may keep changing a few pixels by one step.
   * Without one the shaders can take over 10 s to compile; until then a reading takes seconds, fails, or shows markers half
   * drawn. Assert on what it gives that something is not there: a failure in `check` is tried again.
   */
  const finished = async <P extends Parts>(what: string, parts: P, check: (seen: Read<P>, screen: Screen) => void) => {
    let seen: Record<Screen, Read<P>> | undefined
    await expect(async () => {
      const before = seen
      const now = (seen = await readParts(parts))
      for (const screen of screens) check(now[screen], screen)
      const same = before && screens.every((screen) => Object.keys(parts).every((part) => changed(before[screen][part as keyof P], now[screen][part as keyof P]) < 0.5))
      expect(same, `${what} is drawn in full`).toBe(true)
    }).toPass({ timeout: 45_000, intervals: [0] })
    return seen!
  }
  return {
    player,
    onPage,
    moveTo: async (x: number, y: number, steps = 1) => {
      const at = await onPage(x, y)
      await dm.mouse.move(at.x, at.y, { steps })
    },
    place: (marker: EffectMarkerInput) => dm.evaluate((marker) => window.dndSplitter.dispatch({ type: 'addEffectMarker', marker }), marker),
    seenByPlayers,
    onBoth,
    untilBoth,
    finished,
    /** The picture at one of `MOMENTS`, asserted by `check`: finished at the first, so that one reading is enough at the others. */
    finishedAt: async <P extends Parts>(ms: number, what: string, parts: P, check: (seen: Read<P>, screen: Screen) => void) => {
      await textureClock([dm, player], ms)
      if (ms === MOMENTS[0]) return finished(what, parts, check)
      const seen = await readParts(parts)
      for (const screen of screens) check(seen[screen], screen)
      return seen
    },
  }
}

/** Points around `centre` at `radius`. */
const ring = (centre: Point, radius: number, count = 24) =>
  Array.from({ length: count }, (_, i) => ({ x: centre.x + Math.cos((i / count) * 2 * Math.PI) * radius, y: centre.y + Math.sin((i / count) * 2 * Math.PI) * radius }))

const apart = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i])))
/** How much of what is at these points is not the bare Map, 0 to 1. */
const drawn = (pixels: number[][], map = MAP) => pixels.filter((p) => apart(p, map) > 25).length / pixels.length
/** 1 - 0.7937³ = 0.5: when a marker has grown to half its size. */
const HALF_MS = 206.3

const centre = { x: 280, y: 315 }
const fireball: EffectMarkerInput = { kind: 'sphere', origin: centre, sizeFt: 15, colour: '#e8452c', damageType: 'fire', label: 'Fireball' }
const RADIUS = 3 * SQUARE

test('a Marker Texture flickers along the outline on both screens; the Animations switch takes it off at once, without Send', () =>
  withApp(async (app, dm) => {
    const { player, place, seenByPlayers, untilBoth, finishedAt } = await arena(app, dm, { growing: true })
    await place(fireball)
    await place({ kind: 'cube', origin: { x: 700, y: 315 }, sizeFt: 10, colour: '#9aa0a6' })

    // 6 px outside the outline: past today's 3 px line, inside the texture's band. The cube has no damage type.
    const besideSphere = ring(centre, RADIUS + 6)
    const besideCube = [270, 285, 345, 360].map((y) => ({ x: 694, y }))
    const pastSphere = ring(centre, RADIUS + 0.8 * SQUARE + 4)
    const parts = { besideSphere, besideCube, pastSphere, sideOfCube: [{ x: 700, y: 285 }] }
    for (const ms of MOMENTS) {
      const on = await finishedAt(ms, 'the two markers', parts, ({ besideSphere, sideOfCube }, screen) => {
        expect(drawn(besideSphere), `texture beside the sphere at ${ms} ms, ${screen}`).toBeGreaterThan(0.7)
        expect(drawn(sideOfCube), `the cube is there, ${screen}`).toBe(1)
      })
      for (const screen of screens) {
        const { besideSphere, besideCube, pastSphere } = on[screen]
        expect(drawn(besideCube), `nothing beside the cube at ${ms} ms, ${screen}`).toBe(0)
        // Fire: redder than it is blue, wherever it shows.
        for (const [r, , b] of besideSphere.filter((p) => apart(p, MAP) > 25)) expect(r, `red at ${ms} ms, ${screen}`).toBeGreaterThan(b + 40)
        expect(drawn(pastSphere), `nothing past the band at ${ms} ms, ${screen}`).toBe(0)
      }
    }
    // It moves in place.
    await textureClock([dm, player], null)
    const before = await seenByPlayers(besideSphere)
    await expect.poll(async () => (await seenByPlayers(besideSphere)).filter((p, i) => apart(p, before[i]) > 10).length).toBeGreaterThan(4)
    if (shots) {
      await player.screenshot({ path: `${shots}/marker-textures-on-player.png` })
      await dm.screenshot({ path: `${shots}/marker-textures-on-dm.png` })
    }

    const settings = await openTableViewSettings(dm)
    const animations = settings.getByRole('button', { name: 'Animations' })
    await expect(animations).toHaveAttribute('aria-pressed', 'true')
    // Its row sits between its neighbours in the settings, and looks like the other pressed toggles.
    const box = (await animations.boundingBox())!
    const gridBox = (await settings.getByRole('button', { name: 'Grid in the DM View' }).boundingBox())!
    const around = (await settings.boundingBox())!
    expect(box.width).toBeGreaterThan(60)
    expect(box.height).toBeCloseTo(gridBox.height, 0)
    expect(box.y + box.height).toBeLessThanOrEqual(gridBox.y)
    expect(box.x).toBeGreaterThan(around.x)
    expect(box.x + box.width).toBeLessThan(around.x + around.width)
    // Pressed, it has the Theme's accent; not pressed, the look of the grid toggle beside it, which is off too.
    const accent = await dm.evaluate(() => {
      const probe = document.body.appendChild(document.createElement('i'))
      probe.style.backgroundColor = 'var(--accent)'
      const colour = getComputedStyle(probe).backgroundColor
      probe.remove()
      return colour
    })
    await expect(animations).toHaveCSS('background-color', accent)
    if (shots) await settings.screenshot({ path: `${shots}/marker-textures-switch.png` })

    await animations.click()
    await expect(animations).toHaveAttribute('aria-pressed', 'false')
    const off = await settings.getByRole('button', { name: 'Grid in the DM View' }).evaluate((e) => getComputedStyle(e).backgroundColor)
    await expect(animations).toHaveCSS('background-color', off)
    // Off: today's plain line, in the marker's colour, and nothing beside it.
    await expect.poll(async () => drawn(await seenByPlayers(besideSphere))).toBe(0)
    for (const [r, g, b] of await seenByPlayers(ring(centre, RADIUS))) {
      expect(apart([r, g, b], [0xe8, 0x45, 0x2c])).toBeLessThan(40)
    }
    await dm.keyboard.press('Escape')
    await expect(settings).toBeHidden()
    await untilBoth(besideSphere, (pixels, screen) => expect(drawn(pixels), `nothing beside it with Animations off, ${screen}`).toBe(0))
    if (shots) await player.screenshot({ path: `${shots}/marker-textures-off-player.png` })

    // Off, a placed marker is full size at once.
    await growthClock([dm, player], await dm.evaluate(() => Date.now()))
    await place({ ...fireball, origin: { x: 840, y: 315 } })
    await expect.poll(async () => drawn(await seenByPlayers(ring({ x: 840, y: 315 }, RADIUS)))).toBe(1)
  }))

test('a newly placed Effect Marker grows in on both screens, each from its Origin, and only once', () =>
  withApp(async (app, dm) => {
    const { player, place, seenByPlayers, finished } = await arena(app, dm, { growing: true })
    await textureClock([dm, player], 1000)
    const start = await dm.evaluate(() => Date.now())
    await growthClock([dm, player], start)
    await place(fireball)
    await place({ kind: 'line', origin: { x: 595, y: 105 }, sizeFt: 30, widthFt: 5, colour: '#ffd21f', damageType: 'lightning', label: 'Lightning Bolt' })
    await place({ kind: 'cube', origin: { x: 595, y: 280 }, sizeFt: 10, colour: '#3d8bfd', damageType: 'cold' })
    await place({ kind: 'cone', origin: { x: 805, y: 455 }, sizeFt: 15, colour: '#a3c814', damageType: 'acid' })
    await expect.poll(() => player.evaluate(() => window.__playerModel?.effectMarkers.length)).toBe(4)
    const placedAt = (await player.evaluate(() => window.__playerModel!.effectMarkers[0].placedAt))!

    // Half grown: the sphere's edge is halfway out, and its full outline is still bare Map.
    await growthClock([dm, player], placedAt + HALF_MS)
    const sphere = await finished('the sphere half grown', { half: ring(centre, RADIUS / 2 + 5), full: ring(centre, RADIUS) }, ({ half }, screen) =>
      expect(drawn(half), `half-size outline, ${screen}`).toBeGreaterThan(0.9),
    )
    for (const screen of screens) expect(drawn(sphere[screen].full), `full outline not there yet, ${screen}`).toBe(0)
    // The cube stretches from the face its Origin is on: that face is there at full width, the far one is not yet.
    const cubeAt = (await player.evaluate(() => window.__playerModel!.effectMarkers[2].placedAt))!
    await growthClock([dm, player], cubeAt + HALF_MS)
    const cube = await finished('the cube half grown', { near: [225, 335].flatMap((y) => [{ x: 595, y }, { x: 665, y }]), far: [225, 280, 335].map((y) => ({ x: 735, y })) }, ({ near }, screen) =>
      expect(drawn(near), `the cube's Origin face and half its length, ${screen}`).toBe(1),
    )
    for (const screen of screens) expect(drawn(cube[screen].far), `the cube's far face not there yet, ${screen}`).toBe(0)
    if (shots) await player.screenshot({ path: `${shots}/marker-grow-half-player.png` })

    await growthClock([dm, player], null)
    await textureClock([dm, player], null)
    await expect.poll(async () => drawn(await seenByPlayers(ring(centre, RADIUS + 5)))).toBeGreaterThan(0.7)
    if (shots) {
      await player.screenshot({ path: `${shots}/marker-grow-full-player.png` })
      await dm.screenshot({ path: `${shots}/marker-grow-full-dm.png` })
    }

    // Changed later, it stays full size: right after, all of its outline is there.
    await dm.evaluate(async (id) => window.dndSplitter.dispatch({ type: 'updateEffectMarker', markerId: id, changes: { label: 'Boom' } }), await player.evaluate(() => window.__playerModel!.effectMarkers[0].id))
    await expect.poll(() => player.evaluate(() => window.__playerModel!.effectMarkers[0].label)).toBe('Boom')
    expect(drawn(await seenByPlayers(ring(centre, RADIUS)))).toBeGreaterThan(0.9)
  }))

/** The placer tests read its blue closely, so they run in Dark, whose placer is that blue (#422). */
const inDark = (dm: Page) => dm.evaluate(() => window.dndSplitter.setAppearance({ themeName: 'Dark', custom: [] }))
/** How much of these is a placer's solid blue line or dot: nothing pale, dark or see-through (ADR-0008). */
const solid = (pixels: number[][]) => pixels.filter(([r, g, b]) => b > 225 && r < 110 && g < 125).length / pixels.length
/** Whether any of these is paler than both the Map and the placer's blue. */
const pale = (pixels: number[][], map: readonly number[]) => pixels.some(([r, g]) => r > Math.max(map[0], 110) || g > Math.max(map[1], 125))
/** How much of these is darker than the Map. */
const darker = (pixels: number[][], map: readonly number[]) => pixels.filter(([, , b]) => b < map[2] - 3).length / pixels.length
/** How blue the least blue of these is, and how unlike the bare Map: above 0 where a placer's fill or glow shows. */
const blue = (pixels: number[][], map: readonly number[]) => Math.min(...pixels.map((p) => Math.min(p[2] - Math.max(p[0], p[1]), apart(p, [...map]))))
/** How much these points changed between two moments, on average. */
const changed = (a: number[][], b: number[][]) => a.reduce((sum, p, i) => sum + apart(p, b[i]), 0) / a.length
/** Whether anything at all, however faint, is on the bare Map at these points. */
const touched = (pixels: number[][], map: readonly number[]) => pixels.some((p) => apart(p, [...map]) > 1)
/** Points every 12 px in a rectangle. */
const grid = (x: number, y: number, width: number, height: number) =>
  Array.from({ length: Math.floor(width / 12) * Math.floor(height / 12) }, (_, i) => ({ x: x + (i % Math.floor(width / 12)) * 12, y: y + Math.floor(i / Math.floor(width / 12)) * 12 }))
for (const [name, map] of [['dark', [45, 45, 45]], ['light', [225, 225, 225]], ['water', [40, 95, 150]]] as const) {
  test(`a Spell is aimed as a blue placer with drifting mist on both screens, and only the click grows the real marker in: ${name} Map`, () =>
    withApp(async (app, dm) => {
      const { player, onPage, moveTo, onBoth, seenByPlayers, untilBoth } = await arena(app, dm, { map: [...map], growing: true, aiming: true })
      await inDark(dm)
      const shoot = async (step: string) => {
        if (!shots) return
        await dm.screenshot({ path: `${shots}/placer-${name}-${step}-dm.png` })
        await player.screenshot({ path: `${shots}/placer-${name}-${step}-player.png` })
      }
      const markers = () => player.evaluate(() => window.__playerModel!.effectMarkers.map((m) => ({ label: m.label, placed: m.placedAt !== undefined })))
      const aimFireball = async () => {
        const library = await openLibrary(dm)
        await library.getByRole('tab', { name: 'Spells' }).click()
        await library.getByRole('searchbox', { name: 'Spell search' }).fill('Fireball')
        await library.getByRole('button', { name: 'Place Fireball', exact: true }).click()
        const at = await onPage(490, 315)
        await dm.mouse.move(at.x, at.y, { steps: 3 })
        await expect.poll(markers).toContainEqual({ label: 'Fireball', placed: false })
      }
      const aimed = { x: 490, y: 315 }
      // A little smaller from its top on, so the whole Fireball is clear of the options above the Hotbar.
      await moveTo(aimed.x, aimed.y - 4 * SQUARE)
      await dm.mouse.wheel(0, 100)
      const outline = ring(aimed, 4 * SQUARE, 180)
      const beside = ring(aimed, 4 * SQUARE + 8)
      // Below the Origin, clear of its dot and both labels.
      const mist = grid(400, 380, 180, 120)
      // Not where the DM View puts the placed marker's handle, nor at the very bottom, where its Map box casts a shadow.
      const everywhere = [...outline, ...beside, ...mist].filter((p) => Math.abs(p.y - aimed.y) > 20 && p.y < 600)
      // Across the line, 90 points at each distance, and the Origin's dot, whose radius is 8.4 px, and just past them.
      const across = [-4, -3, -2, 2, 3, 4].flatMap((off) => ring(aimed, 4 * SQUARE + off, 90))
      const dot = [0, 3, 6].flatMap((radius) => ring(aimed, radius, 12))
      const aroundDot = [7, 8, 9, 10, 11].flatMap((radius) => ring(aimed, radius))
      const parts = [outline, beside, ring(aimed, 4 * SQUARE + 30), mist, across, dot, aroundDot]
      /** Checks the placer's look on both screens, and gives the colours of its mist. */
      const expectPlacer = async () => {
        await expect.poll(async () => solid(await seenByPlayers(outline)), 'one solid blue line all the way round').toBe(1)
        const all = await onBoth(parts.flat())
        for (const screen of screens) {
          const [on, out, past, fill, over, origin, besideOrigin] = split(all[screen], parts)
          expect(solid(on), `one solid blue line all the way round, ${screen}`).toBe(1)
          expect(pale(over, map), `no pale line along it, ${screen}`).toBe(false)
          // A thin dark edge on each side of the line (#428); the dark Map is too dark itself to tell.
          const side = (from: number, count: number) => darker(over.slice(from * 90, (from + count) * 90), map)
          if (name !== 'dark') for (const from of [1, 3]) expect(side(from, 2), `a dark edge along it, ${screen}`).toBeGreaterThan(0.5)
          for (const from of [0, 5]) expect(side(from, 1), `and that edge is thin, ${screen}`).toBeLessThan(0.05)
          expect(solid(origin), `a solid blue Origin dot, ${screen}`).toBe(1)
          expect(pale(besideOrigin, map) || darker(besideOrigin, map) > 0, `no dark or pale ring around it, ${screen}`).toBe(false)
          expect(blue(out, map), `a glow beside it, ${screen}`).toBeGreaterThan(3)
          expect(drawn(past, [...map]), `and nothing past that, ${screen}`).toBe(0)
          expect(blue(fill, map), `a blue fill, ${screen}`).toBeGreaterThan(5)
          // Faint: the Map stays readable through it.
          expect(Math.max(...fill.map((p) => apart(p, [...map]))), `faint, ${screen}`).toBeLessThan(110)
        }
        return { dm: split(all.dm, parts)[3], player: split(all.player, parts)[3] }
      }

      // Esc: gone from both screens at once, with nothing placed.
      await aimFireball()
      const aimedAt = await dm.evaluate(() => Date.now())
      await growthClock([dm, player], aimedAt)
      const before = await expectPlacer()
      await shoot('1-aiming')
      // The mouse rests, and the mist drifts on with its clock, 1.5 s later.
      await growthClock([dm, player], aimedAt + 1500)
      const after = await onBoth(mist)
      for (const screen of screens) expect(changed(before[screen], after[screen]), `the mist drifts, ${screen}`).toBeGreaterThan(1.5)
      await shoot('1-aiming-later')
      await growthClock([dm, player], null)
      await dm.keyboard.press('Escape')
      await expect.poll(markers).toEqual([])
      await expect.poll(async () => Object.values(await onBoth(everywhere)).some((pixels) => touched(pixels, map))).toBe(false)

      // The click, on a stopped clock: the placer is gone, and nothing of the real marker is at full size.
      await aimFireball()
      const start = await dm.evaluate(() => Date.now())
      await growthClock([dm, player], start)
      await dm.mouse.down()
      await dm.mouse.up()
      // A hand never holds still: the mouse goes on, and must not bring the placer back.
      await moveTo(500, 320, 8)
      await expect.poll(markers).toEqual([{ label: 'Fireball', placed: true }])
      await expect(dm.getByRole('region', { name: 'Selected Effect Marker' })).toBeVisible()
      expect(await markers()).toEqual([{ label: 'Fireball', placed: true }])
      const none = await onBoth(everywhere)
      for (const screen of screens) expect(touched(none[screen], map), `no placer left, and not at full size, ${screen}`).toBe(false)

      const placedAt = (await player.evaluate(() => window.__playerModel!.effectMarkers[0].placedAt))!
      await growthClock([dm, player], placedAt + HALF_MS)
      const rings = [ring(aimed, 2 * SQUARE - 5), ring(aimed, 3 * SQUARE)]
      const growing = await onBoth(rings.flat())
      for (const screen of screens) {
        const [half, full] = split(growing[screen], rings)
        expect(drawn(half, [...map]), `half grown, ${screen}`).toBe(1)
        expect(Math.min(...half.map(([r, , b]) => r - b)) - (map[0] - map[2]), `in its red, ${screen}`).toBeGreaterThan(30)
        expect(drawn(full, [...map]), `not further, ${screen}`).toBe(0)
      }
      await shoot('2-growing')

      await growthClock([dm, player], null)
      const redBeside = (centre: Point, what: string) =>
        untilBoth(ring(centre, 4 * SQUARE + 5), (pixels, screen) => expect(pixels.filter(([r, , b]) => r > b + 10).length, `${what}, ${screen}`).toBeGreaterThan(16))
      await redBeside(aimed, 'its texture')
      await shoot('3-placed')

      // Moving it: it keeps its texture, full size, while the mouse is still down.
      const to = { x: 630, y: 315 }
      await moveTo(490, 385)
      await dm.mouse.down()
      await moveTo(630, 385, 4)
      await expect.poll(() => player.evaluate(() => window.__playerModel!.effectMarkers[0].origin.x)).toBe(to.x)
      await redBeside(to, 'its texture while moved')
      await shoot('4-moving')
      await dm.mouse.up()
    }))
}

test('a marker dragged out by hand is a placer until released; with Animations off the full marker then takes its place at once', () =>
  withApp(async (app, dm) => {
    const map = [45, 45, 45]
    const { player, moveTo, onBoth, seenByPlayers, untilBoth } = await arena(app, dm, { map, growing: true, aiming: true })
    await inDark(dm)
    await dm.evaluate(() => window.dndSplitter.setAnimations(false))
    await pickEffectMarkerTool(dm, 'Cube')
    await moveTo(280, 315)
    await dm.mouse.down()
    await moveTo(560, 315, 4)
    await expect.poll(() => player.evaluate(() => window.__playerModel!.effectMarkers.map((m) => m.sizeFt))).toEqual([20])

    // Along its near side, off the corners and the Origin's dot.
    const side = Array.from({ length: 80 }, (_, i) => ({ x: 280, y: 180 + i }))
    const inside = grid(320, 220, 200, 200)
    await expect.poll(async () => solid(await seenByPlayers(side))).toBe(1)
    const aiming = await onBoth([...side, ...inside])
    for (const screen of screens) {
      expect(solid(aiming[screen].slice(0, side.length)), `one solid blue line, ${screen}`).toBe(1)
      expect(blue(aiming[screen].slice(side.length), map), `a blue fill, ${screen}`).toBeGreaterThan(5)
    }
    // A real wait, not a clock moved on: it must stand still whatever clock it could follow.
    await dm.waitForTimeout(1500)
    const later = await onBoth([...side, ...inside])
    for (const screen of screens) expect(changed(aiming[screen], later[screen]), `the mist stands still, ${screen}`).toBe(0)
    if (shots) await dm.screenshot({ path: `${shots}/placer-cube-dm.png` })

    await dm.mouse.up()
    await expect.poll(() => player.evaluate(() => window.__playerModel!.effectMarkers[0].placedAt)).toBeDefined()
    const placed = await onBoth([...side, ...inside])
    expect(Math.min(...placed.player.map((p) => p[0] - p[2])), 'its colour, whole at once').toBeGreaterThan(35)
    if (shots) await player.screenshot({ path: `${shots}/placer-cube-placed-player.png` })

    // Undo takes the marker off, and never brings the placer back.
    await dm.keyboard.press('Control+z')
    await untilBoth([...side, ...inside], (pixels, screen) => expect(touched(pixels, map), `nothing left, ${screen}`).toBe(false))
  }))

test("a Cone's mist stays put on the Map as the placer grows, and is clipped to it; the release leaves none of it", () =>
  withApp(async (app, dm) => {
    const map = [45, 45, 45]
    const { player, onPage, moveTo, onBoth } = await arena(app, dm, { map, growing: true, aiming: true })
    await growthClock([dm, player], await dm.evaluate(() => Date.now()))
    await pickEffectMarkerTool(dm, 'Cone')
    const drag = async (squares: number) => {
      const to = await onPage(280 + squares * SQUARE, 315)
      await dm.mouse.move(to.x, to.y, { steps: 3 })
      await expect.poll(() => player.evaluate(() => window.__playerModel!.effectMarkers.map((m) => m.sizeFt))).toEqual([squares * 5])
      await dm.waitForTimeout(200)
    }
    await moveTo(280, 315)
    await dm.mouse.down()
    await drag(3)
    // Inside a 15 ft cone from the Origin, on a stopped clock: growing it to 25 ft shifts none of its mist.
    const inside = grid(400, 295, 72, 48)
    const small = await onBoth(inside)
    await drag(5)
    const large = await onBoth(inside)
    // Past the cone's slanted side and its glow.
    const outside = grid(300, 160, 100, 60)
    const past = await onBoth(outside)
    for (const screen of screens) {
      expect(blue(small[screen], map), `a blue fill, ${screen}`).toBeGreaterThan(5)
      expect(changed(small[screen], large[screen]), `its mist stays put, ${screen}`).toBeLessThan(1)
      expect(touched(past[screen], map), `none outside it, ${screen}`).toBe(false)
    }
    if (shots) {
      await dm.screenshot({ path: `${shots}/placer-cone-dm.png` })
      await player.screenshot({ path: `${shots}/placer-cone-player.png` })
    }
    await dm.mouse.up()
    await expect.poll(() => player.evaluate(() => window.__playerModel!.effectMarkers[0].placedAt)).toBeDefined()
    await expect(dm.getByRole('region', { name: 'Selected Effect Marker' })).toBeVisible()
    const released = await onBoth(inside)
    for (const screen of screens) expect(touched(released[screen], map), `nothing blue left, ${screen}`).toBe(false)
  }))

test('on the DM View a selected textured marker has a line in the selection colour over its band, and one hidden from players a paler band', () =>
  withApp(async (app, dm) => {
    const { place, onBoth, onPage, finishedAt } = await arena(app, dm)
    const hiddenCentre = { x: 840, y: 315 }
    await place(fireball)
    await place({ ...fireball, origin: hiddenCentre, hiddenFromPlayers: true, label: 'Trap' })

    // The two flicker in step, so each point beside one compares with the same point beside the other.
    const shown = ring(centre, RADIUS + 6)
    const strength = (pixels: number[][]) => pixels.reduce((sum, p) => sum + apart(p, MAP), 0) / pixels.length
    for (const ms of MOMENTS) {
      const beside = await finishedAt(ms, 'both bands', { shown, hidden: ring(hiddenCentre, RADIUS + 6) }, ({ shown, hidden }, screen) => {
        expect(drawn(shown), `the band of the one players see at ${ms} ms, ${screen}`).toBeGreaterThan(0.7)
        if (screen === 'dm') expect(strength(hidden), `the band of the hidden one at ${ms} ms`).toBeGreaterThan(15)
      })
      const [full, pale] = [strength(beside.dm.shown), strength(beside.dm.hidden)]
      expect(full, `a strong band at ${ms} ms`).toBeGreaterThan(50)
      expect(pale / full, `half as strong while hidden from players at ${ms} ms`).toBeGreaterThan(0.35)
      expect(pale / full, `half as strong while hidden from players at ${ms} ms`).toBeLessThan(0.65)
      expect(drawn(beside.player.hidden), `players see none of it at ${ms} ms`).toBe(0)
    }

    const lined = (pixels: number[][]) => pixels.filter((p) => apart(p, [0xcb, 0xa6, 0xf7]) < 40).length / pixels.length
    const outline = ring(centre, RADIUS)
    expect(lined((await onBoth(outline)).dm)).toBe(0)
    const inside = await onPage(centre.x + 100, centre.y + 100)
    await dm.mouse.click(inside.x, inside.y)
    await expect.poll(async () => lined((await onBoth(outline)).dm), 'its line once selected').toBeGreaterThan(0.9)
    const selected = await onBoth([...outline, ...shown])
    expect(drawn(selected.dm.slice(outline.length)), 'its band still beside the line').toBeGreaterThan(0.7)
    expect(lined(selected.dm.slice(outline.length)), 'the line no wider than a line').toBe(0)
    expect(lined(selected.player.slice(0, outline.length)), 'players see no selection').toBe(0)
    if (shots) await dm.screenshot({ path: `${shots}/marker-textures-selected-hidden-dm.png` })
  }))

/** How wide a live Marker Texture's band is at 10 ft across and up, from the boundary outward (#449). */
const LIVE_BAND = 0.8 * SQUARE

/** Each built-in texture's own hue, wherever it shows. */
const HUES = {
  fire: ([r, , b]: number[]) => r > b + 40,
  cold: ([r, , b]: number[]) => b > r + 5,
  lightning: ([r, , b]: number[]) => b > r + 15,
  acid: ([r, g, b]: number[]) => g > r + 20 && g > b + 40,
  necrotic: ([, g, b]: number[]) => b > g + 5,
  radiant: ([r, , b]: number[]) => r > b + 30,
  poison: ([r, g, b]: number[]) => g > r + 10 && g > b + 20,
  psychic: ([, g, b]: number[]) => b > g + 30,
} as const

test('the eight built-in Marker Textures each move in their own colour from the true boundary outward, on both screens, and loop without a jump', () =>
  withApp(async (app, dm) => {
    const { player, place, seenByPlayers, finished } = await arena(app, dm)
    await textureClock([dm, player], 1000)
    const types = Object.keys(HUES) as (keyof typeof HUES)[]
    // Origins snap to half Squares.
    const spot = (i: number) => ({ x: 140 + (i % 4) * 280, y: 175 + Math.floor(i / 4) * 280 })
    for (const [i, damageType] of types.entries()) await place({ kind: 'sphere', origin: spot(i), sizeFt: 5, colour: '#9aa0a6', damageType, label: '' })
    // Thunder has none: a plain line, to compare with, in the gap between four of them.
    await place({ kind: 'cube', origin: { x: 245, y: 315 }, sizeFt: 5, colour: '#9aa0a6', damageType: 'thunder', label: '' })

    const band = types.map((_, i) => [0.15, 0.3, 0.45, 0.6].flatMap((d) => ring(spot(i), SQUARE + d * SQUARE, 48)))
    const inside = types.map((_, i) => ring(spot(i), SQUARE - 5))
    const past = types.map((_, i) => ring(spot(i), SQUARE + LIVE_BAND + 4))
    // As far inside its top side, the cube covering (245, 280) to (315, 350).
    const plain = Array.from({ length: 24 }, (_, i) => ({ x: 257 + i * 2, y: 285 }))
    const parts = [...band, ...inside, ...past, plain]
    const first = await finished('all eight', parts, (seen, screen) => {
      types.forEach((type, i) => expect(drawn(seen[i]), `${type} fills its band, ${screen}`).toBeGreaterThan(0.35))
      expect(drawn(seen.at(-1)!), `the plain marker is there, ${screen}`).toBe(1)
    })
    if (shots) {
      await player.screenshot({ path: `${shots}/live-textures-player.png` })
      await dm.screenshot({ path: `${shots}/live-textures-dm.png` })
    }
    for (const screen of screens) {
      const all = first[screen]
      types.forEach((type, i) => {
        const shown = all[i].filter((p) => apart(p, MAP) > 25)
        expect(shown.filter(HUES[type]).length / shown.length, `${type} in its own colour, ${screen}`).toBeGreaterThan(0.85)
        // The area itself keeps its fill right up to the boundary, as without a texture.
        expect(changed(all[types.length + i], all.at(-1)!), `${type} stays outside the boundary, ${screen}`).toBeLessThan(6)
        expect(drawn(all[2 * types.length + i]), `nothing past the ${type} band, ${screen}`).toBe(0)
      })
    }

    // They move, and the last frame of their 6 s goes on into the first as any other does into the next.
    const moment = async (ms: number) => {
      await textureClock([player], ms)
      return split(await seenByPlayers(band.flat()), band)
    }
    const [a, b, last, again, second] = [await moment(3000), await moment(3034), await moment(5967), await moment(6000), await moment(6034)]
    const later = await moment(3500)
    types.forEach((type, i) => {
      // Cold's crystals stand still under what moves.
      expect(changed(a[i], later[i]), `${type} moves`).toBeGreaterThan(type === 'cold' ? 2 : 8)
      if (type === 'lightning') return
      const step = Math.max(changed(a[i], b[i]), changed(again[i], second[i]))
      expect(step, `${type} flows`).toBeGreaterThan(0)
      expect(changed(last[i], again[i]), `${type} loops without a jump`).toBeLessThan(step * 2 + 1)
    })
  }))

test("a live Marker Texture follows all four shapes from their true boundary, round corners and a cone's tip, on both screens", () =>
  withApp(async (app, dm) => {
    const { player, place, finishedAt } = await arena(app, dm)
    const as = { colour: '#e8452c', damageType: 'fire' as const, label: '' }
    await place({ ...as, kind: 'sphere', origin: { x: 175, y: 175 }, sizeFt: 5 })
    await place({ ...as, kind: 'cube', origin: { x: 420, y: 175 }, sizeFt: 10 })
    await place({ ...as, kind: 'cone', origin: { x: 735, y: 175 }, sizeFt: 15 })
    await place({ ...as, kind: 'line', origin: { x: 105, y: 490 }, sizeFt: 40, widthFt: 10 })
    await place({ ...as, kind: 'cone', origin: { x: 875, y: 490 }, sizeFt: 10, damageType: 'radiant' })
    // Outward from a side's middle, or from a corner, `d` px away.
    const out = (d: number): Point[] => [
      ...ring({ x: 175, y: 175 }, SQUARE + d, 12),
      // The cube covers (420, 105) to (560, 245): its corners, along their diagonals, and its sides.
      ...([[420, 105, -1, -1], [560, 105, 1, -1], [560, 245, 1, 1], [420, 245, -1, 1]] as const).map(([x, y, dx, dy]) => ({ x: x + dx * d * Math.SQRT1_2, y: y + dy * d * Math.SQRT1_2 })),
      { x: 420 - d, y: 200 }, { x: 560 + d, y: 175 }, { x: 490, y: 105 - d }, { x: 490, y: 245 + d },
      // Behind the cone's tip, and past its far side.
      { x: 735 - d, y: 175 }, { x: 735 - d * 0.8, y: 175 - d * 0.6 }, { x: 735 - d * 0.8, y: 175 + d * 0.6 }, { x: 945 + d, y: 175 },
      // The line covers (105, 420) to (665, 560).
      ...[200, 350, 500, 600].flatMap((x) => [{ x, y: 420 - d }, { x, y: 560 + d }]),
      { x: 105 - d, y: 470 }, { x: 665 + d, y: 490 },
    ]
    // Of the radiant cone, whose shaders are others, its far side shows that it is drawn too.
    const parts = { near: [...out(10), ...out(14)], past: out(LIVE_BAND + 5), besideRadiant: [470, 490, 510].map((y) => ({ x: 1025, y })) }
    for (const ms of MOMENTS) {
      const seen = await finishedAt(ms, 'all five', parts, ({ near, besideRadiant }, screen) => {
        expect(drawn(near), `flames right from the boundary, corners included, at ${ms} ms, ${screen}`).toBeGreaterThan(0.9)
        expect(drawn(besideRadiant), `the radiant cone's band at ${ms} ms, ${screen}`).toBe(1)
      })
      for (const screen of screens) expect(drawn(seen[screen].past), `none past the band, nor in a spike at a corner, at ${ms} ms, ${screen}`).toBe(0)
      if (shots && ms === MOMENTS[0]) {
        await player.screenshot({ path: `${shots}/live-shapes-player.png` })
        await dm.screenshot({ path: `${shots}/live-shapes-dm.png` })
      }
    }
  }))

test('Cold is still crystals, light blue to white with navy between them, under moving light, on all four shapes and both screens', () =>
  withApp(async (app, dm) => {
    const { player, place, finished } = await arena(app, dm)
    const as = { colour: '#78c8ff', damageType: 'cold' as const, label: '' }
    await place({ ...as, kind: 'sphere', origin: { x: 210, y: 175 }, sizeFt: 5 })
    await place({ ...as, kind: 'cube', origin: { x: 420, y: 175 }, sizeFt: 10 })
    await place({ ...as, kind: 'cone', origin: { x: 735, y: 175 }, sizeFt: 15 })
    await place({ ...as, kind: 'line', origin: { x: 105, y: 490 }, sizeFt: 40, widthFt: 10 })
    /** Points `d` px outside each shape, along its whole boundary but for the corners. */
    const along = (count: number, at: (i: number) => Point) => Array.from({ length: count }, (_, i) => at(i))
    const outside = (d: number) => [
      ring({ x: 210, y: 175 }, SQUARE + d, 90),
      [...along(30, (i) => ({ x: 422 + i * 4.6, y: 105 - d })), ...along(30, (i) => ({ x: 560 + d, y: 107 + i * 4.6 })), ...along(30, (i) => ({ x: 422 + i * 4.6, y: 245 + d }))],
      along(60, (i) => ({ x: 945 + d, y: 75 + i * 3.4 })),
      [...along(100, (i) => ({ x: 110 + i * 5.5, y: 420 - d })), ...along(100, (i) => ({ x: 110 + i * 5.5, y: 560 + d }))],
    ]
    const shapes = ['sphere', 'cube', 'cone', 'line']
    const depths = [2, 10, 18, 26, 34, 47]
    const parts = [...depths.map((d) => outside(d)), outside(LIVE_BAND - 1), outside(LIVE_BAND + 4)]
    const at = async (ms: number) => {
      await textureClock([dm, player], ms)
      return finished(`Cold at ${ms} ms`, parts.flat(), (seen, screen) =>
        shapes.forEach((shape, i) => expect(drawn(seen[i]), `solid right from the boundary at ${ms} ms, ${shape}, ${screen}`).toBeGreaterThan(0.95)),
      )
    }
    const [now, later] = [await at(1000), await at(3000)]
    if (shots) {
      await player.screenshot({ path: `${shots}/cold-player.png` })
      await dm.screenshot({ path: `${shots}/cold-dm.png` })
    }
    const share = (pixels: number[][], is: (p: number[]) => boolean) => pixels.filter(is).length / pixels.length
    for (const screen of screens) {
      shapes.forEach((shape, i) => {
        const of = (seen: number[][][], d: number) => seen[d * 4 + i]
        const crystals = [1, 2, 3].flatMap((d) => of(now[screen], d))
        const what = `${shape}, ${screen}`
        expect(drawn(crystals), `crystals stand close together, ${what}`).toBeGreaterThan(0.9)
        expect(share(crystals, ([r, g, b]) => b > r + 5 || Math.min(r, g, b) > 200), `blue to white, ${what}`).toBeGreaterThan(0.95)
        expect(share(crystals, ([, g, b]) => b > 150 && g > 110), `mostly light, ${what}`).toBeGreaterThan(0.35)
        expect(share(crystals, ([r, g, b]) => Math.min(r, g, b) > 185), `some of it white, ${what}`).toBeGreaterThan(0.03)
        expect(share(crystals, ([r, g, b]) => r < 45 && g < 90 && b < 140), `some navy, ${what}`).toBeGreaterThan(0.03)
        // The tips end on their own, at all heights, rather than at the edge of the band.
        expect(drawn(of(now[screen], 5)), `tips of all heights, ${what}`).toBeLessThan(0.7)
        expect(drawn(of(now[screen], 5)), `tips of all heights, ${what}`).toBeGreaterThan(0.05)
        expect(drawn(of(now[screen], 6)), `no tip cut off at the edge of the band, ${what}`).toBeLessThan(0.03)
        expect(drawn(of(now[screen], 7)), `nothing past the band, ${what}`).toBe(0)
        // Light moves over the crystals, which stay: most points hardly change, though something does.
        const apartBy = crystals.map((p, j) => apart(p, [1, 2, 3].flatMap((d) => of(later[screen], d))[j]))
        expect(apartBy.filter((d) => d < 45).length / apartBy.length, `the crystals stand still, ${what}`).toBeGreaterThan(0.8)
        expect(apartBy.filter((d) => d > 6).length / apartBy.length, `light moves over them, ${what}`).toBeGreaterThan(0.2)
      })
    }
  }))

test('on a 5 ft line and other small markers a live Marker Texture is narrower, so the Squares beside them can still be seen', () =>
  withApp(async (app, dm) => {
    const { player, place, finishedAt } = await arena(app, dm)
    const as = { colour: '#e8452c', damageType: 'acid' as const, label: '' }
    await place({ ...as, kind: 'line', origin: { x: 70, y: 105 }, sizeFt: 60, widthFt: 5 })
    await place({ ...as, kind: 'line', origin: { x: 70, y: 315 }, sizeFt: 60, widthFt: 10 })
    await place({ ...as, kind: 'cube', origin: { x: 140, y: 525 }, sizeFt: 5 })
    await place({ ...as, kind: 'cone', origin: { x: 420, y: 525 }, sizeFt: 5 })
    await place({ ...as, kind: 'sphere', origin: { x: 735, y: 525 }, sizeFt: 5 })
    const xs = Array.from({ length: 60 }, (_, i) => 100 + i * 13)
    const parts = {
      narrowNear: xs.map((x) => ({ x, y: 70 - 12 })),
      narrowFar: xs.map((x) => ({ x, y: 70 - 32 })),
      wideNear: xs.map((x) => ({ x, y: 245 - 24 })),
      wideFar: xs.map((x) => ({ x, y: 245 - 32 })),
      // Just outside the cube's side: it is there.
      cubeNear: [500, 515, 530].map((y) => ({ x: 140 + SQUARE + 4, y })),
      cubeFar: [490, 510, 530, 550].map((y) => ({ x: 140 + SQUARE + 32, y })),
    }
    for (const ms of MOMENTS) {
      const seen = await finishedAt(ms, 'the small markers', parts, ({ narrowNear, wideNear, cubeNear }, screen) => {
        expect(drawn(narrowNear), `slime beside the 5 ft line at ${ms} ms, ${screen}`).toBeGreaterThan(0.8)
        expect(drawn(wideNear), `full width on a 10 ft line at ${ms} ms, ${screen}`).toBeGreaterThan(0.8)
        expect(drawn(cubeNear), `slime beside the 5 ft cube at ${ms} ms, ${screen}`).toBe(1)
      })
      for (const screen of screens) {
        const { narrowFar, wideFar, cubeFar } = seen[screen]
        expect(drawn(narrowFar), `more than half of the Square beside it is bare at ${ms} ms, ${screen}`).toBe(0)
        expect(drawn(wideFar), `full width on a 10 ft line at ${ms} ms, ${screen}`).toBeGreaterThan(0.5)
        expect(drawn(cubeFar), `the Square beside a 5 ft cube at ${ms} ms, ${screen}`).toBe(0)
      }
      if (shots && ms === MOMENTS[0]) {
        await player.screenshot({ path: `${shots}/live-small-player.png` })
        await dm.screenshot({ path: `${shots}/live-small-dm.png` })
      }
    }
  }))

test('every built-in Marker Texture has a solid edge on the true boundary, all along it and all the time, and the bolt of Lightning is never cut off there', () =>
  withApp(async (app, dm) => {
    const { player, place, onBoth, finished } = await arena(app, dm)
    const spots = { lightning: { x: 280, y: 315 }, poison: { x: 840, y: 315 } }
    for (const [damageType, origin] of Object.entries(spots)) await place({ ...fireball, origin, damageType: damageType as 'poison', colour: '#9aa0a6', label: '' })
    const library = await openLibraryTab(dm, 'Textures')
    // Darkness and Smoke on two that have none of their own.
    await library.getByRole('combobox', { name: 'Texture for Thunder' }).selectOption('Darkness')
    await library.getByRole('combobox', { name: 'Texture for Force' }).selectOption('Smoke')
    const previews = TEN.map((name) => library.getByRole('img', { name: `${name === 'Darkness' ? 'Thunder' : name === 'Smoke' ? 'Force' : name} texture` }))
    for (const preview of previews) await expect.poll(() => previewShare(preview, () => true)).toBeGreaterThan(0.1)

    /** How opaque a preview is, 0 to 1, along the boundary: its last row but one, as the last is half a pixel of edge. */
    const edge = (preview: Locator) => preview.evaluate((c: HTMLCanvasElement) => [...c.getContext('2d')!.getImageData(0, c.height - 2, c.width, 1).data].filter((_, i) => i % 4 === 3).map((a) => a / 255))
    const edges: number[][] = previews.map(() => [])
    const along = Object.values(spots).map((at) => ring(at, RADIUS + 2, 120))
    // From the boundary most of the way out, at each of 60 angles round Lightning.
    const rays = Array.from({ length: 24 }, (_, i) => ring(spots.lightning, RADIUS + 1 + i * 1.8, 60))
    const bare = { dm: [0, 0], player: [0, 0] }
    /** At the worst moment, round how much of the marker there is no bolt. */
    const cut = { dm: 0, player: 0 }
    // At the last three the bolt would dip furthest past the boundary, were it not held back.
    const moments = [300, 1100, 1900, 2700, 3683, 4833, 5917]
    await textureClock([dm, player], moments[0])
    await finished('both markers', along, (seen, screen) => Object.keys(spots).forEach((type, i) => expect(drawn(seen[i]), `the edge of ${type} is there, ${screen}`).toBeGreaterThan(0.7)))
    for (const ms of moments) {
      await textureClock([dm, player], ms)
      for (const [i, preview] of previews.entries()) edges[i].push(...(await edge(preview)))
      const seen = await onBoth([...along, ...rays].flat())
      for (const screen of screens) {
        const [ofLightning, ofPoison, ...out] = split(seen[screen], [...along, ...rays])
        for (const [i, pixels] of [ofLightning, ofPoison].entries()) bare[screen][i] += 1 - drawn(pixels)
        cut[screen] = Math.max(cut[screen], along[0].slice(0, 60).filter((_, a) => !out.some((r) => Math.min(...r[a]) > 150)).length / 60)
      }
      if (shots) await player.screenshot({ path: `${shots}/solid-edge-${ms}-player.png` })
    }
    TEN.forEach((name, i) => {
      expect(edges[i].reduce((sum, a) => sum + a, 0) / edges[i].length, `${name} is solid along the boundary`).toBeGreaterThan(0.72)
      expect(edges[i].filter((a) => a < 0.3).length / edges[i].length, `and nowhere faint: ${name}`).toBeLessThan(0.06)
    })
    for (const screen of screens) {
      expect(bare[screen][0] / moments.length, `Lightning's edge shows, ${screen}`).toBeLessThan(0.02)
      expect(bare[screen][1] / moments.length, `Poison's edge shows, ${screen}`).toBeLessThan(0.05)
      expect(cut[screen], `the bolt goes all the way round, ${screen}`).toBeLessThan(0.05)
    }
  }))

test('with Animations off the previews are still pictures too, built-in ones and uploads, in the drawer and in an Item window', () =>
  withApp(async (app, dm) => {
    await arena(app, dm)
    await dm.evaluate(
      async (png) => {
        const r = await window.dndSplitter.library({ type: 'setMarkerTexture', damageType: 'thunder', texture: { png: new Uint8Array(png), frames: 2, layout: 'row' } })
        if (!r.ok) throw new Error(r.error)
      },
      [...solidPng(512, 16, MAGENTA, (x) => (x >= 256 ? GREEN : undefined))],
    )
    const library = await openLibraryTab(dm, 'Textures')
    const fire = library.getByRole('img', { name: 'Fire texture' })
    const upload = library.getByRole('img', { name: 'Thunder texture' })
    /** How many different pictures a preview shows in 0.9 s of its clock, moved on: more than one whole turn of the upload's two frames. */
    const pictures = async (preview: Locator) => new Set(await overTime(preview, 12, 75, (c) => c.toDataURL())).size
    await expect.poll(() => previewShare(fire, isRed)).toBeGreaterThan(0.3)
    expect(await pictures(fire)).toBeGreaterThan(3)
    expect(await pictures(upload)).toBe(2)

    // Switched off while the upload shows its second frame, so that one standing still in just any frame is seen.
    await textureClock([dm], 250)
    await dm.evaluate(() => window.dndSplitter.setAnimations(false))
    await dm.waitForTimeout(300)
    await textureClock([dm], null)
    expect(await picturesLive(fire), 'the built-in one stands still').toBe(1)
    expect(await previewShare(fire, isRed), 'and is still there').toBeGreaterThan(0.3)
    expect(await picturesLive(upload), 'the upload stands still').toBe(1)
    expect(await previewColour(upload)).toEqual(MAGENTA)
    // A choice still shows, also of one nothing has drawn before.
    const colour = library.getByLabel('Colour of the texture for Fire')
    await tryColour(colour, '#35c94a')
    await expect.poll(() => previewShare(fire, isGreen)).toBeGreaterThan(0.3)
    await library.getByRole('combobox', { name: 'Texture for Force' }).selectOption('Smoke')
    await expect.poll(() => previewShare(library.getByRole('img', { name: 'Force texture' }), (p) => Math.max(...p.slice(0, 3)) > 90)).toBeGreaterThan(0.3)
    if (shots) await library.screenshot({ path: `${shots}/previews-still.png` })

    await dm.keyboard.press('Control+Space')
    await dm.getByRole('dialog', { name: 'Search all', exact: true }).getByRole('combobox').fill('Darkness')
    await expect(dm.getByRole('dialog', { name: 'Search all', exact: true }).getByRole('option').first()).toContainText('Darkness')
    await dm.keyboard.press('Enter')
    const win = dm.getByRole('dialog', { name: 'Item window Darkness' })
    await win.getByRole('button', { name: 'Edit Darkness' }).click()
    const { preview } = spellTexture(win)
    await expect.poll(() => previewShare(preview, (p) => Math.max(...p.slice(0, 3)) < 40)).toBeGreaterThan(0.3)
    expect(await picturesLive(preview), 'it stands still in an Item window').toBe(1)
    await dm.evaluate(() => window.dndSplitter.setAnimations(true))
    await expect.poll(() => pictures(preview)).toBeGreaterThan(3)
  }))

for (const [name, breakIt] of [
  ['its shaders are still compiling', 'compiling'],
  ['its shaders do not compile', 'failing'],
  ['there is no WebGL 2 left for it', 'missing'],
] as const) {
  test(`a marker has its plain line while its texture cannot be drawn, on both screens: ${name}`, () =>
    withApp(async (app, dm) => {
      const { player, place, onBoth, untilBoth } = await arena(app, dm)
      for (const w of [dm, player]) {
        await w.evaluate((how) => {
          // Pixi has its own context by now, and never asks for COMPLETION_STATUS_KHR.
          const [gl, canvas] = [WebGL2RenderingContext.prototype, HTMLCanvasElement.prototype]
          const { getProgramParameter } = gl
          const { getContext } = canvas
          if (how === 'missing') canvas.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) { return args[0] === 'webgl2' ? null : (getContext as (...a: unknown[]) => unknown).apply(this, args) } as typeof getContext
          else gl.getProgramParameter = function (program, name) {
            if (name === 0x91b1) return how === 'failing'
            if (how === 'failing' && name === gl.LINK_STATUS && this.canvas instanceof HTMLCanvasElement && !this.canvas.isConnected) return false
            return getProgramParameter.call(this, program, name)
          }
          Object.assign(window, { mend: () => (gl.getProgramParameter = getProgramParameter) })
        }, breakIt)
      }
      await place(fireball)
      await dm.waitForTimeout(1200)
      const [on, beside] = [ring(centre, RADIUS), ring(centre, RADIUS + 8)]
      const lined = async (when: string) => {
        const seen = await onBoth([...on, ...beside])
        for (const screen of screens) {
          const [line, out] = split(seen[screen], [on, beside])
          expect(line.filter((p) => apart(p, [0xe8, 0x45, 0x2c]) < 40).length / line.length, `a line in its colour, ${when}, ${screen}`).toBeGreaterThan(0.9)
          expect(drawn(out), `nothing beside it, ${when}, ${screen}`).toBe(0)
        }
      }
      await lined('at first')
      if (shots) await player.screenshot({ path: `${shots}/plain-line-${breakIt}-player.png` })
      if (breakIt !== 'compiling') {
        await dm.waitForTimeout(1500)
        return lined('for good')
      }
      for (const w of [dm, player]) await w.evaluate(() => (window as unknown as { mend: () => void }).mend())
      await untilBoth(beside, (pixels, screen) => expect(drawn(pixels), `the texture once it can, ${screen}`).toBeGreaterThan(0.7))
    }))
}

test('Lightning holds a shape and snaps to another at irregular moments, and never goes dark', () =>
  withApp(async (app, dm) => {
    const { player, place } = await arena(app, dm)
    await place({ ...fireball, damageType: 'lightning', label: '' })
    const library = await openLibraryTab(dm, 'Textures')
    const preview = library.getByRole('img', { name: 'Lightning texture' })
    await expect.poll(() => previewShare(preview, () => true)).toBeGreaterThan(0.1)
    await textureClock([dm, player], 0)
    /** Which pixels of the preview are the white-hot bolt. */
    const bolt = () =>
      preview.evaluate((c: HTMLCanvasElement) => {
        const { data } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height)
        return Array.from({ length: c.width * c.height }, (_, i) => (Math.min(data[i * 4], data[i * 4 + 1]) > 150 && data[i * 4 + 3] > 150 ? 1 : 0))
      })
    // Two seconds, a tick of 1/25 s at a time.
    const seen: number[][] = []
    for (let tick = 0; tick < 50; tick++) {
      await textureClock([dm], (tick + 0.9) * 40)
      seen.push(await bolt())
    }
    const lit = seen.map((s) => s.reduce((sum, p) => sum + p, 0))
    expect(Math.min(...lit), 'always a bolt').toBeGreaterThan(Math.max(...lit) * 0.2)
    // How much of the bolt is still where it was a tick earlier: most of it while it holds, little after a snap.
    const kept = seen.slice(1).map((now, i) => now.reduce((sum, p, j) => sum + (p && seen[i][j] ? 1 : 0), 0) / Math.min(lit[i], lit[i + 1]))
    const snaps = kept.flatMap((k, i) => (k < 0.45 ? [i] : []))
    expect(snaps.length).toBeGreaterThan(8)
    const holds = new Set(snaps.slice(1).map((s, i) => s - snaps[i]))
    expect(holds.size, 'for a while that is not always as long').toBeGreaterThan(1)
    expect(Math.max(...holds)).toBeLessThanOrEqual(4)
  }))

/** Makes the next file pick answer `path`, as if the DM chose it. */
const pickFile = (app: ElectronApplication, path: string) =>
  app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as typeof dialog.showOpenDialog
  }, path)

const MAGENTA: [number, number, number] = [255, 0, 255]
const GREEN: [number, number, number] = [0, 255, 0]
const near = (p: number[], colour: number[]) => apart(p, colour) < 40
/** The colour in the middle of a texture preview. */
const middleOf = (c: HTMLCanvasElement) => [...c.getContext('2d')!.getImageData(c.width / 2, c.height / 2, 1, 1).data.slice(0, 3)]
const previewColour = (preview: Locator) => preview.evaluate(middleOf)
/** What `read` gives of a preview at `count` moments, `stepMs` apart on the clock Marker Textures cycle by, which runs on afterwards. */
async function overTime<T>(preview: Locator, count: number, stepMs: number, read: (c: HTMLCanvasElement) => T): Promise<T[]> {
  const page = preview.page()
  const from = await page.evaluate(() => performance.now())
  const seen: T[] = []
  for (let i = 0; i < count; i++) {
    await textureClock([page], from + i * stepMs)
    seen.push((await preview.evaluate(read as (e: Element) => unknown)) as T)
  }
  await textureClock([page], null)
  return seen
}
/**
 * How many different pictures a preview shows in 0.9 s of real time, on running clocks. For one that must stand still:
 * moving on the clock it should not follow would miss it moving by another.
 */
const picturesLive = (preview: Locator) =>
  preview.evaluate(async (e) => {
    const seen = new Set<string>()
    for (let i = 0; i < 12; i++) {
      seen.add((e as HTMLCanvasElement).toDataURL())
      await new Promise((done) => setTimeout(done, 75))
    }
    return seen.size
  })
/** Every colour a preview's middle has in the 6 s a built-in texture goes round in: Fire's can stay the same for almost 2 s. */
const previewColours = async (preview: Locator) => [...new Set((await overTime(preview, 24, 250, middleOf)).map(String))].sort()
/** How much of a texture's preview is as `is` says. */
const previewShare = (preview: Locator, is: (p: number[]) => boolean) =>
  preview
    .evaluate((c: HTMLCanvasElement) => {
      const { data } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height)
      return Array.from({ length: c.width * c.height }, (_, i) => [...data.slice(i * 4, i * 4 + 4)])
    })
    .then((pixels) => pixels.filter((p) => p[3] > 100 && is(p)).length / pixels.length)

/** The Theme's background for inputs, as computed inside `host`. */
const inputBackground = (host: Locator) =>
  host.evaluate((e) => {
    const probe = e.appendChild(document.createElement('i'))
    probe.style.backgroundColor = 'var(--input-bg)'
    const colour = getComputedStyle(probe).backgroundColor
    probe.remove()
    return colour
  })

/** Uses another Library folder: an empty new one, as on another computer, unless `folder` says which. */
async function useLibrary(app: ElectronApplication, dm: Page, folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-library-'))) {
  await pickFile(app, folder)
  await dm.evaluate(() => window.dndSplitter.chooseLibraryFolder())
}

/**
 * Saves the Project and opens it with an empty Library, as on another computer, and Sends it, as players see black after
 * opening one. `before` runs in between: the old Project, without the Library. Gives the Library's own folder.
 */
async function toAnotherComputer(app: ElectronApplication, dm: Page, before: () => Promise<void>): Promise<string> {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-texture-'))
  const project = join(folder, 'fight.dndsplit')
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath })) as typeof dialog.showSaveDialog
  }, project)
  await dm.evaluate(() => window.dndSplitter.saveProjectAs())
  const copy = join(folder, 'copy.dndsplit') // the open Project autosaves over the first
  copyFileSync(project, copy)
  const ownLibrary = await dm.evaluate(async () => {
    const r = await window.dndSplitter.loadLibrary()
    return r.ok ? r.library.folder : r.error
  })
  await useLibrary(app, dm)
  await before()
  await pickFile(app, copy)
  await dm.evaluate(() => window.dndSplitter.openProject())
  await dm.getByRole('button', { name: /^Send/ }).click()
  return ownLibrary
}

const disjoint = (a: { x: number; y: number; width: number; height: number }, b: typeof a) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y

test("the DM uploads a sprite sheet for a damage type: it previews, then flickers along the outline on both screens, and goes back to the default", () =>
  withApp(async (app, dm) => {
    const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-texture-'))
    const sheet = join(folder, 'thunder.png')
    // Two frames in a row, 256 px each: magenta, then green.
    writeFileSync(sheet, solidPng(512, 16, MAGENTA, (x) => (x >= 256 ? GREEN : undefined)))
    const { player, place, onBoth, untilBoth } = await arena(app, dm)
    await place({ ...fireball, damageType: 'thunder', label: 'Shatter' })
    const beside = ring(centre, RADIUS + 6)

    const library = await openLibraryTab(dm, 'Textures')
    const table = library.getByRole('table', { name: 'Marker Textures' })
    await expect(table.getByRole('row')).toHaveCount(13)

    // Every row: a preview on its dark ground beside its name, nothing overlapping or outside the drawer.
    const around = (await library.boundingBox())!
    const fits = () => library.locator('.library-body').evaluate((e) => e.scrollWidth <= e.clientWidth)
    // Nor at its narrowest does anything stick out sideways.
    await setLibraryWidth(dm, 280)
    await expect.poll(async () => (await library.boundingBox())!.width).toBe(280)
    if (shots) await library.screenshot({ path: `${shots}/textures-tab-narrow.png` })
    expect(await fits()).toBe(true)
    await setLibraryWidth(dm, around.width)
    await expect.poll(async () => (await library.boundingBox())!.width).toBe(around.width)
    if (shots) await library.screenshot({ path: `${shots}/textures-tab.png` })
    expect(await fits()).toBe(true)
    for (const row of await table.getByRole('row').all()) {
      const boxes = await Promise.all([row.locator('canvas'), row.locator('.name'), row.getByRole('button', { name: 'texture for' }), row.getByRole('combobox'), row.getByRole('button', { name: 'Back to default' })].map(async (l) => (await l.boundingBox())!))
      expect(boxes[0].width).toBeGreaterThan(80)
      expect(boxes[0].height).toBeGreaterThan(15)
      boxes.forEach((box, i) => {
        expect(box.x).toBeGreaterThanOrEqual(around.x)
        expect(box.x + box.width).toBeLessThanOrEqual(around.x + around.width)
        for (const other of boxes.slice(i + 1)) expect(disjoint(box, other)).toBe(true)
      })
    }
    const tabs = await Promise.all((await library.getByRole('tab').all()).map(async (t) => (await t.boundingBox())!))
    // At the usual width all five tabs are on one line.
    for (const box of tabs) expect(box.y).toBe(tabs[0].y)
    expect(tabs.at(-1)!.x + tabs.at(-1)!.width).toBeLessThanOrEqual(around.x + around.width)
    await expect(table.locator('canvas').first()).toHaveCSS('background-color', 'rgb(28, 31, 38)')
    // Fire's built-in one animates; thunder has a still, plain line in its colour.
    const fire = table.getByRole('img', { name: 'Fire texture' })
    await expect.poll(() => previewShare(fire, isRed), 'its shaders are compiled').toBeGreaterThan(0.3)
    expect((await previewColours(fire)).length).toBeGreaterThan(1)
    const thunder = table.getByRole('img', { name: 'Thunder texture' })
    expect(await picturesLive(thunder), 'a still line').toBe(1)
    expect(await previewColours(thunder)).toEqual(['125,107,240'])
    // By now a texture it wrongly had would be drawn, as Fire's is.
    const without = await onBoth([...beside, ...ring(centre, RADIUS)])
    for (const screen of screens) {
      expect(drawn(without[screen].slice(beside.length)), `its marker is there, ${screen}`).toBe(1)
      expect(drawn(without[screen].slice(0, beside.length)), `thunder has no built-in texture, ${screen}`).toBe(0)
    }

    // A file that only looks like a PNG is refused.
    const upload = table.getByRole('button', { name: 'Upload the texture for Thunder' })
    const fake = join(folder, 'fake.png')
    writeFileSync(fake, 'GIF89a, really')
    await pickFile(app, fake)
    await upload.click()
    await expect(library.getByText('A Marker Texture must be a PNG')).toBeVisible()

    await pickFile(app, sheet)
    await upload.click()
    const box = library.getByRole('group', { name: 'New texture for Thunder' })
    const frames = box.getByRole('spinbutton', { name: 'Frames' })
    await expect(frames).toHaveValue('1')
    const save = box.getByRole('button', { name: 'Save' })
    await frames.fill('3')
    await expect(box.getByRole('alert')).toHaveText('512 × 16 px does not divide evenly into 3 frames, in a row or a column')
    await expect(save).toBeDisabled()
    // The refused file's message is gone, and this one wraps inside the drawer.
    await expect(library.getByText('A Marker Texture must be a PNG')).toBeHidden()
    expect(await fits()).toBe(true)
    if (shots) await box.screenshot({ path: `${shots}/textures-uneven.png` })

    await frames.fill('2')
    const preview = box.getByRole('img', { name: 'Preview' })
    await expect(preview).toBeVisible()
    await expect(box.getByRole('button', { name: 'A row' })).toHaveAttribute('aria-pressed', 'true')
    const showsInTurn = async (preview: Locator, colours: number[][]) => {
      for (const [i, colour] of colours.entries()) {
        await textureClock([dm], i * 250)
        await expect.poll(() => previewColour(preview)).toEqual(colour)
      }
    }
    await showsInTurn(preview, [MAGENTA, GREEN])
    // Cut as a column, each frame has both colours side by side, so its second frame is magenta in the middle too.
    await box.getByRole('button', { name: 'A column' }).click()
    await expect.poll(() => previewColour(preview)).toEqual(MAGENTA)
    await box.getByRole('button', { name: 'A row' }).click()
    const boxAt = (await box.boundingBox())!
    expect(boxAt.x + boxAt.width).toBeLessThanOrEqual(around.x + around.width)
    expect((await preview.boundingBox())!.width).toBeCloseTo(192, 0)
    if (shots) await library.screenshot({ path: `${shots}/textures-upload-box.png` })

    await save.click()
    await expect(box).toBeHidden()
    await expect(table.getByRole('button', { name: 'Replace the texture for Thunder' })).toBeVisible()
    // An upload looks as it did before there were live textures: 16 px high, and whole.
    await expect(thunder).toHaveCSS('height', '16px')
    await expect(thunder).toHaveCSS('object-fit', 'fill')
    expect((await thunder.boundingBox())!.height).toBeCloseTo(16, 0)
    await expect(table.getByRole('img', { name: 'Fire texture' })).toHaveCSS('height', '32px')
    if (shots) await library.screenshot({ path: `${shots}/textures-tab-upload.png` })
    await showsInTurn(thunder, [MAGENTA, GREEN])
    // Without Send, both frames show in turn along the outline of the marker already placed, on each screen.
    for (const [at, colour] of [[0, MAGENTA], [250, GREEN]] as const) {
      await textureClock([dm, player], at)
      await untilBoth(beside, (pixels, screen) => expect(pixels.filter((p) => near(p, colour)).length, `the frame at ${at} ms, ${screen}`).toBeGreaterThan(20))
    }
    await textureClock([dm, player], null)
    if (shots) {
      await player.screenshot({ path: `${shots}/textures-own-player.png` })
      await dm.screenshot({ path: `${shots}/textures-own-dm.png` })
    }

    const back = table.getByRole('button', { name: 'Back to default for Thunder' })
    await back.click()
    await expect(back).toBeDisabled()
    await untilBoth(beside, (pixels, screen) => expect(drawn(pixels), `a plain line again, ${screen}`).toBe(0))
    expect(await picturesLive(thunder), 'a still line').toBe(1)
    expect(await previewColours(thunder)).toEqual(['125,107,240'])
  }))

test("a Spell's own texture beats its damage type's, goes with the Project to a computer without it, and can be taken off", () =>
  withApp(async (app, dm) => {
    const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-texture-'))
    const still = join(folder, 'mist.png')
    writeFileSync(still, solidPng(64, 16, GREEN))
    const { player, place, seenByPlayers, untilBoth } = await arena(app, dm)
    const beside = ring(centre, RADIUS + 6)
    const green = (pixels: number[][]) => pixels.filter((p) => near(p, GREEN)).length
    const onlyGreen = () => untilBoth(beside, (pixels, screen) => expect(green(pixels), `all green, ${screen}`).toBe(beside.length))

    const library = await openLibraryTab(dm, 'Spells')
    await library.getByRole('button', { name: 'New Spell' }).click()
    const editor = library.getByRole('form', { name: 'New Spell' })
    await editor.getByRole('textbox', { name: 'Name' }).fill('Green Flames')
    await editor.getByRole('textbox', { name: 'Size in feet' }).fill('15')
    await editor.getByRole('combobox', { name: 'Damage type' }).selectOption('fire')
    const choice = editor.getByRole('group', { name: 'Texture' })
    await expect(choice.getByRole('button', { name: 'From damage type' })).toHaveAttribute('aria-pressed', 'true')
    const save = editor.getByRole('button', { name: 'Save' })
    await expect(save).toBeEnabled()
    await choice.getByRole('button', { name: 'Own' }).click()
    await expect(save).toBeDisabled()
    await pickFile(app, still)
    await editor.getByRole('button', { name: 'Upload…' }).click()
    await expect.poll(() => previewColour(editor.getByRole('img', { name: 'Preview' }))).toEqual(GREEN)
    const choiceBox = (await choice.boundingBox())!
    const damageBox = (await editor.getByRole('combobox', { name: 'Damage type' }).boundingBox())!
    const previewBox = (await editor.getByRole('img', { name: 'Preview' }).boundingBox())!
    const durationBox = (await editor.getByRole('textbox', { name: 'Duration' }).boundingBox())!
    expect(choiceBox.y).toBeGreaterThanOrEqual(damageBox.y + damageBox.height)
    expect(previewBox.y).toBeGreaterThan(choiceBox.y + choiceBox.height)
    expect(durationBox.y).toBeGreaterThanOrEqual(previewBox.y + previewBox.height)
    if (shots) await library.screenshot({ path: `${shots}/textures-spell-editor.png` })
    await save.click()
    await expect(editor).toBeHidden()

    await place({ ...fireball, spellId: 'green-flames', label: 'Green Flames' })
    await onlyGreen()
    if (shots) {
      await player.screenshot({ path: `${shots}/textures-spell-player.png` })
      await dm.screenshot({ path: `${shots}/textures-spell-dm.png` })
    }

    // Saved, and opened on another computer.
    const fire = async () => (await seenByPlayers(beside)).filter(([r, g, b]) => r > g && r > b + 40).length
    const ownLibrary = await toAnotherComputer(app, dm, () => expect.poll(fire).toBeGreaterThan(beside.length * 0.7))
    await onlyGreen()

    // Back in the Library that has it: From damage type gives the marker fire's again.
    await useLibrary(app, dm, ownLibrary)
    await library.getByRole('button', { name: 'Reload Library' }).click()
    await library.getByRole('button', { name: 'Edit Green Flames' }).click()
    const edit = library.getByRole('form', { name: 'Edit Green Flames' })
    await expect(edit.getByRole('button', { name: 'Own' })).toHaveAttribute('aria-pressed', 'true')
    const ownPreview = edit.getByRole('img', { name: 'Its own texture' })
    await expect.poll(() => previewColour(ownPreview)).toEqual(GREEN)
    await expect(ownPreview).toHaveCSS('width', '96px')
    await expect(ownPreview).toHaveCSS('height', '16px')
    if (shots) await library.screenshot({ path: `${shots}/textures-spell-edit.png` })
    await edit.getByRole('button', { name: 'From damage type' }).click()
    await edit.getByRole('button', { name: 'Save' }).click()
    await expect.poll(fire).toBeGreaterThan(beside.length * 0.7)
    await untilBoth(beside, (pixels, screen) => expect(green(pixels), `no green left, ${screen}`).toBe(0))
  }))

const TEN = ['Fire', 'Cold', 'Lightning', 'Acid', 'Necrotic', 'Radiant', 'Poison', 'Psychic', 'Darkness', 'Smoke']
/** Moves a colour input's picker to `colour` without closing it: the input event comes with each move, change only at the end. */
const tryColour = (input: Locator, colour: string) =>
  input.evaluate((e: HTMLInputElement, colour) => {
    // Past React's own setter, which would hide the change from it.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(e, colour)
    e.dispatchEvent(new Event('input', { bubbles: true }))
  }, colour)
const closePicker = (input: Locator) => input.evaluate((e) => void e.dispatchEvent(new Event('change', { bubbles: true })))
const isRed = ([r, g, b]: number[]) => r > g + 20 && r > b + 40
const isGreen = ([r, g, b]: number[]) => g > r + 30 && g > b + 30

test('the DM chooses a built-in Marker Texture and a colour for a damage type, sees it live, and brings both back; markers follow on both screens without Send', () =>
  withApp(async (app, dm) => {
    const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-texture-'))
    const still = join(folder, 'still.png')
    writeFileSync(still, solidPng(64, 16, MAGENTA))
    const { player, place, untilBoth } = await arena(app, dm)
    const others = { x: 840, y: 315 }
    // Thunder has a plain line until the DM chooses; fire has flames.
    await place({ ...fireball, damageType: 'thunder', label: '' })
    await place({ ...fireball, origin: others, label: '' })
    const around = { thunder: [6, 12, 18].flatMap((d) => ring(centre, RADIUS + d)), fire: [6, 12, 18].flatMap((d) => ring(others, RADIUS + d)) }
    /** Waits until most of what is beside a marker is as `is` says, on both screens. */
    const looks = (marker: keyof typeof around, is: (p: number[]) => boolean, what: string) =>
      untilBoth(around[marker], (pixels, screen) => expect(pixels.filter(is).length / pixels.length, `${marker} is ${what}, ${screen}`).toBeGreaterThan(0.6))
    const plain = () => untilBoth(around.thunder, (pixels, screen) => expect(drawn(pixels), `thunder is a plain line, ${screen}`).toBe(0))
    // Fire first: once its flames are drawn, thunder would have any it wrongly had as well.
    await looks('fire', isRed, 'red')
    await plain()

    const library = await openLibraryTab(dm, 'Textures')
    const texture = (type: string) => library.getByRole('combobox', { name: `Texture for ${type}` })
    const colour = (type: string) => library.getByLabel(`Colour of the texture for ${type}`)
    const original = (type: string) => library.getByRole('button', { name: `Original colour for ${type}` })
    const back = (type: string) => library.getByRole('button', { name: `Back to default for ${type}` })
    const preview = (type: string) => library.getByRole('img', { name: `${type} texture` })

    // Every damage type offers all ten, and shows its default; only those with a plain line can choose that.
    await expect(texture('Fire').locator('option')).toHaveText(TEN)
    await expect(texture('Thunder').locator('option')).toHaveText(['Plain line', ...TEN])
    await expect(library.getByRole('combobox')).toHaveCount(13)
    await expect(texture('Fire').locator('option:checked')).toHaveText('Fire')
    await expect(texture('Thunder').locator('option:checked')).toHaveText('Plain line')
    await expect(colour('Fire')).toBeVisible()
    await expect(colour('Thunder')).toHaveCount(0)
    await expect(back('Fire')).toBeDisabled()

    await texture('Thunder').selectOption('Fire')
    await looks('thunder', isRed, 'in flames')
    await expect(back('Thunder')).toBeEnabled()
    await expect(original('Thunder')).toBeDisabled()

    // While the picker is open only the preview follows it; the markers do once it closes.
    await tryColour(colour('Thunder'), '#35c94a')
    await expect.poll(() => previewShare(preview('Thunder'), isGreen)).toBeGreaterThan(0.3)
    await looks('thunder', isRed, 'red still')
    await closePicker(colour('Thunder'))
    await looks('thunder', isGreen, 'green')
    await looks('fire', isRed, 'red still')
    await expect(original('Thunder')).toBeEnabled()
    if (shots) {
      await library.screenshot({ path: `${shots}/built-in-choice-tab.png` })
      await player.screenshot({ path: `${shots}/built-in-choice-player.png` })
      await dm.screenshot({ path: `${shots}/built-in-choice-dm.png` })
    }

    // The controls are under the name, in the Theme's colours, beside nothing they overlap, also in a narrow drawer.
    await expect(texture('Thunder')).toHaveCSS('background-color', await inputBackground(library))
    const width = (await library.boundingBox())!.width
    for (const w of [280, width]) {
      await setLibraryWidth(dm, w)
      await expect.poll(async () => (await library.boundingBox())!.width).toBe(w)
      if (shots) await library.screenshot({ path: `${shots}/built-in-choice-tab-${w}.png` })
      expect(await library.locator('.library-body').evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true)
      const row = library.getByRole('row').filter({ has: dm.getByRole('combobox', { name: 'Texture for Thunder' }) })
      const boxes = await Promise.all([preview('Thunder'), texture('Thunder'), colour('Thunder'), original('Thunder'), row.getByRole('button', { name: 'Upload the texture' }), back('Thunder')].map(async (l) => (await l.boundingBox())!))
      const [outer, name] = [(await library.boundingBox())!, (await row.locator('.name').boundingBox())!]
      boxes.forEach((box, i) => {
        expect(box.width).toBeGreaterThan(18)
        expect(box.height).toBeGreaterThan(15)
        expect(box.x).toBeGreaterThanOrEqual(outer.x)
        expect(box.x + box.width).toBeLessThanOrEqual(outer.x + outer.width)
        for (const other of boxes.slice(i + 1)) expect(disjoint(box, other)).toBe(true)
      })
      for (const box of boxes.slice(1, 4)) {
        expect(box.y).toBeGreaterThanOrEqual(name.y + name.height)
        // On one line at the usual width; the narrowest drawer wraps them.
        if (w === width) expect(Math.abs(box.y + box.height / 2 - boxes[1].y - boxes[1].height / 2)).toBeLessThan(2)
      }
    }

    // Another texture keeps the colour, and Original takes only that off.
    await texture('Thunder').selectOption('Poison')
    await expect(texture('Thunder').locator('option:checked')).toHaveText('Poison')
    await original('Thunder').click()
    await expect(original('Thunder')).toBeDisabled()
    await texture('Thunder').selectOption('Fire')
    await looks('thunder', isRed, 'in its original colour')

    // A damage type with a texture of its own: recoloured, then its original colour, which is its default again.
    await colour('Fire').fill('#35c94a')
    await looks('fire', isGreen, 'green')
    await original('Fire').click()
    await looks('fire', isRed, 'red again')
    await expect(back('Fire')).toBeDisabled()
    await texture('Fire').selectOption('Acid')
    await looks('fire', isGreen, 'slime')
    await back('Fire').click()
    await looks('fire', isRed, 'red again')
    await expect(texture('Fire').locator('option:checked')).toHaveText('Fire')

    // An upload takes its place, in no colour but its own; a built-in one can take it back.
    await pickFile(app, still)
    await library.getByRole('button', { name: 'Upload the texture for Thunder' }).click()
    await library.getByRole('group', { name: 'New texture for Thunder' }).getByRole('button', { name: 'Save' }).click()
    await expect(texture('Thunder').locator('option:checked')).toHaveText('Your upload')
    await expect(colour('Thunder')).toHaveCount(0)
    await expect(original('Thunder')).toHaveCount(0)
    await untilBoth(ring(centre, RADIUS + 6), (pixels, screen) => expect(pixels.filter((p) => near(p, MAGENTA)).length, `the upload is drawn, ${screen}`).toBeGreaterThan(20))
    if (shots) await library.screenshot({ path: `${shots}/built-in-choice-upload.png` })
    await texture('Thunder').selectOption('Fire')
    await looks('thunder', isRed, 'in flames')
    await expect(texture('Thunder').locator('option')).toHaveText(['Plain line', ...TEN, 'Your upload'])
    await back('Thunder').click()
    await expect(texture('Thunder').locator('option')).toHaveText(['Plain line', ...TEN])
    await plain()
    await expect(texture('Thunder').locator('option:checked')).toHaveText('Plain line')
  }))

/** The Library drawer, opened on one of its tabs. */
async function openLibraryTab(dm: Page, tab: 'Spells' | 'Textures') {
  const library = await openLibrary(dm)
  await library.getByRole('tab', { name: tab }).click()
  return library
}

/** The Spell editor's texture controls. */
const spellTexture = (editor: Locator) => ({
  choice: (name: 'From damage type' | 'Built-in' | 'Own') => editor.getByRole('group', { name: 'Texture' }).getByRole('button', { name, exact: true }),
  texture: editor.getByRole('combobox', { name: 'Texture for this Spell' }),
  colour: editor.getByLabel('Colour of the texture for this Spell'),
  original: editor.getByRole('button', { name: 'Original colour for this Spell' }),
  preview: editor.getByRole('img', { name: 'Its own texture' }),
  save: editor.getByRole('button', { name: 'Save' }),
})

test("a Spell's built-in Marker Texture and colour beat its damage type's on every marker of it, on both screens, go with the Project, and come off again", () =>
  withApp(async (app, dm) => {
    const { player, place, untilBoth } = await arena(app, dm)
    const others = { x: 840, y: 315 }
    const library = await openLibraryTab(dm, 'Spells')
    const width = (await library.boundingBox())!.width
    await library.getByRole('button', { name: 'New Spell' }).click()
    const editor = library.getByRole('form', { name: 'New Spell' })
    await editor.getByRole('textbox', { name: 'Name' }).fill('Green Boom')
    await editor.getByRole('textbox', { name: 'Size in feet' }).fill('15')
    await editor.getByRole('combobox', { name: 'Damage type' }).selectOption('thunder')
    const { choice, texture, colour, original, preview, save } = spellTexture(editor)
    await expect(editor.getByRole('group', { name: 'Texture' }).getByRole('button')).toHaveText(['From damage type', 'Built-in', 'Own'])
    await expect(choice('From damage type')).toHaveAttribute('aria-pressed', 'true')
    await expect(texture).toHaveCount(0)

    await choice('Built-in').click()
    await expect(choice('Built-in')).toHaveAttribute('aria-pressed', 'true')
    await expect(choice('From damage type')).toHaveAttribute('aria-pressed', 'false')
    await expect(texture.locator('option')).toHaveText(TEN)
    await expect(save).toBeEnabled()
    await texture.selectOption('Fire')
    await expect.poll(() => previewShare(preview, isRed)).toBeGreaterThan(0.3)
    await expect(original).toBeDisabled()
    // The preview animates, and follows the colour while the picker is still open.
    const looks = new Set<number>()
    await expect.poll(async () => looks.add(await previewShare(preview, isRed)).size).toBeGreaterThan(2)
    await tryColour(colour, '#35c94a')
    await expect.poll(() => previewShare(preview, isGreen)).toBeGreaterThan(0.3)
    await expect(original).toBeDisabled()
    await closePicker(colour)
    await expect(original).toBeEnabled()

    // The controls and the preview, between the choice and Duration, at the usual width and the narrowest.
    for (const w of [280, width]) {
      await setLibraryWidth(dm, w)
      await expect.poll(async () => (await library.boundingBox())!.width).toBe(w)
      await choice('Built-in').scrollIntoViewIfNeeded()
      if (shots) await library.screenshot({ path: `${shots}/spell-built-in-editor-${w}.png` })
      expect(await library.locator('.library-body').evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true)
      const box = async (l: Locator) => (await l.boundingBox())!
      const [outer, group, duration] = await Promise.all([box(library), box(editor.getByRole('group', { name: 'Texture' })), box(editor.getByRole('textbox', { name: 'Duration' }))])
      const choices = await Promise.all((['From damage type', 'Built-in', 'Own'] as const).map((name) => box(choice(name))))
      const controls = await Promise.all([preview, texture, colour, original].map(box))
      for (const boxes of [choices, controls]) {
        boxes.forEach((b, i) => {
          expect(b.width).toBeGreaterThan(20)
          expect(b.height).toBeGreaterThan(15)
          expect(b.x).toBeGreaterThanOrEqual(outer.x)
          expect(b.x + b.width).toBeLessThanOrEqual(outer.x + outer.width)
          for (const other of boxes.slice(i + 1)) expect(disjoint(b, other)).toBe(true)
        })
      }
      for (const b of controls) {
        expect(b.y).toBeGreaterThanOrEqual(group.y + group.height)
        expect(b.y + b.height).toBeLessThanOrEqual(duration.y)
      }
      // Not squeezed: every choice's words are on one line, and at the usual width so are the choices.
      for (const b of choices) expect(b.height).toBeLessThan(32)
      if (w === width) for (const b of choices) expect(b.y).toBe(choices[0].y)
    }
    await expect(texture).toHaveCSS('background-color', await inputBackground(library))
    const background = (l: Locator) => l.evaluate((e) => getComputedStyle(e).backgroundColor)
    expect(await background(choice('Built-in'))).not.toBe(await background(choice('Own')))

    // Own needs an upload; back at Built-in the choice made there still stands.
    await choice('Own').click()
    await expect(texture).toHaveCount(0)
    await expect(save).toBeDisabled()
    await choice('Built-in').click()
    await expect(texture.locator('option:checked')).toHaveText('Fire')
    await expect(colour).toHaveValue('#35c94a')
    await save.click()
    await expect(editor).toBeHidden()

    // At its usual width the Library covers the right marker on a 1920x1080 screen.
    await setLibraryWidth(dm, 280)
    // Two markers of the Spell, and one that only shares its damage type.
    await place({ ...fireball, damageType: 'thunder', spellId: 'green-boom', label: '' })
    await place({ ...fireball, origin: others, sizeFt: 10, damageType: 'thunder', spellId: 'green-boom', label: '' })
    await place({ kind: 'sphere', origin: { x: 595, y: 105 }, sizeFt: 5, colour: '#9aa0a6', damageType: 'thunder', label: '' })
    const beside = [...[6, 12, 18].flatMap((d) => ring(centre, RADIUS + d)), ...[6, 12, 18].flatMap((d) => ring(others, 2 * SQUARE + d))]
    const besidePlain = ring({ x: 595, y: 105 }, SQUARE + 8)
    const green = () => untilBoth(beside, (pixels, screen) => expect(pixels.filter(isGreen).length / pixels.length, `green flames, ${screen}`).toBeGreaterThan(0.6))
    const plain = (points: Point[]) => untilBoth(points, (pixels, screen) => expect(drawn(pixels), `a plain line, ${screen}`).toBe(0))
    await green()
    await plain(besidePlain)
    if (shots) {
      await player.screenshot({ path: `${shots}/spell-built-in-player.png` })
      await dm.screenshot({ path: `${shots}/spell-built-in-dm.png` })
    }

    // To a computer without the Spell, and back.
    const ownLibrary = await toAnotherComputer(app, dm, async () => void (await plain(beside)))
    await green()
    await useLibrary(app, dm, ownLibrary)
    await library.getByRole('button', { name: 'Reload Library' }).click()

    // Opened again it shows what was chosen, and From damage type takes that off.
    await library.getByRole('button', { name: 'Edit Green Boom' }).click()
    const edit = library.getByRole('form', { name: 'Edit Green Boom' })
    const saved = spellTexture(edit)
    await expect(saved.choice('Built-in')).toHaveAttribute('aria-pressed', 'true')
    await expect(saved.texture.locator('option:checked')).toHaveText('Fire')
    await expect(saved.colour).toHaveValue('#35c94a')
    await saved.choice('From damage type').click()
    await expect(saved.texture).toHaveCount(0)
    await saved.save.click()
    await expect(edit).toBeHidden()
    await plain(beside)
  }))

test('Darkness and Fog Cloud have their own textures as they come, and a Library copy of one starts with it, on both screens', () =>
  withApp(async (app, dm) => {
    const { player, moveTo, untilBoth } = await arena(app, dm)
    const library = await openLibraryTab(dm, 'Spells')
    const at = { x: 560, y: 315 }
    const placeSpell = async (name: string) => {
      await library.getByRole('searchbox', { name: 'Spell search' }).fill(name)
      await library.getByRole('button', { name: `Place ${name}`, exact: true }).click()
      await moveTo(at.x, at.y, 3)
      await dm.mouse.down()
      await dm.mouse.up()
      await expect.poll(() => player.evaluate(() => window.__playerModel!.effectMarkers.map((m) => [m.label, m.placedAt !== undefined]))).toEqual([[name, true]])
    }
    /** Waits until most of what is beside the marker is as `is` says, on both screens. */
    const looks = async (radius: number, is: (p: number[]) => boolean, what: string) => {
      const beside = [6, 12, 18, 24].flatMap((d) => ring(at, radius + d, 48))
      await untilBoth(beside, (pixels, screen) => expect(pixels.filter(is).length / pixels.length, `${what}, ${screen}`).toBeGreaterThan(0.5))
      if (!shots) return
      await player.screenshot({ path: `${shots}/spell-default-${what}-player.png` })
      await dm.screenshot({ path: `${shots}/spell-default-${what}-dm.png` })
    }
    /** Waits until the Fog Cloud is filled 20% in this colour over the Map, on both screens; read clear of its strong edge, Origin dot and label. */
    const filled = async (colour: number[], what: string) => {
      const inside = [60, 220].flatMap((r) => ring(at, r))
      const fill = colour.map((v, i) => v * 0.2 + MAP[i] * 0.8)
      await untilBoth(inside, (pixels, screen) => expect(pixels.filter((p) => apart(p, fill) <= 4).length / pixels.length, `${what}, ${screen}`).toBe(1))
    }
    await placeSpell('Darkness')
    await looks(3 * SQUARE, (p) => Math.max(...p) < 40, 'darkness')
    await dm.keyboard.press('Control+z')
    await placeSpell('Fog Cloud')
    await looks(4 * SQUARE, (p) => apart(p, MAP) > 25 && Math.max(...p) - Math.min(...p) < 30 && Math.max(...p) > 90, 'smoke')
    // Nobody coloured it, it has no damage type and its texture no picked colour: it follows the Theme (#422).
    await filled([0xfa, 0xb3, 0x87], "Default's colour")
    await inDark(dm)
    await filled([0xff, 0x7a, 0x1a], "Dark's colour")
    await dm.keyboard.press('Control+z')

    // In an Item window the editor shows the same: Darkness, animating, in controls that stay inside the window.
    await dm.keyboard.press('Control+Space')
    await dm.getByRole('dialog', { name: 'Search all', exact: true }).getByRole('combobox').fill('Darkness')
    await expect(dm.getByRole('dialog', { name: 'Search all', exact: true }).getByRole('option').first()).toContainText('Darkness')
    await dm.keyboard.press('Enter')
    const win = dm.getByRole('dialog', { name: 'Item window Darkness' })
    await win.getByRole('button', { name: 'Edit Darkness' }).click()
    const inWindow = spellTexture(win)
    await expect(inWindow.choice('Built-in')).toHaveAttribute('aria-pressed', 'true')
    await expect(inWindow.texture.locator('option:checked')).toHaveText('Darkness')
    await expect.poll(() => previewShare(inWindow.preview, (p) => Math.max(...p.slice(0, 3)) < 40)).toBeGreaterThan(0.3)
    if (shots) await win.screenshot({ path: `${shots}/spell-built-in-item-window.png` })
    const around = (await win.boundingBox())!
    for (const l of [inWindow.choice('From damage type'), inWindow.choice('Built-in'), inWindow.choice('Own'), inWindow.preview, inWindow.texture, inWindow.colour, inWindow.original]) {
      const b = (await l.boundingBox())!
      expect(b.width).toBeGreaterThan(20)
      expect(b.height).toBeLessThan(40)
      expect(b.x).toBeGreaterThanOrEqual(around.x)
      expect(b.x + b.width).toBeLessThanOrEqual(around.x + around.width)
    }
    await win.getByRole('button', { name: 'Cancel' }).click()
    await win.getByRole('button', { name: 'Close' }).click()
    await expect(win).toBeHidden()

    // Editing the built-in Spell makes a copy, which has its texture until the DM changes it.
    await library.getByRole('list', { name: 'Spells' }).getByText('Fog Cloud', { exact: true }).click()
    await library.getByRole('button', { name: 'Edit Fog Cloud' }).click()
    const editor = library.getByRole('form', { name: 'Edit Fog Cloud' })
    const { choice, texture, colour, original, save } = spellTexture(editor)
    await expect(choice('Built-in')).toHaveAttribute('aria-pressed', 'true')
    await expect(texture.locator('option:checked')).toHaveText('Smoke')
    await expect(original).toBeDisabled()
    await colour.fill('#c92a2a')
    if (shots) await library.screenshot({ path: `${shots}/spell-default-copy.png` })
    await save.click()
    await expect(editor).toBeHidden()
    await placeSpell('Fog Cloud')
    await looks(4 * SQUARE, ([r, g, b]) => r > g + 40 && r > b + 40, 'red smoke')
    await filled([0xc9, 0x2a, 0x2a], "the texture's picked colour, before the Theme's")
  }))

const BLUE = '#2f7dff'

test('all ten built-in Marker Textures work for a damage type, in their own colours and repainted in one, on both screens', () =>
  withApp(async (app, dm) => {
    const { player, place, finished } = await arena(app, dm)
    // One damage type per texture, those with a plain line today included.
    const types = ['acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic'] as const
    const names = TEN.map((n) => n.toLowerCase() as 'fire')
    // Five in a row, 3 Squares apart.
    const spot = (i: number) => ({ x: 140 + (i % 5) * 210, y: 175 + Math.floor(i / 5) * 280 })
    for (const [i, damageType] of types.entries()) await place({ kind: 'sphere', origin: spot(i), sizeFt: 5, colour: '#9aa0a6', damageType, label: '' })
    const choose = (colour?: string) =>
      dm.evaluate(
        async ({ types, names, colour }) => {
          for (const [i, damageType] of types.entries()) {
            const r = await window.dndSplitter.library({ type: 'setMarkerTexture', damageType, texture: { builtIn: names[i], ...(colour ? { colour } : {}) } })
            if (!r.ok) throw new Error(r.error)
          }
        },
        { types, names, colour },
      )
    const bands = types.map((_, i) => [0.1, 0.25, 0.4, 0.55].flatMap((d) => ring(spot(i), SQUARE + d * SQUARE, 48)))
    const shoot = async (what: string) => {
      if (!shots) return
      await player.screenshot({ path: `${shots}/ten-textures-${what}-player.png` })
      await dm.screenshot({ path: `${shots}/ten-textures-${what}-dm.png` })
    }
    const lightness = (pixels: number[][]) => pixels.reduce((sum, p) => sum + Math.max(...p), 0) / pixels.length

    const black = (pixels: number[][]) => pixels.filter((p) => Math.max(...p) < 40).length / pixels.length
    const colourless = (p: number[]) => Math.max(...p) - Math.min(...p) < 30
    await textureClock([dm, player], 1000)
    await choose()
    // The last two chosen show that every choice has arrived: Darkness is black, and Smoke not the Map's green.
    const first = await finished('the original colours', bands, (seen, screen) => {
      expect(black(seen[8]), `Darkness is black, ${screen}`).toBeGreaterThan(0.4)
      expect(seen[9].filter((p) => colourless(p) && Math.max(...p) > 100).length / seen[9].length, `Smoke is light grey, ${screen}`).toBeGreaterThan(0.2)
      names.forEach((name, i) => expect(drawn(seen[i]), `${name} is drawn, ${screen}`).toBeGreaterThan(0.2))
    })
    await shoot('original')
    await choose(BLUE)
    const blue = await finished('all in blue', bands, (seen, screen) =>
      names.forEach((name, i) => expect(changed(first[screen][i], seen[i]), `${name} is repainted, ${screen}`).toBeGreaterThan(name === ('darkness' as string) ? 1 : 5)),
    )
    await shoot('blue')
    for (const screen of screens) {
      names.forEach((name, i) => {
        const [before, after] = [first[screen][i], blue[screen][i]]
        const shown = after.filter((p) => apart(p, MAP) > 25)
        // Whatever shows is blue or white, darkness's black aside; never its old hue.
        expect(shown.filter(([r, , b]) => b >= r - 5).length / shown.length, `${name} in blue, ${screen}`).toBeGreaterThan(0.8)
        // Dark parts stay dark: as light as before, more or less.
        expect(Math.abs(lightness(after) - lightness(before)), `${name} as light as before, ${screen}`).toBeLessThan(70)
      })
      const [darkness, smoke] = [first[screen][8], first[screen][9]]
      // Its two rings next to the boundary are its core; past those are the wisps.
      const core = (pixels: number[][]) => lightness(pixels.slice(0, 96))
      expect(core(blue[screen][8]), `its core stays as black in a colour, ${screen}`).toBeLessThan(core(darkness) + 8)
      expect(blue[screen][8].slice(96).filter(([r, , b]) => b > r + 25).length / 96, `its wisps take the colour, ${screen}`).toBeGreaterThan(0.25)
      expect(lightness(blue[screen][8]), `darker than Necrotic in the same colour, ${screen}`).toBeLessThan(lightness(blue[screen][4]) * 0.8)
      const grey = smoke.filter((p) => apart(p, MAP) > 25)
      expect(grey.filter(colourless).length / grey.length, `Smoke is grey, ${screen}`).toBeGreaterThan(0.7)
      expect(lightness(grey), `and light, ${screen}`).toBeGreaterThan(100)
      // The brightest parts still go to white.
      expect(Math.max(...blue[screen][2].map((p) => Math.min(...p))), `Lightning's bolt is still white-hot, ${screen}`).toBeGreaterThan(170)
    }
  }))

test("a colour repaints all of Cold, its still crystals too, and Cold in several colours at once keeps them apart, on both screens", () =>
  withApp(async (app, dm) => {
    const { player, place, untilBoth } = await arena(app, dm)
    // Three of one size, so all share the crystals that are drawn once: the default Cold, and two damage types that use it.
    const types = ['cold', 'thunder', 'force'] as const
    const spot = (i: number) => ({ x: 210 + i * 350, y: 315 })
    for (const [i, damageType] of types.entries()) await place({ kind: 'sphere', origin: spot(i), sizeFt: 10, colour: '#9aa0a6', damageType, label: '' })
    const choose = (damageType: (typeof types)[number], colour?: string) =>
      dm.evaluate(
        async ({ damageType, colour }) => {
          const r = await window.dndSplitter.library({ type: 'setMarkerTexture', damageType, texture: { builtIn: 'cold', ...(colour ? { colour } : {}) } })
          if (!r.ok) throw new Error(r.error)
        },
        { damageType, colour },
      )
    // Where the crystals stand close together.
    const bands = types.map((_, i) => [10, 18, 26].flatMap((d) => ring(spot(i), 2 * SQUARE + d, 90)))
    const share = (pixels: number[][], is: (p: number[]) => boolean) => pixels.filter(is).length / pixels.length
    const HUE = {
      original: ([r, g, b]: number[]) => b > g && g > r,
      red: ([r, g, b]: number[]) => r > g + 5 && r > b + 5,
      green: ([r, g, b]: number[]) => g > r + 5 && g > b + 5,
    }
    const RED = '#e02a1a'
    const GREEN = '#22b83a'
    const expectColours = async (what: string, hues: (keyof typeof HUE)[]) => {
      const seen = await untilBoth(bands.flat(), (pixels, screen) =>
        // Navy, light and rime alike: only the whitest parts have no hue left.
        split(pixels, bands).forEach((band, i) => expect(share(band, (p) => HUE[hues[i]](p) || Math.min(...p) > 200), `${types[i]} is all ${hues[i]}, ${what}, ${screen}`).toBeGreaterThan(0.93)),
      )
      if (shots) {
        await player.screenshot({ path: `${shots}/cold-colours-${what}-player.png` })
        await dm.screenshot({ path: `${shots}/cold-colours-${what}-dm.png` })
      }
      for (const screen of screens) {
        split(seen[screen], bands).forEach((band, i) => {
          expect(share(band, (p) => Math.max(...p) > 150), `${types[i]}'s crystals are light, ${what}, ${screen}`).toBeGreaterThan(0.35)
          expect(share(band, (p) => Math.min(...p) > 150), `some of it still white, ${what}, ${screen}`).toBeGreaterThan(0.02)
          expect(share(band, (p) => Math.max(...p) < 110), `the gaps still dark, ${what}, ${screen}`).toBeGreaterThan(0.03)
        })
      }
    }

    await choose('thunder', RED)
    await choose('force', GREEN)
    await expectColours('chosen', ['original', 'red', 'green'])
    // Changed while the others show: none keeps, or takes over, another's crystals.
    await choose('cold', GREEN)
    await choose('thunder')
    await choose('force', RED)
    await expectColours('changed', ['green', 'original', 'red'])
  }))

test('a Project shows its built-in choice on a computer whose Library lacks it', () =>
  withApp(async (app, dm) => {
    const { place, untilBoth } = await arena(app, dm)
    await place({ ...fireball, damageType: 'thunder', label: '' })
    await dm.evaluate(() => window.dndSplitter.library({ type: 'setMarkerTexture', damageType: 'thunder', texture: { builtIn: 'fire', colour: '#35c94a' } }))
    const beside = [6, 12, 18].flatMap((d) => ring(centre, RADIUS + d))
    const green = () => untilBoth(beside, (pixels, screen) => expect(pixels.filter(isGreen).length / pixels.length, `green flames, ${screen}`).toBeGreaterThan(0.6))
    await green()

    await toAnotherComputer(app, dm, async () => {
      await untilBoth(beside, (pixels, screen) => expect(drawn(pixels), `a plain line without it, ${screen}`).toBe(0))
    })
    await green()
  }))

test('an upload is kept while a built-in texture is chosen, also after a restart, and chosen again without uploading it anew, on both screens; Back to default clears it', async () => {
  const [userData, folder, libraryFolder] = ['user-data', 'texture', 'library'].map((name) => mkdtempSync(join(tmpdir(), `dnd-splitter-${name}-`)))
  const sheet = join(folder, 'still.png')
  writeFileSync(sheet, solidPng(64, 16, MAGENTA))
  const uploads = () => readdirSync(join(libraryFolder, 'marker-textures'))
  const tab = (library: Locator) => ({
    texture: library.getByRole('combobox', { name: 'Texture for Thunder' }),
    colour: library.getByLabel('Colour of the texture for Thunder'),
    back: library.getByRole('button', { name: 'Back to default for Thunder' }),
    preview: library.getByRole('img', { name: 'Thunder texture' }),
    replace: library.getByRole('button', { name: 'Replace the texture for Thunder' }),
  })
  const start = async (app: ElectronApplication, dm: Page) => {
    const { player, place, untilBoth } = await arena(app, dm)
    await place({ ...fireball, damageType: 'thunder', label: '' })
    const magenta = (is: boolean) =>
      untilBoth(ring(centre, RADIUS + 6), (pixels, screen) => expect(pixels.filter((p) => near(p, MAGENTA)).length > 20, `the upload is drawn, ${screen}`).toBe(is))
    const red = () =>
      untilBoth([6, 12, 18].flatMap((d) => ring(centre, RADIUS + d)), (pixels, screen) => expect(pixels.filter(isRed).length / pixels.length, `flames, ${screen}`).toBeGreaterThan(0.6))
    return { player, magenta, red }
  }
  try {
    await withApp(async (app, dm) => {
      await useLibrary(app, dm, libraryFolder)
      const { magenta, red } = await start(app, dm)
      const library = await openLibraryTab(dm, 'Textures')
      const { texture, back, replace } = tab(library)
      await pickFile(app, sheet)
      await library.getByRole('button', { name: 'Upload the texture for Thunder' }).click()
      await library.getByRole('group', { name: 'New texture for Thunder' }).getByRole('button', { name: 'Save' }).click()
      await magenta(true)

      await texture.selectOption('Fire')
      await red()
      await expect(texture.locator('option:checked')).toHaveText('Fire')
      await expect(texture.locator('option')).toHaveText(['Plain line', ...TEN, 'Your upload'])
      await expect(replace).toBeVisible()
      // A plain line is a default as well, but one the upload outlives.
      await texture.selectOption('Plain line')
      await expect(texture.locator('option:checked')).toHaveText('Plain line')
      await expect(texture.locator('option')).toHaveText(['Plain line', ...TEN, 'Your upload'])
      await expect(back).toBeEnabled()
      await magenta(false)
      await texture.selectOption('Fire')
      await tab(library).colour.fill('#35c94a')
      await expect(library.getByRole('button', { name: 'Original colour for Thunder' })).toBeEnabled()
      expect(uploads()).toHaveLength(1)
    }, userData)

    await withApp(async (app, dm) => {
      const { player, magenta } = await start(app, dm)
      const library = await openLibraryTab(dm, 'Textures')
      const { texture, colour, back, preview, replace } = tab(library)
      await expect(texture.locator('option:checked')).toHaveText('Fire')
      await expect(colour).toHaveValue('#35c94a')
      const kept = texture.locator('option', { hasText: 'Your upload' })
      await expect(kept).toBeEnabled()
      await expect.poll(() => previewShare(preview, isGreen)).toBeGreaterThan(0.3)

      // The row with a kept upload has the controls of any other, in the Theme's colours, side by side, also in a narrow drawer.
      await expect(texture).toHaveCSS('background-color', await inputBackground(library))
      const width = (await library.boundingBox())!.width
      for (const w of [280, width]) {
        await setLibraryWidth(dm, w)
        await expect.poll(async () => (await library.boundingBox())!.width).toBe(w)
        await texture.scrollIntoViewIfNeeded()
        if (shots) await library.screenshot({ path: `${shots}/kept-upload-${w}.png` })
        expect(await library.locator('.library-body').evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true)
        const outer = (await library.boundingBox())!
        const boxes = await Promise.all([preview, texture, colour, replace, back].map(async (l) => (await l.boundingBox())!))
        boxes.forEach((box, i) => {
          expect(box.width).toBeGreaterThan(18)
          expect(box.height).toBeGreaterThan(15)
          expect(box.x).toBeGreaterThanOrEqual(outer.x)
          expect(box.x + box.width).toBeLessThanOrEqual(outer.x + outer.width)
          for (const other of boxes.slice(i + 1)) expect(disjoint(box, other)).toBe(true)
        })
      }

      await texture.selectOption('Your upload')
      await magenta(true)
      await expect(texture.locator('option:checked')).toHaveText('Your upload')
      await expect(colour).toHaveCount(0)
      await expect.poll(() => previewColour(preview)).toEqual(MAGENTA)
      if (shots) {
        await library.screenshot({ path: `${shots}/kept-upload-chosen.png` })
        await player.screenshot({ path: `${shots}/kept-upload-player.png` })
        await dm.screenshot({ path: `${shots}/kept-upload-dm.png` })
      }

      await texture.selectOption('Fire')
      await back.click()
      await expect(texture.locator('option')).toHaveText(['Plain line', ...TEN])
      await expect(back).toBeDisabled()
      await expect(library.getByRole('button', { name: 'Upload the texture for Thunder' })).toBeVisible()
      await magenta(false)
      expect(uploads()).toEqual([])
    }, userData)
  } finally {
    for (const dir of [userData, folder, libraryFolder]) rmSync(dir, { recursive: true, force: true })
  }
})

test('a default put back stays when the DM opens an older Project with another choice, for damage types and a Spell, on both screens; a Library that never chose gets the Project\'s', () =>
  withApp(async (app, dm) => {
    const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-texture-'))
    const sheet = join(folder, 'still.png')
    writeFileSync(sheet, solidPng(64, 16, MAGENTA))
    const { place, untilBoth } = await arena(app, dm)
    // Clear of the Library, which opens over the right of the Map.
    const others = { x: 770, y: 315 }
    const spell = { name: 'Boom', shape: 'sphere' as const, size: 15, damageType: 'force' as const }
    await dm.evaluate(
      async ({ spell, png }) => {
        const api = window.dndSplitter
        await api.library({ type: 'setMarkerTexture', damageType: 'thunder', texture: { builtIn: 'fire', colour: '#35c94a' } })
        await api.library({ type: 'createSpell', spell, texture: { png: new Uint8Array(png), frames: 1, layout: 'row' } })
      },
      { spell, png: [...solidPng(64, 16, MAGENTA)] },
    )
    await place({ ...fireball, damageType: 'thunder', label: '' })
    await place({ ...fireball, origin: others, damageType: 'force', spellId: 'boom', label: '' })

    /** What is beside the two markers, on both screens: thunder's green flames and the Spell's magenta, or plain lines. */
    const shows = async (thunder: 'green' | 'plain', boom: 'magenta' | 'plain') => {
      const map = (p: number[]) => apart(p, MAP) <= 25
      const rings = [centre, others].map((at) => ring(at, RADIUS + 6))
      await untilBoth(rings.flat(), (pixels, screen) => {
        const [ofThunder, ofBoom] = split(pixels, rings)
        expect(ofThunder.filter(thunder === 'green' ? isGreen : map).length / 24, `thunder is ${thunder}, ${screen}`).toBeGreaterThan(thunder === 'green' ? 0.6 : 0.99)
        expect(ofBoom.filter(boom === 'magenta' ? (p) => near(p, MAGENTA) : map).length / 24, `the Spell is ${boom}, ${screen}`).toBeGreaterThan(boom === 'magenta' ? 0.6 : 0.99)
      })
    }
    await shows('green', 'magenta')

    const project = join(folder, 'fight.dndsplit')
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = (async () => ({ canceled: false, filePath })) as typeof dialog.showSaveDialog
    }, project)
    await dm.evaluate(() => window.dndSplitter.saveProjectAs())
    const older = join(folder, 'older.dndsplit')
    copyFileSync(project, older)
    let opened = 0
    /** Opens the Project as it was then, from a copy, as an open one autosaves. */
    const openOlder = async () => {
      const copy = join(folder, `copy-${++opened}.dndsplit`)
      copyFileSync(older, copy)
      await pickFile(app, copy)
      await dm.evaluate(() => window.dndSplitter.openProject())
      await dm.getByRole('button', { name: /^Send/ }).click()
    }

    const library = await openLibraryTab(dm, 'Textures')
    // At its usual width it covers the Spell's marker on a 1920x1080 screen.
    await setLibraryWidth(dm, 280)
    await library.getByRole('button', { name: 'Reload Library' }).click()
    const back = library.getByRole('button', { name: 'Back to default for Thunder' })
    const edit = library.getByRole('form', { name: 'Edit Boom' })
    const { choice, preview, save } = spellTexture(edit)
    const editSpell = async () => {
      // By way of another tab, so no Spell is selected yet.
      await library.getByRole('tab', { name: 'Textures' }).click()
      await library.getByRole('tab', { name: 'Spells' }).click()
      await library.getByRole('list', { name: 'Spells' }).getByText('Boom', { exact: true }).click()
      await library.getByRole('button', { name: 'Edit Boom' }).click()
    }
    /** Puts both back in the drawer, which shows what is drawn now, whoever chose it. */
    const putBack = async () => {
      await library.getByRole('tab', { name: 'Textures' }).click()
      await back.click()
      await expect(back).toBeDisabled()
      await editSpell()
      await expect(choice('Own')).toHaveAttribute('aria-pressed', 'true')
      await choice('From damage type').click()
      await save.click()
      await expect(edit).toBeHidden()
      await shows('plain', 'plain')
    }
    await putBack()
    await openOlder()
    await shows('plain', 'plain')

    // A Library with the Spell, but which never had a choice.
    await useLibrary(app, dm)
    await dm.evaluate((spell) => window.dndSplitter.library({ type: 'createSpell', spell }), spell)
    await library.getByRole('button', { name: 'Reload Library' }).click()
    await openOlder()
    await shows('green', 'magenta')

    // The Spell editor shows the Project's own, and an edit of something else leaves it so.
    await editSpell()
    await expect(choice('Own')).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => previewColour(preview)).toEqual(MAGENTA)
    if (shots) await library.screenshot({ path: `${shots}/project-only-spell.png` })
    await edit.getByRole('textbox', { name: 'Duration' }).fill('1 minute')
    await save.click()
    await expect(edit).toBeHidden()
    await shows('green', 'magenta')

    // Put back there too, it sticks.
    await putBack()
    await openOlder()
    await shows('plain', 'plain')

    // The Spell editor in an Item window does the same, with another Library that never had a choice.
    await useLibrary(app, dm)
    await dm.evaluate((spell) => window.dndSplitter.library({ type: 'createSpell', spell }), spell)
    await library.getByRole('button', { name: 'Reload Library' }).click()
    await openOlder()
    await shows('green', 'magenta')
    await dm.keyboard.press('Control+Space')
    const search = dm.getByRole('dialog', { name: 'Search all', exact: true })
    await search.getByRole('combobox').fill('Boom')
    await expect(search.getByRole('option', { selected: true })).toContainText('Boom')
    await dm.keyboard.press('Enter')
    const win = dm.getByRole('dialog', { name: 'Item window Boom' })
    const form = win.getByRole('form', { name: 'Edit Boom' })
    const inWindow = spellTexture(form)
    await win.getByRole('button', { name: 'Edit Boom' }).click()
    await expect(inWindow.choice('Own')).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => previewColour(inWindow.preview)).toEqual(MAGENTA)
    const around = (await win.boundingBox())!
    const picture = (await inWindow.preview.boundingBox())!
    expect(picture.width).toBeGreaterThan(20)
    expect(picture.height).toBeGreaterThan(5)
    expect(picture.x).toBeGreaterThanOrEqual(around.x)
    expect(picture.x + picture.width).toBeLessThanOrEqual(around.x + around.width)
    if (shots) await win.screenshot({ path: `${shots}/project-only-spell-item-window.png` })
    await form.getByRole('textbox', { name: 'Duration' }).fill('1 minute')
    await inWindow.save.click()
    await expect(form).toBeHidden()
    await expect(win.getByLabel('Boom Spell')).toContainText('1 minute')

    // Still the Project's after that edit, and taken off here it stays off.
    await win.getByRole('button', { name: 'Edit Boom' }).click()
    await expect(inWindow.choice('Own')).toHaveAttribute('aria-pressed', 'true')
    await inWindow.choice('From damage type').click()
    await inWindow.save.click()
    await expect(form).toBeHidden()
    await win.getByRole('button', { name: 'Close' }).click()
    await expect(win).toBeHidden()
    await shows('green', 'plain')
    await openOlder()
    await shows('green', 'plain')
  }))

test("an Effect Marker nobody coloured fills with its texture's picked colour, also as a plain line; a picked one keeps its own, on both screens", () =>
  withApp(async (app, dm) => {
    const { player, onPage, place, untilBoth } = await arena(app, dm)
    const PINK = '#e040d0'
    const other = { x: 840, y: 315 }
    // The first two have no colour, as a fire Spell places them; the pink one has a colour of its own.
    await place({ ...fireball, colour: null, label: '' })
    await place({ kind: 'cube', origin: { x: 490, y: 105 }, sizeFt: 10, damageType: 'fire', label: '' })
    await place({ ...fireball, origin: other, colour: PINK, label: '' })
    const insides = {
      sphere: [40, 100, 160].flatMap((r) => ring(centre, r)),
      cube: [[540, 90], [560, 90], [580, 90], [540, 120], [560, 120], [580, 120]].map(([x, y]) => ({ x, y })),
      pink: [40, 100, 160].flatMap((r) => ring(other, r)),
    }
    /** The fill in the middle, 20% over the Map (60, 90, 60). */
    const FILL = { red: [94, 86, 57], blue: [57, 97, 99], green: [59, 112, 63], pink: [93, 85, 90] }
    const filled = (marker: keyof typeof insides, colour: keyof typeof FILL, when: string) =>
      untilBoth(insides[marker], (pixels, screen) =>
        expect(pixels.filter((p) => apart(p, FILL[colour]) <= 4).length / pixels.length, `the ${marker} is filled ${colour}, ${when}, ${screen}`).toBe(1),
      )
    const fire = (colour?: string) =>
      dm.evaluate(async (colour) => {
        const r = await window.dndSplitter.library({ type: 'setMarkerTexture', damageType: 'fire', texture: colour ? { builtIn: 'fire', colour } : null })
        if (!r.ok) throw new Error(r.error)
      }, colour)
    const shoot = async (name: string) => {
      if (!shots) return
      await player.screenshot({ path: `${shots}/fill-${name}-player.png` })
      await dm.screenshot({ path: `${shots}/fill-${name}-dm.png` })
    }

    await filled('sphere', 'red', 'in the original colour')
    await filled('pink', 'pink', 'in the original colour')

    await fire(BLUE)
    for (const marker of ['sphere', 'cube'] as const) await filled(marker, 'blue', 'with blue fire')
    await filled('pink', 'pink', 'with blue fire')
    await shoot('blue')

    // The plain line is in the colour of the fill, and both still follow.
    const setAnimations = async () => {
      const settings = await openTableViewSettings(dm)
      await settings.getByRole('button', { name: 'Animations' }).click()
      await dm.keyboard.press('Escape')
      await expect(settings).toBeHidden()
    }
    const lined = (at: Point, is: (p: number[]) => boolean, what: string) =>
      untilBoth(ring(at, RADIUS), (pixels, screen) => expect(pixels.filter(is).length / pixels.length, `a ${what} line, ${screen}`).toBeGreaterThan(0.9))
    await setAnimations()
    await lined(centre, ([r, g, b]) => b > 170 && b > r + 80 && b > g + 50, 'blue')
    await lined(other, ([r, g, b]) => r > 150 && b > 140 && r > g + 70, 'pink')
    await filled('sphere', 'blue', 'with Animations off')
    await shoot('plain')
    await fire('#35c94a')
    await lined(centre, ([r, g, b]) => g > 150 && g > r + 70 && g > b + 60, 'green')
    await filled('sphere', 'green', 'with Animations off')
    await setAnimations()
    await filled('sphere', 'green', 'with green fire')

    // Its colour field shows what the Map does; a colour the DM picks there wins.
    const at = await onPage(centre.x + 100, centre.y)
    await dm.mouse.click(at.x, at.y)
    const box = dm.getByRole('region', { name: 'Selected Effect Marker' })
    const own = box.locator('input[type=color]')
    await expect(own).toHaveValue('#35c94a')
    await own.fill(PINK)
    await filled('sphere', 'pink', 'once picked')
    await filled('cube', 'green', 'while another is picked')

    // Back in the original colours its damage type's shows again.
    await fire()
    await filled('cube', 'red', 'in the original colour again')
    await shoot('original')
  }))

test("a Spell's own picked colour fills its markers nobody coloured, over its damage type's, also as a plain line; one the DM coloured keeps its own, on both screens", () =>
  withApp(async (app, dm) => {
    const { player, onPage, moveTo, place, untilBoth } = await arena(app, dm)
    const PINK = '#e040d0'
    const at = { spell: { x: 245, y: 315 }, coloured: { x: 560, y: 315 }, other: { x: 875, y: 315 } }
    await dm.evaluate(async (colour) => {
      const api = window.dndSplitter
      const type = await api.library({ type: 'setMarkerTexture', damageType: 'thunder', texture: { builtIn: 'fire', colour } })
      if (!type.ok) throw new Error(type.error)
      const spell = await api.library({ type: 'createSpell', spell: { name: 'Green Boom', shape: 'sphere', size: 10, damageType: 'thunder', texture: { builtIn: 'smoke', colour: '#35c94a' } } })
      if (!spell.ok) throw new Error(spell.error)
    }, BLUE)

    // Two of the Spell, placed as the DM does, and one that only shares its damage type.
    const library = await openLibraryTab(dm, 'Spells')
    for (const [i, p] of [at.spell, at.coloured].entries()) {
      await library.getByRole('searchbox', { name: 'Spell search' }).fill('Green Boom')
      await library.getByRole('button', { name: 'Place Green Boom', exact: true }).click()
      await moveTo(p.x, p.y, 3)
      await dm.mouse.down()
      await dm.mouse.up()
      await expect.poll(() => player.evaluate(() => window.__playerModel!.effectMarkers.filter((m) => m.placedAt !== undefined).length)).toBe(i + 1)
    }
    await closeLibrary(dm)
    await expect(library).toBeHidden()
    await place({ kind: 'sphere', origin: at.other, sizeFt: 10, damageType: 'thunder', label: '' })

    /** The fill in the middle, 20% over the Map (60, 90, 60). */
    const FILL = { green: [59, 112, 63], blue: [57, 97, 99], pink: [93, 85, 90] }
    // Clear of the strong edge, the Origin dot and the label.
    const inside = (p: Point) => [30, 45].flatMap((r) => ring(p, r))
    const looks = async (marker: keyof typeof at, colour: keyof typeof FILL, when: string) => {
      const seen = await untilBoth([at[marker], ...inside(at[marker])], ([, ...pixels], screen) =>
        expect(pixels.filter((p) => apart(p, FILL[colour]) <= 4).length / pixels.length, `${marker} is filled ${colour}, ${when}, ${screen}`).toBe(1),
      )
      for (const screen of screens) {
        const own = { green: [53, 201, 74], blue: [47, 125, 255], pink: [224, 64, 208] }[colour]
        expect(apart(seen[screen][0], own), `the Origin dot of ${marker} is ${colour}, ${when}, ${screen}`).toBeLessThan(12)
      }
    }
    await looks('spell', 'green', 'as placed')
    await looks('other', 'blue', 'as placed')

    // The DM colours one of the two.
    const click = await onPage(at.coloured.x + 80, at.coloured.y)
    await dm.mouse.click(click.x, click.y)
    const own = dm.getByRole('region', { name: 'Selected Effect Marker' }).locator('input[type=color]')
    await expect(own).toHaveValue('#35c94a')
    await own.fill(PINK)
    await looks('coloured', 'pink', 'once picked')
    await looks('spell', 'green', 'while another is picked')
    // A click beside the markers deselects.
    const beside = await onPage(400, 80)
    await dm.mouse.click(beside.x, beside.y)
    await expect(own).toBeHidden()
    if (shots) {
      await player.screenshot({ path: `${shots}/fill-spell-player.png` })
      await dm.screenshot({ path: `${shots}/fill-spell-dm.png` })
    }

    // The plain line is in the fill's colour.
    const settings = await openTableViewSettings(dm)
    await settings.getByRole('button', { name: 'Animations' }).click()
    await dm.keyboard.press('Escape')
    await expect(settings).toBeHidden()
    const lines = { spell: ([r, g, b]: number[]) => g > 150 && g > r + 70 && g > b + 60, coloured: ([r, g, b]: number[]) => r > 150 && b > 140 && r > g + 70 }
    for (const marker of ['spell', 'coloured'] as const) {
      await untilBoth(ring(at[marker], 2 * SQUARE), (pixels, screen) => expect(pixels.filter(lines[marker]).length / pixels.length, `the plain line of ${marker}, ${screen}`).toBeGreaterThan(0.9))
    }
    await looks('spell', 'green', 'with Animations off')
    await looks('coloured', 'pink', 'with Animations off')
  }))

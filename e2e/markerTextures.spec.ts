// Animated Effect Markers (#285): the Marker Texture along the outline, growing in, and the Animations switch; and the
// DM's own textures (#286), per damage type and per Spell.
import { copyFileSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { mapFit, mapFollowed, mapPoint, pickEffectMarkerTool, playerScreenSettings, showPlayerScreen, windowFor, withApp } from './electronApp'
import { pixelsAt } from './pixels'
import { solidPng } from './pngFixture'
import type { EffectMarkerInput, Point } from '../src/core/types'

const shots = process.env.E2E_SHOTS

const MAP = [60, 90, 60]
/** Map pixels per Square; the band is 0.3 Square wide, so it reaches 10 px to each side of the outline. */
const SQUARE = 70

/** A Map of 1120 x 630 px (16 x 9 Squares), all revealed and Sent, that fills the 16:9 Player Screen. */
async function arena(app: ElectronApplication, dm: Page, map: number[] = MAP) {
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
      await api.dispatch({ type: 'movePlayerViewport', topLeft: { x: 0, y: 0 } })
    },
    { bytes: [...solidPng(1120, 630, map as [number, number, number])], square: SQUARE },
  )
  await showPlayerScreen(dm)
  const player = await windowFor(app, 'player.html')
  await dm.getByRole('button', { name: /^Send/ }).click()
  await expect.poll(() => player.evaluate(() => window.__playerModel?.map?.width)).toBe(1120)
  /** Where a Map point is on the DM Screen now: a drawer, or the box of a selected marker, changes how the Map is fitted. */
  const onPage = (x: number, y: number) => mapPoint(dm, x, y, 1120, 630)
  const onPlayer = await player.evaluate(() => {
    const { mapRect } = window.__playerModel!.viewport
    const fit = Math.min(innerWidth / mapRect.width, innerHeight / mapRect.height)
    return { x: mapRect.x, y: mapRect.y, fit, left: (innerWidth - mapRect.width * fit) / 2, top: (innerHeight - mapRect.height * fit) / 2 }
  })
  const toPlayer = (p: Point) => ({ x: onPlayer.left + (p.x - onPlayer.x) * onPlayer.fit, y: onPlayer.top + (p.y - onPlayer.y) * onPlayer.fit })
  return {
    player,
    onPage,
    moveTo: async (x: number, y: number, steps = 1) => {
      const at = await onPage(x, y)
      await dm.mouse.move(at.x, at.y, { steps })
    },
    place: (marker: EffectMarkerInput) => dm.evaluate((marker) => window.dndSplitter.dispatch({ type: 'addEffectMarker', marker }), marker),
    /** The colours of Map points on each screen. */
    onBoth: async (points: Point[]) => {
      await mapFollowed(dm)
      const { onPage } = await mapFit(dm, 1120, 630)
      const [onDm, onPlayer] = await Promise.all([pixelsAt(dm, dm, points.map((p) => onPage(p.x, p.y))), pixelsAt(player, dm, points.map(toPlayer))])
      return { dm: onDm, player: onPlayer }
    },
  }
}

/** Points around `centre` at `radius`. */
const ring = (centre: Point, radius: number, count = 24) =>
  Array.from({ length: count }, (_, i) => ({ x: centre.x + Math.cos((i / count) * 2 * Math.PI) * radius, y: centre.y + Math.sin((i / count) * 2 * Math.PI) * radius }))

const apart = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i])))
/** How much of what is at these points is not the bare Map, 0 to 1. */
const drawn = (pixels: number[][], map = MAP) => pixels.filter((p) => apart(p, map) > 25).length / pixels.length

/** Stops the clock Effect Markers grow by at `at`, in each of these windows; null lets it run again. */
async function growthClock(windows: Page[], at: number | null) {
  for (const w of windows) {
    await w.evaluate((at) => {
      const clock = Date as DateConstructor & { real?: () => number }
      clock.real ??= Date.now
      Date.now = at === null ? clock.real : () => at
    }, at)
    await w.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  }
}
/**
 * Stops the clock Marker Textures cycle by at `at` ms (each frame shows 250), in each of these windows; null lets it run
 * again. Reading a running one can keep catching the same frame, as a reading takes about as long as a cycle.
 */
async function textureClock(windows: Page[], at: number | null) {
  for (const w of windows) {
    await w.evaluate((at) => {
      if (at === null) delete (performance as { now?: () => number }).now
      else performance.now = () => at
    }, at)
  }
}
/** 1 - 0.7937³ = 0.5: when a marker has grown to half its size. */
const HALF_MS = 206.3

const centre = { x: 280, y: 315 }
const fireball: EffectMarkerInput = { kind: 'sphere', origin: centre, sizeFt: 15, colour: '#e8452c', damageType: 'fire', label: 'Fireball' }
const RADIUS = 3 * SQUARE

test('a Marker Texture flickers along the outline on both screens; the Animations switch takes it off at once, without Send', () =>
  withApp(async (app, dm) => {
    const { player, place, onBoth } = await arena(app, dm)
    await place(fireball)
    await place({ kind: 'cube', origin: { x: 700, y: 315 }, sizeFt: 10, colour: '#9aa0a6' })
    await dm.waitForTimeout(1200)

    // 6 px outside the outline: past today's 3 px line, inside the texture's band. The cube has no damage type.
    const besideSphere = ring(centre, RADIUS + 6)
    const besideCube = [270, 285, 345, 360].map((y) => ({ x: 694, y }))
    const on = await onBoth(besideSphere)
    const cubeOn = await onBoth(besideCube)
    for (const screen of ['dm', 'player'] as const) {
      expect(drawn(on[screen]), `texture beside the sphere, ${screen}`).toBeGreaterThan(0.7)
      expect(drawn(cubeOn[screen]), `nothing beside the cube, ${screen}`).toBe(0)
      // Fire: redder than it is blue, wherever it shows.
      for (const [r, , b] of on[screen].filter((p) => apart(p, MAP) > 25)) expect(r).toBeGreaterThan(b + 40)
    }
    // Nothing past the band, and it moves in place.
    expect(drawn((await onBoth(ring(centre, RADIUS + 16))).player)).toBe(0)
    await expect.poll(async () => (await onBoth(besideSphere)).player.filter((p, i) => apart(p, on.player[i]) > 10).length).toBeGreaterThan(4)
    if (shots) {
      await player.screenshot({ path: `${shots}/marker-textures-on-player.png` })
      await dm.screenshot({ path: `${shots}/marker-textures-on-dm.png` })
    }

    const settings = await playerScreenSettings(dm)
    const animations = settings.getByRole('button', { name: 'Animations' })
    await expect(animations).toHaveAttribute('aria-pressed', 'true')
    // Its row sits between its neighbours in the settings, and looks like the other pressed toggles.
    const box = (await animations.boundingBox())!
    const gridBox = (await settings.getByRole('button', { name: 'Grid on DM Screen' }).boundingBox())!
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
    const off = await settings.getByRole('button', { name: 'Grid on DM Screen' }).evaluate((e) => getComputedStyle(e).backgroundColor)
    await expect(animations).toHaveCSS('background-color', off)
    // Off: today's plain line, in the marker's colour, and nothing beside it.
    await expect.poll(async () => drawn((await onBoth(besideSphere)).player)).toBe(0)
    const line = await onBoth(ring(centre, RADIUS))
    for (const [r, g, b] of line.player) {
      expect(apart([r, g, b], [0xe8, 0x45, 0x2c])).toBeLessThan(40)
    }
    await dm.keyboard.press('Escape')
    await expect(settings).toBeHidden()
    await expect.poll(async () => drawn((await onBoth(besideSphere)).dm)).toBe(0)
    if (shots) await player.screenshot({ path: `${shots}/marker-textures-off-player.png` })

    // Off, a placed marker is full size at once.
    await growthClock([dm, player], await dm.evaluate(() => Date.now()))
    await place({ ...fireball, origin: { x: 840, y: 315 } })
    await expect.poll(async () => drawn((await onBoth(ring({ x: 840, y: 315 }, RADIUS))).player)).toBe(1)
  }))

test('a newly placed Effect Marker grows in on both screens, each from its Origin, and only once', () =>
  withApp(async (app, dm) => {
    const { player, place, onBoth } = await arena(app, dm)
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
    await dm.waitForTimeout(400)
    const half = await onBoth(ring(centre, RADIUS / 2 + 5))
    const full = await onBoth(ring(centre, RADIUS))
    for (const screen of ['dm', 'player'] as const) {
      expect(drawn(half[screen]), `half-size outline, ${screen}`).toBeGreaterThan(0.9)
      expect(drawn(full[screen]), `full outline not there yet, ${screen}`).toBe(0)
    }
    // The cube stretches from the face its Origin is on: that face is there at full width, the far one is not yet.
    const cubeAt = (await player.evaluate(() => window.__playerModel!.effectMarkers[2].placedAt))!
    await growthClock([dm, player], cubeAt + HALF_MS)
    await dm.waitForTimeout(400)
    const near = await onBoth([225, 335].flatMap((y) => [{ x: 595, y }, { x: 665, y }]))
    const far = await onBoth([225, 280, 335].map((y) => ({ x: 735, y })))
    for (const screen of ['dm', 'player'] as const) {
      expect(drawn(near[screen]), `the cube's Origin face and half its length, ${screen}`).toBe(1)
      expect(drawn(far[screen]), `the cube's far face not there yet, ${screen}`).toBe(0)
    }
    if (shots) await player.screenshot({ path: `${shots}/marker-grow-half-player.png` })

    await growthClock([dm, player], null)
    await expect.poll(async () => drawn((await onBoth(ring(centre, RADIUS + 5))).player)).toBeGreaterThan(0.7)
    await dm.waitForTimeout(1000)
    if (shots) {
      await player.screenshot({ path: `${shots}/marker-grow-full-player.png` })
      await dm.screenshot({ path: `${shots}/marker-grow-full-dm.png` })
    }

    // Changed later, it stays full size: right after, all of its outline is there.
    await dm.evaluate(async (id) => window.dndSplitter.dispatch({ type: 'updateEffectMarker', markerId: id, changes: { label: 'Boom' } }), await player.evaluate(() => window.__playerModel!.effectMarkers[0].id))
    await expect.poll(() => player.evaluate(() => window.__playerModel!.effectMarkers[0].label)).toBe('Boom')
    expect(drawn((await onBoth(ring(centre, RADIUS))).player)).toBeGreaterThan(0.9)
  }))

/** How much of these is a placer's solid blue line or dot: nothing pale, dark or see-through (ADR-0008). */
const solid = (pixels: number[][]) => pixels.filter(([r, g, b]) => b > 225 && r < 110 && g < 125).length / pixels.length
/** Whether any of these is darker than the Map, or paler than both the Map and the placer's blue: a second line. */
const edged = (pixels: number[][], map: readonly number[]) => pixels.some(([r, g, b]) => b < map[2] - 3 || r > Math.max(map[0], 110) || g > Math.max(map[1], 125))
/** How blue the least blue of these is, and how unlike the bare Map: above 0 where a placer's fill or glow shows. */
const blue = (pixels: number[][], map: readonly number[]) => Math.min(...pixels.map((p) => Math.min(p[2] - Math.max(p[0], p[1]), apart(p, [...map]))))
/** How much these points changed between two moments, on average. */
const changed = (a: number[][], b: number[][]) => a.reduce((sum, p, i) => sum + apart(p, b[i]), 0) / a.length
/** Whether anything at all, however faint, is on the bare Map at these points. */
const touched = (pixels: number[][], map: readonly number[]) => pixels.some((p) => apart(p, [...map]) > 1)
/** Points every 12 px in a rectangle. */
const grid = (x: number, y: number, width: number, height: number) =>
  Array.from({ length: Math.floor(width / 12) * Math.floor(height / 12) }, (_, i) => ({ x: x + (i % Math.floor(width / 12)) * 12, y: y + Math.floor(i / Math.floor(width / 12)) * 12 }))
const screens = ['dm', 'player'] as const
/** Splits what one read of `parts.flat()` gave back into those parts. */
const split = (pixels: number[][], parts: Point[][]) => {
  let at = 0
  return parts.map((part) => pixels.slice(at, (at += part.length)))
}

for (const [name, map] of [['dark', [45, 45, 45]], ['light', [225, 225, 225]], ['water', [40, 95, 150]]] as const) {
  test(`a Spell is aimed as a blue placer with drifting mist on both screens, and only the click grows the real marker in: ${name} Map`, () =>
    withApp(async (app, dm) => {
      const { player, onPage, moveTo, onBoth } = await arena(app, dm, [...map])
      const shoot = async (step: string) => {
        if (!shots) return
        await dm.screenshot({ path: `${shots}/placer-${name}-${step}-dm.png` })
        await player.screenshot({ path: `${shots}/placer-${name}-${step}-player.png` })
      }
      const markers = () => player.evaluate(() => window.__playerModel!.effectMarkers.map((m) => ({ label: m.label, placed: m.placedAt !== undefined })))
      const aimFireball = async () => {
        const library = dm.getByRole('complementary', { name: 'Library' })
        if (!(await library.isVisible())) await dm.getByRole('button', { name: 'Library', exact: true }).click()
        await library.getByRole('tab', { name: 'Spells' }).click()
        await library.getByRole('searchbox', { name: 'Spell search' }).fill('Fireball')
        await library.getByRole('button', { name: 'Place Fireball', exact: true }).click()
        const at = await onPage(490, 315)
        await dm.mouse.move(at.x, at.y, { steps: 3 })
        await expect.poll(markers).toContainEqual({ label: 'Fireball', placed: false })
      }
      const aimed = { x: 490, y: 315 }
      const outline = ring(aimed, 4 * SQUARE, 180)
      const beside = ring(aimed, 4 * SQUARE + 8)
      // Below the Origin, clear of its dot and both labels.
      const mist = grid(400, 380, 180, 120)
      // Not where the DM Screen puts the placed marker's handle.
      const everywhere = [...outline, ...beside, ...mist].filter((p) => Math.abs(p.y - aimed.y) > 20)
      // Across the line and the Origin's dot, whose radius is 8.4 px, and just past them.
      const across = [-4, -3, -2, 2, 3, 4].flatMap((off) => ring(aimed, 4 * SQUARE + off, 90))
      const dot = [0, 3, 6].flatMap((radius) => ring(aimed, radius, 12))
      const aroundDot = [7, 8, 9, 10, 11].flatMap((radius) => ring(aimed, radius))
      const parts = [outline, beside, ring(aimed, 4 * SQUARE + 30), mist, across, dot, aroundDot]
      /** Checks the placer's look on both screens, and gives the colours of its mist. */
      const expectPlacer = async () => {
        await expect.poll(async () => solid((await onBoth(outline)).player), 'one solid blue line all the way round').toBe(1)
        const all = await onBoth(parts.flat())
        for (const screen of screens) {
          const [on, out, past, fill, over, origin, besideOrigin] = split(all[screen], parts)
          expect(solid(on), `one solid blue line all the way round, ${screen}`).toBe(1)
          expect(edged(over, map), `no dark or pale line along it, ${screen}`).toBe(false)
          expect(solid(origin), `a solid blue Origin dot, ${screen}`).toBe(1)
          expect(edged(besideOrigin, map), `no dark or pale ring around it, ${screen}`).toBe(false)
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
      const before = await expectPlacer()
      await shoot('1-aiming')
      // The mouse rests, and the mist drifts on.
      await dm.waitForTimeout(1500)
      const after = await onBoth(mist)
      for (const screen of screens) expect(changed(before[screen], after[screen]), `the mist drifts, ${screen}`).toBeGreaterThan(1.5)
      await shoot('1-aiming-later')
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
      const redBeside = async (screen: (typeof screens)[number], centre = aimed) =>
        (await onBoth(ring(centre, 4 * SQUARE + 5)))[screen].filter(([r, , b]) => r > b + 10).length
      for (const screen of screens) await expect.poll(() => redBeside(screen), 'its texture').toBeGreaterThan(16)
      await shoot('3-placed')

      // Moving it: it keeps its texture, full size, while the mouse is still down.
      const to = { x: 630, y: 315 }
      await moveTo(490, 385)
      await dm.mouse.down()
      await moveTo(630, 385, 4)
      await expect.poll(() => player.evaluate(() => window.__playerModel!.effectMarkers[0].origin.x)).toBe(to.x)
      for (const screen of screens) await expect.poll(() => redBeside(screen, to), 'its texture while moved').toBeGreaterThan(16)
      await shoot('4-moving')
      await dm.mouse.up()
    }))
}

test('a marker dragged out by hand is a placer until released; with Animations off the full marker then takes its place at once', () =>
  withApp(async (app, dm) => {
    const map = [45, 45, 45]
    const { player, moveTo, onBoth } = await arena(app, dm, map)
    await dm.evaluate(() => window.dndSplitter.setAnimations(false))
    await pickEffectMarkerTool(dm, 'Cube')
    await moveTo(280, 315)
    await dm.mouse.down()
    await moveTo(560, 315, 4)
    await expect.poll(() => player.evaluate(() => window.__playerModel!.effectMarkers.map((m) => m.sizeFt))).toEqual([20])

    // Along its near side, off the corners and the Origin's dot.
    const side = Array.from({ length: 80 }, (_, i) => ({ x: 280, y: 180 + i }))
    const inside = grid(320, 220, 200, 200)
    await expect.poll(async () => solid((await onBoth(side)).player)).toBe(1)
    const aiming = await onBoth([...side, ...inside])
    for (const screen of screens) {
      expect(solid(aiming[screen].slice(0, side.length)), `one solid blue line, ${screen}`).toBe(1)
      expect(blue(aiming[screen].slice(side.length), map), `a blue fill, ${screen}`).toBeGreaterThan(5)
    }
    await dm.waitForTimeout(1500)
    const later = await onBoth([...side, ...inside])
    for (const screen of screens) expect(changed(aiming[screen], later[screen]), `the mist stands still, ${screen}`).toBe(0)
    if (shots) await dm.screenshot({ path: `${shots}/placer-cube-dm.png` })

    await dm.mouse.up()
    await expect.poll(() => player.evaluate(() => window.__playerModel!.effectMarkers[0].placedAt)).toBeDefined()
    const placed = await onBoth([...side, ...inside])
    expect(Math.min(...placed.player.map((p) => p[0] - p[2])), 'its colour, whole at once').toBeGreaterThan(50)
    if (shots) await player.screenshot({ path: `${shots}/placer-cube-placed-player.png` })

    // Undo takes the marker off, and never brings the placer back.
    await dm.keyboard.press('Control+z')
    for (const screen of screens) await expect.poll(async () => touched((await onBoth([...side, ...inside]))[screen], map)).toBe(false)
  }))

test("a Cone's mist stays put on the Map as the placer grows, and is clipped to it; the release leaves none of it", () =>
  withApp(async (app, dm) => {
    const map = [45, 45, 45]
    const { player, onPage, moveTo, onBoth } = await arena(app, dm, map)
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

test('on the DM Screen a selected textured marker has a white line over its band, and one hidden from players a paler band', () =>
  withApp(async (app, dm) => {
    const { place, onBoth, onPage } = await arena(app, dm)
    const hiddenCentre = { x: 840, y: 315 }
    await place(fireball)
    await place({ ...fireball, origin: hiddenCentre, hiddenFromPlayers: true, label: 'Trap' })
    await dm.waitForTimeout(1200)

    // The two flicker in step, so each point beside one compares with the same point beside the other.
    const shown = ring(centre, RADIUS + 6)
    const beside = await onBoth([...shown, ...ring(hiddenCentre, RADIUS + 6)])
    const strength = (pixels: number[][]) => pixels.reduce((sum, p) => sum + apart(p, MAP), 0) / pixels.length
    const [full, pale] = [beside.dm.slice(0, shown.length), beside.dm.slice(shown.length)].map(strength)
    expect(full).toBeGreaterThan(50)
    expect(pale / full, 'half as strong while hidden from players').toBeGreaterThan(0.35)
    expect(pale / full, 'half as strong while hidden from players').toBeLessThan(0.65)
    expect(drawn(beside.player.slice(0, shown.length))).toBeGreaterThan(0.7)
    expect(drawn(beside.player.slice(shown.length)), 'players see none of it').toBe(0)

    const white = (pixels: number[][]) => pixels.filter((p) => Math.min(...p) > 200).length / pixels.length
    const outline = ring(centre, RADIUS)
    expect(white((await onBoth(outline)).dm)).toBe(0)
    const inside = await onPage(centre.x + 100, centre.y + 100)
    await dm.mouse.click(inside.x, inside.y)
    await expect.poll(async () => white((await onBoth(outline)).dm), 'white line once selected').toBeGreaterThan(0.9)
    const selected = await onBoth([...outline, ...shown])
    expect(drawn(selected.dm.slice(outline.length)), 'its band still beside the line').toBeGreaterThan(0.7)
    expect(white(selected.dm.slice(outline.length)), 'the line no wider than a line').toBe(0)
    expect(white(selected.player.slice(0, outline.length)), 'players see no selection').toBe(0)
    if (shots) await dm.screenshot({ path: `${shots}/marker-textures-selected-hidden-dm.png` })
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
const previewColour = (preview: Locator) => preview.evaluate((c: HTMLCanvasElement) => [...c.getContext('2d')!.getImageData(c.width / 2, c.height / 2, 1, 1).data.slice(0, 3)])
/** Every colour a preview's middle has in about two rounds of two frames. */
async function previewColours(preview: Locator) {
  const seen = new Set<string>()
  for (let i = 0; i < 20; i++) {
    seen.add(String(await previewColour(preview)))
    await preview.page().waitForTimeout(50)
  }
  return [...seen].sort()
}
const disjoint = (a: { x: number; y: number; width: number; height: number }, b: typeof a) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y

test("the DM uploads a sprite sheet for a damage type: it previews, then flickers along the outline on both screens, and goes back to the default", () =>
  withApp(async (app, dm) => {
    const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-texture-'))
    const sheet = join(folder, 'thunder.png')
    // Two frames in a row, 256 px each: magenta, then green.
    writeFileSync(sheet, solidPng(512, 16, MAGENTA, (x) => (x >= 256 ? GREEN : undefined)))
    const { player, place, onBoth } = await arena(app, dm)
    await place({ ...fireball, damageType: 'thunder', label: 'Shatter' })
    const beside = ring(centre, RADIUS + 6)
    const outline = async () => {
      const { dm: onDm, player: onPlayer } = await onBoth(beside)
      return [onDm, onPlayer]
    }
    await dm.waitForTimeout(1100)
    for (const pixels of await outline()) expect(drawn(pixels), 'thunder has no built-in texture').toBe(0)

    await dm.getByRole('button', { name: 'Library', exact: true }).click()
    const library = dm.getByRole('complementary', { name: 'Library' })
    await library.getByRole('tab', { name: 'Textures' }).click()
    const table = library.getByRole('table', { name: 'Marker Textures' })
    await expect(table.getByRole('row')).toHaveCount(13)

    // Every row: a preview on its dark ground beside its name, nothing overlapping or outside the drawer.
    const around = (await library.boundingBox())!
    const fits = () => library.locator('.library-body').evaluate((e) => e.scrollWidth <= e.clientWidth)
    // Nor at its narrowest does anything stick out sideways.
    await dm.evaluate(() => window.dndSplitter.setPanelWidth('libraryDrawer', 280))
    await expect.poll(async () => (await library.boundingBox())!.width).toBe(280)
    if (shots) await library.screenshot({ path: `${shots}/textures-tab-narrow.png` })
    expect(await fits()).toBe(true)
    await dm.evaluate((width) => window.dndSplitter.setPanelWidth('libraryDrawer', width), around.width)
    await expect.poll(async () => (await library.boundingBox())!.width).toBe(around.width)
    if (shots) await library.screenshot({ path: `${shots}/textures-tab.png` })
    expect(await fits()).toBe(true)
    for (const row of await table.getByRole('row').all()) {
      const boxes = await Promise.all([row.locator('canvas'), row.locator('td.name'), row.getByRole('button', { name: 'texture for' }), row.locator('td.reset button')].map(async (l) => (await l.boundingBox())!))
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
    expect((await previewColours(table.getByRole('img', { name: 'Fire texture' }))).length).toBeGreaterThan(1)
    const thunder = table.getByRole('img', { name: 'Thunder texture' })
    expect(await previewColours(thunder)).toEqual(['125,107,240'])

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
    await showsInTurn(thunder, [MAGENTA, GREEN])
    // Without Send, both frames show in turn along the outline of the marker already placed, on each screen.
    for (const [at, colour] of [[0, MAGENTA], [250, GREEN]] as const) {
      await textureClock([dm, player], at)
      for (const screen of [0, 1]) await expect.poll(async () => (await outline())[screen].filter((p) => near(p, colour)).length).toBeGreaterThan(20)
    }
    await textureClock([dm, player], null)
    if (shots) {
      await player.screenshot({ path: `${shots}/textures-own-player.png` })
      await dm.screenshot({ path: `${shots}/textures-own-dm.png` })
    }

    const back = table.getByRole('button', { name: 'Back to default for Thunder' })
    await back.click()
    await expect(back).toBeDisabled()
    for (const screen of [0, 1]) await expect.poll(async () => drawn((await outline())[screen])).toBe(0)
    expect(await previewColours(thunder)).toEqual(['125,107,240'])
  }))

test("a Spell's own texture beats its damage type's, goes with the Project to a computer without it, and can be taken off", () =>
  withApp(async (app, dm) => {
    const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-texture-'))
    const still = join(folder, 'mist.png')
    writeFileSync(still, solidPng(64, 16, GREEN))
    const { player, place, onBoth } = await arena(app, dm)
    const beside = ring(centre, RADIUS + 6)
    const green = async (screen: 'dm' | 'player') => (await onBoth(beside))[screen].filter((p) => near(p, GREEN)).length
    const onlyGreen = async () => {
      for (const screen of ['dm', 'player'] as const) await expect.poll(() => green(screen)).toBe(beside.length)
    }

    await dm.getByRole('button', { name: 'Library', exact: true }).click()
    const library = dm.getByRole('complementary', { name: 'Library' })
    await library.getByRole('tab', { name: 'Spells' }).click()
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
    await dm.waitForTimeout(1100)
    await onlyGreen()
    if (shots) {
      await player.screenshot({ path: `${shots}/textures-spell-player.png` })
      await dm.screenshot({ path: `${shots}/textures-spell-dm.png` })
    }

    // Saved, and opened with an empty Library, as on another computer.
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
    await pickFile(app, mkdtempSync(join(tmpdir(), 'dnd-splitter-library-')))
    await dm.evaluate(() => window.dndSplitter.chooseLibraryFolder())
    const fire = async () => (await onBoth(beside)).player.filter(([r, g, b]) => r > g && r > b + 40).length
    await expect.poll(fire).toBeGreaterThan(beside.length * 0.7)
    await pickFile(app, copy)
    await dm.evaluate(() => window.dndSplitter.openProject())
    // Players see black after opening another Project, until a Send.
    await dm.getByRole('button', { name: /^Send/ }).click()
    await onlyGreen()

    // Back in the Library that has it: From damage type gives the marker fire's again.
    await pickFile(app, ownLibrary)
    await dm.evaluate(() => window.dndSplitter.chooseLibraryFolder())
    await library.getByRole('button', { name: 'Reload Library' }).click()
    await library.getByRole('button', { name: 'Edit Green Flames' }).click()
    const edit = library.getByRole('form', { name: 'Edit Green Flames' })
    await expect(edit.getByRole('button', { name: 'Own' })).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => previewColour(edit.getByRole('img', { name: 'Its own texture' }))).toEqual(GREEN)
    if (shots) await library.screenshot({ path: `${shots}/textures-spell-edit.png` })
    await edit.getByRole('button', { name: 'From damage type' }).click()
    await edit.getByRole('button', { name: 'Save' }).click()
    await expect.poll(fire).toBeGreaterThan(beside.length * 0.7)
    await expect.poll(() => green('dm')).toBe(0)
  }))

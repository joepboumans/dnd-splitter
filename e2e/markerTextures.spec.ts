// Animated Effect Markers (#285): the Marker Texture along the outline, growing in, and the Animations switch.
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { mapFit, playerScreenSettings, showPlayerScreen, windowFor, withApp } from './electronApp'
import { pixelsAt } from './pixels'
import { solidPng } from './pngFixture'
import type { EffectMarkerInput, Point } from '../src/core/types'

const shots = process.env.E2E_SHOTS

const MAP = [60, 90, 60]
/** Map pixels per Square; the band is 0.3 Square wide, so it reaches 10 px to each side of the outline. */
const SQUARE = 70

/** A Map of 1120 x 630 px (16 x 9 Squares), all revealed and Sent, that fills the 16:9 Player Screen. */
async function arena(app: ElectronApplication, dm: Page) {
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
    { bytes: [...solidPng(1120, 630, MAP as [number, number, number])], square: SQUARE },
  )
  await showPlayerScreen(dm)
  const player = await windowFor(app, 'player.html')
  await dm.getByRole('button', { name: /^Send/ }).click()
  await expect.poll(() => player.evaluate(() => window.__playerModel?.map?.width)).toBe(1120)
  const { onPage } = await mapFit(dm, 1120, 630)
  const onPlayer = await player.evaluate(() => {
    const { mapRect } = window.__playerModel!.viewport
    const fit = Math.min(innerWidth / mapRect.width, innerHeight / mapRect.height)
    return { x: mapRect.x, y: mapRect.y, fit, left: (innerWidth - mapRect.width * fit) / 2, top: (innerHeight - mapRect.height * fit) / 2 }
  })
  const toPlayer = (p: Point) => ({ x: onPlayer.left + (p.x - onPlayer.x) * onPlayer.fit, y: onPlayer.top + (p.y - onPlayer.y) * onPlayer.fit })
  return {
    player,
    place: (marker: EffectMarkerInput) => dm.evaluate((marker) => window.dndSplitter.dispatch({ type: 'addEffectMarker', marker }), marker),
    /** The colours of Map points on each screen. */
    onBoth: async (points: Point[]) => ({
      dm: await pixelsAt(dm, dm, points.map((p) => onPage(p.x, p.y))),
      player: await pixelsAt(player, dm, points.map(toPlayer)),
    }),
  }
}

/** Points around `centre` at `radius`. */
const ring = (centre: Point, radius: number, count = 24) =>
  Array.from({ length: count }, (_, i) => ({ x: centre.x + Math.cos((i / count) * 2 * Math.PI) * radius, y: centre.y + Math.sin((i / count) * 2 * Math.PI) * radius }))

const apart = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i])))
/** How much of what is at these points is not the bare Map, 0 to 1. */
const drawn = (pixels: number[][]) => pixels.filter((p) => apart(p, MAP) > 25).length / pixels.length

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

test('a newly placed Effect Marker grows from its origin on both screens, and only once', () =>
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

import { writeFileSync } from 'node:fs'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import type { Point } from '../src/core/types'
import { selectedDetails, toolButton } from './dmPanels'
import { clickMap, followSends, openNarrowCombatTracker, showTableViewWindow, unsent, windowFor, withApp } from './electronApp'
import { dispatch } from './pixels'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

/** A 700 x 700 Map with 70 px Squares, a revealed Area over all of it and a Goblin Token centred at (245, 245). */
async function mapWithGoblin(dm: Page) {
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
}

test('a Path planned for a Goblin shows its feet, and on Send players see the Goblin travel it', { tag: '@core' }, () =>
  withApp(async (app, dm) => {
    await mapWithGoblin(dm)
    const player = await windowFor(app, 'player.html')
    const send = dm.getByRole('button', { name: /^Send/ })
    await send.click()
    await expect.poll(() => player.evaluate(() => window.__playerModel?.tokens[0]?.centre ?? null)).toEqual({ x: 245, y: 245 })

    // Select the Goblin, then the Path tool.
    const click = (x: number, y: number) => clickMap(dm, x, y)
    await click(245, 245)
    await expect(selectedDetails(dm)).toContainText('Goblin 1')
    await dm.keyboard.press('w')
    await expect(toolButton(dm, 'Path')).toHaveAttribute('aria-pressed', 'true')

    // Three waypoints: two Squares right (10 ft), one diagonal (the first: 5 ft), two Squares down (10 ft).
    await click(385, 245)
    await click(455, 315)
    await click(455, 455)
    const readout = dm.getByRole('status', { name: 'Movement' })
    await expect(readout).toContainText('Walk 30')
    await expect(readout).toContainText('25 ft')
    await dm.keyboard.press('Enter')

    // The Goblin is at the end and keeps its Path until Send.
    await expect(unsent(dm)).toHaveText('1 Unsent Change')
    await expect(readout).toContainText('25 ft')
    expect(await player.evaluate(() => window.__playerModel?.tokens[0]?.centre)).toEqual({ x: 245, y: 245 })

    // Record where players see the Goblin drawn, frame by frame, across the Send. The Table View window goes in front, so
    // its frames are not throttled behind the DM View.
    await player.bringToFront()
    const trace = player.evaluate(
      () =>
        new Promise<{ x: number; y: number }[]>((resolve) => {
          const seen: { x: number; y: number }[] = []
          const started = performance.now()
          const frame = () => {
            const centre = Object.values(window.__playerTokenCentres ?? {})[0]
            if (centre) seen.push({ ...centre })
            const arrived = centre?.x === 455 && centre.y === 455
            if (!arrived && performance.now() - started < 20_000) requestAnimationFrame(frame)
            else resolve(seen)
          }
          requestAnimationFrame(frame)
        }),
    )
    await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'send' }))
    const seen = await trace

    // It arrives, having gone along the first legs and then down the last one, past the middle waypoint (455, 315).
    expect(seen.at(-1)).toEqual({ x: 455, y: 455 })
    const onEarlierLegs = seen.findIndex((p) => p.y < 315 && (p.x > 245 || p.y > 245))
    const onLastLeg = seen.findIndex((p) => Math.abs(p.x - 455) < 1e-6 && p.y > 315 && p.y < 455)
    expect(onEarlierLegs).toBeGreaterThan(-1)
    expect(onLastLeg).toBeGreaterThan(onEarlierLegs)
    // It went round by the waypoints, never straight across.
    expect(seen.every((p) => p.y <= 245 + 1e-6 || p.x >= 385 - 1e-6)).toBe(true)
    await expect(unsent(dm)).toHaveText('Players see everything')
  }))

/** The Tokens' colours, which nothing else on the Map comes near. */
const MAGENTA = '#ff00ff'
const YELLOW = '#ffff00'
/** The Hall: the only part of the Map clear of Fog is x 210 to 490. */
const HALL = { left: 210, right: 490 }
const RADIUS = 35

/**
 * The Table View window with a 700 x 700 Map of 70 px Squares, clear of Fog in the Hall only, and a Token of each colour,
 * all Sent. `inverse`: by an Inverse Area over the rest, whose Shapes go on past the Map edge.
 */
async function hallWith(app: ElectronApplication, dm: Page, tokens: { at: Point; colour: string; offGrid?: boolean }[], { inverse = false } = {}) {
  const png = [...solidPng(700, 700, [60, 90, 60])]
  await dm.evaluate(async (bytes) => {
    await window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Cave' })
  }, png)
  await dispatch(dm, { type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
  const across = (left: number, right: number, past = 0) => ({ kind: 'rectangle' as const, from: { x: left, y: -past }, to: { x: right, y: 700 + past } })
  const hall = await dispatch(
    dm,
    inverse
      ? { type: 'addArea', name: 'Rest', inverse, shapes: [across(-140, HALL.left, 140), across(HALL.right, 840, 140)] }
      : { type: 'addArea', name: 'Hall', shapes: [across(HALL.left, HALL.right)] },
  )
  await dispatch(dm, { type: 'setRevealed', areaIds: [hall], revealed: true })
  const ids: string[] = []
  for (const { at, colour, offGrid } of tokens) {
    const id = await dispatch(dm, { type: 'addToken', statBlock: { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.' }, at, offGrid })
    await dispatch(dm, { type: 'updateToken', tokenId: id, changes: { colour } })
    ids.push(id)
  }
  await showTableViewWindow(dm)
  const player = await windowFor(app, 'player.html')
  const arrived = await followSends(app, player)
  await dispatch(dm, { type: 'send' })
  await arrived()
  // In front, so its frames are not throttled behind the DM View.
  await player.bringToFront()
  return { player, hall, ids }
}

interface Frame {
  /** Where the Tokens are drawn, by id. */
  centres: Record<string, Point>
  pings: number
  /** Per colour asked for: how many pixels show it, and between which Map x. */
  seen: Record<string, { count: number; left: number; right: number }>
  /** How many pixels past the Map's bottom edge are not black. */
  pastEdge: number
  picture: string | null
}

/** Reads every frame the Table View window draws from now until `stop()`, each from its own pixels. */
async function filmed(player: Page, colours: string[]) {
  await player.evaluate(
    ({ colours, pictures }) => {
      const film = { frames: [] as Frame[], stop: false }
      const canvas = document.querySelector('canvas')!
      const copy = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height })
      const context = copy.getContext('2d', { willReadFrequently: true })!
      const wanted = colours.map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)))
      // Every draw of the canvas clears it first.
      let drew = false
      const { clear } = WebGL2RenderingContext.prototype
      WebGL2RenderingContext.prototype.clear = function (mask) {
        drew = true
        return clear.call(this, mask)
      }
      const record = async () => {
        while (!film.stop) {
          drew = false
          // Just after the Map was drawn, so its canvas still holds that frame.
          await window.__changesDrawn!()
          // With only the mist moving not every tick draws one, and then the canvas is empty.
          if (!drew) continue
          context.drawImage(canvas, 0, 0)
          const { data } = context.getImageData(0, 0, copy.width, copy.height)
          const perPixel = canvas.getBoundingClientRect().width / canvas.width
          const view = window.__tokenLayer!.view
          const mapAt = (x: number, y: number) => view.toLocal({ x: x * perPixel, y: y * perPixel })
          const seen: Frame['seen'] = {}
          wanted.forEach((rgb, k) => {
            const found = { count: 0, left: Infinity, right: -Infinity }
            for (let i = 0; i < data.length; i += 4) {
              if (Math.abs(data[i] - rgb[0]) > 60 || Math.abs(data[i + 1] - rgb[1]) > 60 || Math.abs(data[i + 2] - rgb[2]) > 60) continue
              const { x } = mapAt((i / 4) % copy.width, 0)
              found.count++
              found.left = Math.min(found.left, x)
              found.right = Math.max(found.right, x)
            }
            seen[colours[k]] = found
          })
          let pastEdge = 0
          const edge = Math.ceil(view.toGlobal({ x: 0, y: 700 }).y / perPixel) + 2
          for (let i = edge * copy.width * 4; i < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] > 30) pastEdge++
          const centres = structuredClone(window.__playerTokenCentres ?? {})
          film.frames.push({ centres, pings: window.__playerPingsDrawn?.length ?? 0, seen, pastEdge, picture: pictures ? copy.toDataURL() : null })
        }
      }
      Object.assign(window, { film, filming: record() })
    },
    { colours, pictures: !!shots },
  )
  return {
    /** Every frame, once at least `after` more are drawn. */
    async stop(name: string, after = 3): Promise<Frame[]> {
      const frames = await player.evaluate(async (after) => {
        const { film, filming } = window as unknown as { film: { frames: Frame[]; stop: boolean }; filming: Promise<void> }
        for (let n = 0; n < after; n++) await window.__changesDrawn!()
        film.stop = true
        await filming
        return film.frames
      }, after)
      if (shots) frames.forEach((f, i) => writeFileSync(`${shots}/${name}-${String(i).padStart(3, '0')}.png`, Buffer.from(f.picture!.split(',')[1], 'base64')))
      return frames
    },
  }
}

/** Nothing of a Token shows outside the Hall in any frame. */
function expectOnlySeenInHall(frames: Frame[], colour: string) {
  for (const { seen } of frames) {
    if (!seen[colour].count) continue
    expect(seen[colour].left).toBeGreaterThan(HALL.left - 2)
    expect(seen[colour].right).toBeLessThan(HALL.right + 2)
  }
}

test('on Send players see one Token travel into Fog and another out of it, and nothing of either under Fog', () =>
  withApp(async (app, dm) => {
    const { player, ids } = await hallWith(app, dm, [
      { at: { x: 315, y: 245 }, colour: MAGENTA },
      { at: { x: 105, y: 105 }, colour: YELLOW },
    ])
    const [into, out] = ids
    await dispatch(dm, { type: 'moveTokenAlongPath', tokenId: into, waypoints: [{ x: 455, y: 245 }, { x: 455, y: 385 }, { x: 665, y: 385 }] })
    await dispatch(dm, { type: 'moveTokenAlongPath', tokenId: out, waypoints: [{ x: 105, y: 455 }, { x: 315, y: 455 }] })
    const arrived = await followSends(app, player)
    const film = await filmed(player, [MAGENTA, YELLOW])
    await dispatch(dm, { type: 'send' })
    await arrived()
    const frames = await film.stop('into-and-out')

    // Into Fog: along both corners and on under the Fog, then no longer drawn.
    const magenta = frames.flatMap((f) => (f.centres[into] ? [{ at: f.centres[into], ...f.seen[MAGENTA] }] : []))
    expect(magenta.some(({ at }) => at.x > 315 && at.x < 455 && at.y === 245)).toBe(true)
    expect(magenta.some(({ at }) => Math.abs(at.x - 455) < 1e-6 && at.y > 245 && at.y < 385)).toBe(true)
    expect(magenta.some(({ at }) => at.x > HALL.right + RADIUS && at.y === 385)).toBe(true)
    expect(magenta.every(({ at }) => at.y === 245 || at.x > 454)).toBe(true)
    expect(frames.at(-1)!.centres).not.toHaveProperty(into)
    // It shows while it is in the Hall, less and less as it goes under the Fog.
    const whole = magenta[0].count
    expect(whole).toBeGreaterThan(100)
    for (const { at, count } of magenta) if (at.x < HALL.right - 2 * RADIUS) expect(count).toBeGreaterThan(whole * 0.9)
    for (const { at, count } of magenta) if (at.x > HALL.right + RADIUS) expect(count).toBe(0)
    expect(frames.at(-1)!.seen[MAGENTA].count).toBe(0)

    // Out of Fog: under it round the corner, then into the Hall, where it stays.
    const yellow = frames.flatMap((f) => (f.centres[out] ? [{ at: f.centres[out], ...f.seen[YELLOW] }] : []))
    expect(yellow.some(({ at }) => at.x === 105 && at.y > 105 && at.y < 455)).toBe(true)
    expect(yellow.some(({ at }) => at.x > 105 && at.x < 315 && at.y === 455)).toBe(true)
    for (const { at, count } of yellow) if (at.x < HALL.left - RADIUS) expect(count).toBe(0)
    expect(yellow.at(-1)!.at).toEqual({ x: 315, y: 455 })
    expect(yellow.at(-1)!.count).toBeGreaterThan(whole * 0.9)

    expectOnlySeenInHall(frames, MAGENTA)
    expectOnlySeenInHall(frames, YELLOW)
  }))

test('players glimpse a Token crossing from Fog to Fog, and DM edits and another Send during and after it change nothing', () =>
  withApp(async (app, dm) => {
    const { player, hall, ids } = await hallWith(app, dm, [{ at: { x: 105, y: 245 }, colour: MAGENTA }])
    const [id] = ids
    await dispatch(dm, { type: 'moveTokenAlongPath', tokenId: id, waypoints: [{ x: 595, y: 245 }] })
    const arrived = await followSends(app, player)
    const film = await filmed(player, [MAGENTA])
    await dispatch(dm, { type: 'send' })
    // Each edit makes the main process send the model again: on its way in the Hall, and once it is gone.
    await expect.poll(() => player.evaluate((id) => (window.__playerTokenCentres?.[id]?.x ?? 0) > 245, id), { intervals: [10] }).toBe(true)
    await dispatch(dm, { type: 'renameArea', areaId: hall, name: 'Great hall' })
    await dispatch(dm, { type: 'send' })
    await arrived()
    await dispatch(dm, { type: 'renameArea', areaId: hall, name: 'Long hall' })
    await dispatch(dm, { type: 'send' })
    await arrived()
    const frames = await film.stop('glimpse', 5)

    const drawn = frames.map((f) => f.centres[id]?.x)
    const first = drawn.findIndex((x) => x !== undefined)
    const gone = drawn.findIndex((x, i) => i > first && x === undefined)
    const crossing = drawn.slice(first, gone) as number[]
    // Always onward, once, under the Fog at both ends.
    expect(crossing).toEqual([...crossing].sort((a, b) => a - b))
    expect(crossing[0]).toBeLessThan(HALL.left)
    expect(crossing.at(-1)).toBeGreaterThan(HALL.right)
    expect(drawn.slice(gone).every((x) => x === undefined)).toBe(true)
    expect(frames.some((f) => f.seen[MAGENTA].count > 100)).toBe(true)
    expect(frames.at(-1)!.seen[MAGENTA].count).toBe(0)
    expectOnlySeenInHall(frames, MAGENTA)
  }))

test('a Token travelling out of Fog along the Map edge shows neither past that edge nor by its Ping until it is out', { tag: '@local' }, () =>
  withApp(async (app, dm) => {
    // Half of it is past the bottom of the Map, where there is no Fog.
    const { player, ids } = await hallWith(app, dm, [{ at: { x: 60, y: 695 }, colour: MAGENTA, offGrid: true }])
    const [id] = ids
    await dispatch(dm, { type: 'moveTokenAlongPath', tokenId: id, waypoints: [{ x: 350, y: 695 }] })
    const arrived = await followSends(app, player)
    const film = await filmed(player, [MAGENTA])
    await dispatch(dm, { type: 'send' })
    await dispatch(dm, { type: 'ping', target: { tokenId: id } })
    await arrived()
    const frames = await film.stop('map-edge')

    const under = frames.filter((f) => f.centres[id] && f.centres[id].x > 60 && f.centres[id].x < HALL.left - RADIUS)
    expect(under.length).toBeGreaterThan(3)
    expect(under.map((f) => [f.pastEdge, f.pings, f.seen[MAGENTA].count])).toEqual(under.map(() => [0, 0, 0]))
    // Out of the Fog it is drawn whole, with its Ping.
    const out = frames.at(-1)!
    expect(out.centres[id]).toEqual({ x: 350, y: 695 })
    expect(out.pastEdge).toBeGreaterThan(100)
    expect(frames.some((f) => f.pings === 1)).toBe(true)
  }))

test('a Token travelling half past the Map edge inside the Shape of a revealed Inverse Area shows only once it is out', { tag: '@local' }, () =>
  withApp(async (app, dm) => {
    const { player, ids } = await hallWith(app, dm, [{ at: { x: 60, y: 695 }, colour: MAGENTA, offGrid: true }], { inverse: true })
    const [id] = ids
    await dispatch(dm, { type: 'moveTokenAlongPath', tokenId: id, waypoints: [{ x: 350, y: 695 }] })
    const arrived = await followSends(app, player)
    const film = await filmed(player, [MAGENTA])
    await dispatch(dm, { type: 'send' })
    await arrived()
    const frames = await film.stop('inverse-map-edge')

    const under = frames.filter((f) => f.centres[id] && f.centres[id].x > 60 && f.centres[id].x < HALL.left - RADIUS)
    expect(under.length).toBeGreaterThan(3)
    expect(under.map((f) => f.seen[MAGENTA].count)).toEqual(under.map(() => 0))
    expect(frames.at(-1)!.centres[id]).toEqual({ x: 350, y: 695 })
    expect(frames.at(-1)!.seen[MAGENTA].count).toBeGreaterThan(100)
  }))

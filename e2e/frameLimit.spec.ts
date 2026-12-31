import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { barePoint, browserWindowShowing, followSends, mapFollowed, mapPoint, openNarrowCombatTracker, showTableViewWindow, windowFor, withApp } from './electronApp'
import { markersFullSize, mistClock, textureClock } from './clocks'
import type { Point } from '../src/core/types'
import { canvasPicture, dispatch, firstPictureAt, is, onScreen, pictureRound, type Picture } from './pixels'
import { solidPng } from './pngFixture'

/** Every frame in which `page` draws its canvas in the next `ms`, as how many corners the shapes in it have. */
const framesDrawn = (page: Page, ms = 1000) =>
  page.evaluate(async (ms) => {
    const proto = WebGL2RenderingContext.prototype
    const { clear, drawElements } = proto
    const frames = new Map<number, number>()
    // All that is drawn for one frame shares the timeline's time.
    const drew = (corners: number) => {
      const at = document.timeline.currentTime as number
      frames.set(at, (frames.get(at) ?? 0) + corners)
    }
    // Every draw of the canvas clears it first.
    proto.clear = function (mask) {
      drew(0)
      return clear.call(this, mask)
    }
    proto.drawElements = function (mode, count, type, offset) {
      drew(count)
      return drawElements.call(this, mode, count, type, offset)
    }
    await new Promise((done) => setTimeout(done, ms))
    Object.assign(proto, { clear, drawElements })
    return [...frames.values()]
  }, ms)

/** How many times a second `page` draws its canvas, over one second. */
const drawsPerSecond = async (page: Page) => (await framesDrawn(page)).length

/**
 * How many pixels of two pictures differ by more than `by` shades. The lines of Areas on the DM View can be smoothed a little
 * otherwise each time, also where one crosses another.
 */
const differ = (a: Picture, b: Picture, by = 24) => a.where((rgb, x, y) => b.at(x - a.clip.x + b.clip.x, y - a.clip.y + b.clip.y).some((v, i) => !(Math.abs(v - rgb[i]) <= by))).length

/** Pans the DM View with the right button, from its middle. */
async function pan(dm: Page, dx: number, dy: number, steps = 5) {
  const at = await barePoint(dm)
  await dm.mouse.move(at.x, at.y)
  await dm.mouse.down({ button: 'right' })
  await dm.mouse.move(at.x + dx, at.y + dy, { steps })
  await dm.mouse.up({ button: 'right' })
}

/** Reveals a Hall with these corners on the Map; returns its id. */
async function revealedHall(dm: Page, points: Point[] = HALL): Promise<string> {
  const hall = await dispatch(dm, { type: 'addArea', name: 'Hall', shapes: [{ kind: 'polygon', points: points.map((p) => ({ ...p, offGrid: true })) }] })
  await dispatch(dm, { type: 'setRevealed', areaIds: [hall], revealed: true })
  return hall
}
/** One of its sides slants through (350, 270). */
const HALL = [{ x: 250, y: 250 }, { x: 450, y: 290 }, { x: 380, y: 450 }]

/** Opens a plain Map of 700 x 700. */
const importMap = (dm: Page) =>
  dm.evaluate(async (bytes) => {
    await window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Frames' })
  }, [...solidPng(700, 700, [60, 90, 60])])

/** Opens that Map with an Inverse Area on it, Sent to a Table View window, which is returned. */
async function sentMap(app: ElectronApplication, dm: Page): Promise<Page> {
  await importMap(dm)
  await dispatch(dm, { type: 'addArea', name: 'Around', shapes: [{ kind: 'rectangle', from: { x: 200, y: 200 }, to: { x: 500, y: 500 } }], inverse: true })
  await showTableViewWindow(dm)
  const player = await windowFor(app, 'player.html')
  const sent = await followSends(app, player)
  await dispatch(dm, { type: 'send' })
  await sent()
  await mapFollowed(dm)
  return player
}

test('the Map is drawn at most as often as the tests ask, on both screens (#455)', () =>
  withApp(async (app, dm) => {
    const player = await sentMap(app, dm)
    const mist = await drawsPerSecond(player)
    expect(mist).toBeGreaterThan(0)
    expect(mist).toBeLessThanOrEqual(12)
    // The DM View is drawn only while something changes.
    const panned = drawsPerSecond(dm)
    await pan(dm, 60, 40, 60)
    expect(await panned).toBeGreaterThan(0)
    expect(await panned).toBeLessThanOrEqual(12)
  }, undefined, { maxFps: 10 }))

for (const scale of [1, 1.5, 1.75])
  test(`a Map at rest is not drawn again on the DM View, and the mist or a Marker Texture alone 30 times a second, at ${scale * 100}%`, () =>
    withApp(async (app, dm) => {
      const player = await sentMap(app, dm)
      expect(await drawsPerSecond(dm)).toBe(0)
      const mist = await drawsPerSecond(player)
      expect(mist).toBeGreaterThan(0)
      expect(mist).toBeLessThanOrEqual(33)
      await dispatch(dm, { type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 350, y: 350 }, sizeFt: 10, damageType: 'fire' } })
      await markersFullSize([dm, player])
      // Its texture's shaders compile first, and until then each frame is drawn.
      await expect.poll(() => drawsPerSecond(dm), { timeout: 20_000 }).toBeLessThanOrEqual(33)
      expect(await drawsPerSecond(dm)).toBeGreaterThan(0)
    }, undefined, { maxFps: 0, scale }))

for (const scale of [1, 1.5, 1.75])
  test(`the Fog stays in its place on the Map while the DM pans, a little and far, at ${scale * 100}%`, () =>
    withApp(async (_app, dm) => {
      // No Inverse Area, as Fog past the Map edge has all of the Fog drawn again now and then.
      await importMap(dm)
      await revealedHall(dm)
      const at = await mapPoint(dm, 350, 270)
      /** The slanting edge of the Hall, which goes with the mouse; or as many pixels beside it. */
      const edge = (right = 0, down = 0) => canvasPicture(dm, dm, { x: Math.round((at.x - 40) * scale) + right, y: Math.round((at.y - 40) * scale) + down, width: 80 * scale, height: 80 * scale })
      const before = await edge()
      const onePixelOff = Math.min(differ(await edge(1), before), differ(await edge(0, 1), before))
      const width = await dm.evaluate(() => innerWidth)
      const panned = async (dx: number, dy: number) => {
        await pan(dm, dx, dy, 1)
        at.x += dx
        at.y += dy
        // Without a graphics card the line on it is smoothed a little otherwise, the more so with display scaling.
        if (at.x + 40 < width) expect(differ(await edge(), before), `pixels that changed, of ${onePixelOff} when it is one off, with the edge at ${Math.round(at.x)} of ${width}`).toBeLessThan(onePixelOff / 4)
      }
      await panned(-120, 60)
      await panned(-200, 60)
      // Off the window, and past what is drawn round it (256 px); then back in from its side.
      while (at.x < width + 300) await panned(400, -20)
      while (at.x > width - 400) await panned(-100, 0)
    }, undefined, { scale }))

/**
 * Six Goblins in Combat in a revealed Hall on the Map of `sentMap`, with the Grid on both screens, a hidden Crypt and an Effect
 * Marker clear of it all; Sent.
 */
async function fight(app: ElectronApplication, dm: Page) {
  await openNarrowCombatTracker(dm)
  const player = await sentMap(app, dm)
  const sent = await followSends(app, player)
  await dispatch(dm, { type: 'setCalibration', calibration: { pixelsPerSquare: 35, offsetX: 0, offsetY: 0 } })
  await revealedHall(dm, [{ x: 210, y: 140 }, { x: 560, y: 210 }, { x: 490, y: 525 }, { x: 175, y: 455 }])
  const crypt = await dispatch(dm, { type: 'addArea', name: 'Crypt', shapes: [{ kind: 'rectangle', from: { x: 595, y: 560 }, to: { x: 700, y: 700 } }] })
  const goblin = { id: 'goblin', name: 'Goblin', size: 'medium', ac: 15, hp: 8, speed: '30 ft.' } as const
  const tokens: string[] = []
  for (const [x, y] of [[262, 262], [367, 262], [472, 262], [262, 402], [367, 402], [437, 402]]) tokens.push(await dispatch(dm, { type: 'addToken', statBlock: goblin, at: { x, y } }))
  await dispatch(dm, { type: 'startCombat', tokenIds: tokens, initiatives: Object.fromEntries(tokens.map((id, i) => [id, 20 - i])) })
  await dispatch(dm, { type: 'addEffectMarker', marker: { kind: 'cube', origin: { x: 70, y: 630 }, sizeFt: 5 } })
  await markersFullSize([dm, player])
  await dispatch(dm, { type: 'setGridOverlay', screen: 'player', visible: true })
  await dispatch(dm, { type: 'fitTableViewRectToMap' })
  const send = async () => {
    await dispatch(dm, { type: 'send' })
    await sent()
  }
  await send()
  await mapFollowed(dm)
  return { player, tokens, crypt, send }
}

/**
 * Starts to drag the Effect Marker of `fight`. What it returns goes on with that, to and fro and clear of the rest, for as long
 * as something takes.
 */
async function dragMarker(dm: Page, player: Page) {
  const marker = () => player.evaluate(() => window.__playerModel!.effectMarkers[0].origin)
  const from = await marker()
  const [start, left] = [await mapPoint(dm, from.x, from.y), await mapPoint(dm, 75, 620)]
  const across = (await mapPoint(dm, 125, 620)).x - left.x
  await dm.mouse.move(start.x, start.y)
  await dm.mouse.down()
  let step = 0
  const during = async <T>(something: Promise<T>): Promise<T> => {
    let over = false
    const end = () => void (over = true)
    something.then(end, end)
    while (!over) await dm.mouse.move(left.x + across * ((++step * 0.14) % 1), left.y)
    return something
  }
  // Each frame: a look now and then can find it back where it was every time.
  await during(player.waitForFunction(({ x, y }) => {
    const { origin } = window.__playerModel!.effectMarkers[0]
    return origin.x !== x || origin.y !== y
  }, from))
  return during
}

for (const scale of [1, 1.5, 1.75])
  test(`while an Effect Marker is dragged nothing under it is drawn again on either screen, and it looks the same, at ${scale * 100}%`, () =>
    withApp(async (app, dm) => {
      const { player, tokens, crypt, send } = await fight(app, dm)
      /** The Tokens in the Hall, and on the DM View its edge and the Fog too: for players the mist drifts there. */
      const hall = async (page: Page) => {
        const [middle, side] = await onScreen(page, [{ x: 368, y: 332 }, { x: page === dm ? 588 : 458, y: 332 }])
        return pictureRound(page, dm, middle, side.x - middle.x, { partOnly: page !== dm })
      }
      const before = [await hall(dm), await hall(player)]
      let during = await dragMarker(dm, player)
      // It is drawn once more as the drag starts.
      await during(dm.waitForTimeout(500))
      const frames = [await during(framesDrawn(dm)), await during(framesDrawn(player))]
      const now = [await during(hall(dm)), await during(hall(player))]
      // An Area that fades open for players leaves the rest alone too: only the Send draws it.
      await dispatch(dm, { type: 'setRevealed', areaIds: [crypt], revealed: true })
      const fade = framesDrawn(player)
      await during(dispatch(dm, { type: 'send' }))
      const fading = await during(fade)
      const stop = async () => {
        await dm.keyboard.press('Escape')
        await dm.mouse.up()
      }
      await stop()

      // The same without the Tokens and the Grid.
      await dispatch(dm, { type: 'setRevealed', areaIds: [crypt], revealed: false })
      await dispatch(dm, { type: 'endCombat' })
      for (const tokenId of tokens) await dispatch(dm, { type: 'removeToken', tokenId })
      for (const screen of ['dm', 'player'] as const) await dispatch(dm, { type: 'setGridOverlay', screen, visible: false })
      await send()
      await mapFollowed(dm)
      during = await dragMarker(dm, player)
      await during(dm.waitForTimeout(500))
      const bare = [await during(framesDrawn(dm)), await during(framesDrawn(player))]
      await stop()

      for (const [i, screen] of ['DM View', 'Table View window'].entries()) {
        expect(frames[i].length, `${screen}: frames drawn`).toBeGreaterThan(0)
        // But for the few corners of a mask.
        const most = Math.max(...bare[i]) + 100
        expect(frames[i].filter((corners) => corners > most), `${screen}: frames that drew what is under the marker`).toEqual([])
      }
      expect(fading.length).toBeGreaterThan(0)
      // Without a graphics card a whole fade can take no more frames than this.
      expect(fading.filter((corners) => corners > Math.max(...fading) / 2).length, 'frames of a fade that drew what is under the marker').toBeLessThan(6)
      expect(differ(now[0], before[0]), 'DM View: pixels that changed').toBeLessThan(10)
      expect(differ(now[1], before[1], 4), 'Table View window: pixels that changed').toBe(0)
    }, undefined, { maxFps: 0, scale }))

test('a Reveal, the health of a Token, the Grid and the Backdrop show at once when they change during a drag of an Effect Marker, or right after', () =>
  withApp(async (app, dm) => {
    const { player, tokens, crypt } = await fight(app, dm)
    const round = async (page: Page, x: number, y: number, reach: number) => {
      const [middle, side] = await onScreen(page, [{ x, y }, { x: x + reach, y }])
      return pictureRound(page, dm, middle, side.x - middle.x, { partOnly: page !== dm })
    }
    /** How much of what is there has one colour, from 0 to 1: the Map's is bare of Fog and Grid. */
    const share = async (page: Page, x: number, y: number, colour = '#3c5a3c') => {
      const { clip, where } = await round(page, x, y, 10)
      return where((rgb) => is(rgb, colour, 3)).length / (clip.width * clip.height)
    }
    const goblin = (page: Page) => round(page, 367, 402, 15)
    const healthy = new Map([[dm, await goblin(dm)], [player, await goblin(player)]])
    // Past the Map edge an Inverse Area shows players the Backdrop, and nothing where its Shape goes: here left of the Map.
    const around = await player.evaluate(() => window.__playerModel!.areas.find((a) => a.inverse)!.id)
    let shapeId = ''
    const leaveOut = async (left: boolean) => {
      if (left) shapeId = await dispatch(dm, { type: 'addShape', areaId: around, shape: { kind: 'rectangle', from: { x: -210, y: 280 }, to: { x: 210, y: 420 } } })
      else await dispatch(dm, { type: 'removeShape', areaId: around, shapeId })
    }
    const changes: { name: string; to: (on: boolean) => Promise<unknown>; shows: (page: Page) => Promise<unknown>; live: Page[]; onSend: Page[] }[] = [
      { name: 'the Crypt is revealed', to: (revealed) => dispatch(dm, { type: 'setRevealed', areaIds: [crypt], revealed }), shows: async (page) => ({ 0: false, 1: true })[await share(page, 648, 683)] ?? 'in part', live: [dm], onSend: [player] },
      { name: 'a Goblin is wounded', to: (hurt) => dispatch(dm, { type: 'setHp', tokenId: tokens[4], hp: { current: hurt ? 1 : 8 } }), shows: async (page) => differ(await goblin(page), healthy.get(page)!) > 20, live: [dm, player], onSend: [] },
      { name: 'the DM View is without its Grid', to: (off) => dispatch(dm, { type: 'setGridOverlay', screen: 'dm', visible: !off }), shows: async (page) => (await share(page, 350, 332)) === 1, live: [dm], onSend: [] },
      { name: 'the Table View is without its Grid', to: (off) => dispatch(dm, { type: 'setGridOverlay', screen: 'player', visible: !off }), shows: async (page) => (await share(page, 350, 332)) === 1, live: [], onSend: [player] },
      { name: 'the Inverse Area leaves out a part past the Map edge', to: leaveOut, shows: async (page) => (await share(page, -100, 350, '#000000')) === 1, live: [], onSend: [player] },
    ]
    for (const { name, to, shows, live, onSend } of changes) {
      const change = async (on: boolean) => {
        const see = async (pages: Page[]) => {
          for (const page of pages) await expect.poll(() => shows(page), { message: `${name}: ${on}, on the ${page === dm ? 'DM View' : 'Table View window'}`, timeout: 20_000 }).toBe(on)
        }
        await to(on)
        await see(live)
        if (!onSend.length) return
        await dispatch(dm, { type: 'send' })
        await see(onSend)
      }
      const during = await dragMarker(dm, player)
      await during(dm.waitForTimeout(300))
      await during(change(true))
      // And back, right after the drag.
      await dm.mouse.up()
      await change(false)
    }
  }))

for (const scale of [1, 1.5, 1.75])
  test(`a Table View window that a rounding makes a little off the shape of the Table Display draws no letterbox, at ${scale * 100}%`, () =>
    withApp(async (app, dm) => {
      const player = await sentMap(app, dm)
      const win = await browserWindowShowing(app, 'player.html')
      /** The corners of a frame, with only the mist drifting, in a window of about this size on a Table Display of `shape`. */
      const corners = async (width: number, height: number, shape: (window: { width: number; height: number }) => { widthPx: number; heightPx: number }) => {
        await win.evaluate((w, size) => w!.setContentSize(size[0], size[1]), [width, height])
        const size = () => player.evaluate(() => ({ width: innerWidth, height: innerHeight }))
        // With display scaling it can come out a few pixels larger.
        await expect.poll(async () => { const now = await size(); return Math.max(Math.abs(now.width - width), Math.abs(now.height - height)) }).toBeLessThan(4)
        await dm.evaluate((resolution) => window.dndSplitter.setResolutionOverride(resolution), shape(await size()))
        return (await framesDrawn(player)).at(-1)!
      }
      const letterboxed = await corners(900, 700, () => ({ widthPx: 1920, heightPx: 1080 }))
      // As many pixels as the window has, but for up to one more across and one less down: never quite its shape.
      const rounded = (window: { width: number; height: number }) => ({ widthPx: Math.floor(window.width * scale) + 1, heightPx: Math.floor(window.height * scale) })
      for (const [width, height] of [[800, 450], [914, 514], [1097, 617]]) expect(await corners(width, height, rounded), `${width}x${height}`).toBeLessThan(letterboxed)
    }, undefined, { maxFps: 0, scale }))

test('the Map stays on the graphics card however long only an Effect Marker over it moves', () =>
  withApp(async (app, dm) => {
    const player = await sentMap(app, dm)
    await dispatch(dm, { type: 'addEffectMarker', marker: { kind: 'cube', origin: { x: 70, y: 630 }, sizeFt: 5 } })
    await markersFullSize([dm, player])
    /** The pictures sent to the graphics card from now on, on both windows. */
    const uploads = await Promise.all([dm, player].map((page) => page.evaluateHandle(() => {
      const uploads: string[] = []
      const proto = WebGL2RenderingContext.prototype
      for (const name of ['texImage2D', 'texSubImage2D'] as const) {
        const upload = proto[name] as (...args: unknown[]) => void
        Object.assign(proto, { [name](this: unknown, ...args: unknown[]) {
          const picture = args.at(-1)
          if (picture instanceof ImageBitmap) uploads.push(`${picture.width}x${picture.height}`)
          upload.apply(this, args)
        } })
      }
      return uploads
    })))
    // Ten minutes later.
    await textureClock([dm, player], 600_000)
    const during = await dragMarker(dm, player)
    await during(dm.waitForTimeout(500))
    await dm.mouse.up()
    // Both draw the Map again.
    await pan(dm, 60, 40)
    await dispatch(dm, { type: 'fitTableViewRectToMap' })
    await dispatch(dm, { type: 'setGridOverlay', screen: 'player', visible: true })
    const arrived = await followSends(app, player)
    await dispatch(dm, { type: 'send' })
    await arrived()
    await Promise.all([dm, player].map((page) => page.evaluate(() => window.__mapDrawn!())))
    expect(await Promise.all(uploads.map((u) => u.jsonValue()))).toEqual([[], []])
  }, undefined, { maxFps: 0 }))

/** Whether a point lies in a polygon, or at most `slack` outside it. */
function inOutline({ x, y }: Point, outline: Point[], slack: number): boolean {
  let inside = false
  for (const [i, a] of outline.entries()) {
    const b = outline[(i + 1) % outline.length]
    if (a.y > y !== b.y > y && x < a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y)) inside = !inside
    const along = Math.min(1, Math.max(0, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / ((b.x - a.x) ** 2 + (b.y - a.y) ** 2)))
    if (Math.hypot(x - a.x - along * (b.x - a.x), y - a.y - along * (b.y - a.y)) <= slack) return true
  }
  return inside
}

/**
 * Reveals a Hall over most of the Map, up to its edge; returns its corners. With this Fog Edge only what is drawn at the pixels
 * of a window keeps hidden Map hidden.
 */
async function largeHall(dm: Page): Promise<Point[]> {
  const corners = [{ x: 20, y: 30 }, { x: 700, y: 130 }, { x: 650, y: 650 }, { x: 350, y: 680 }]
  await revealedHall(dm, corners)
  await dispatch(dm, { type: 'setFogEdge', changes: { softness: 0 } })
  return corners
}

/**
 * Gives a window two new sizes, small and then larger by more than what the DM View draws past its edges. At each `check` gets
 * its first picture and the one it settles on.
 */
async function atNewSizes(app: ElectronApplication, dm: Page, page: Page, check: (size: string, first: Picture, settled: Picture) => Promise<void> | void) {
  const win = await browserWindowShowing(app, page === dm ? 'dm.html' : 'player.html')
  for (const size of [[560, 460], [1300, 700]]) {
    await mapFollowed(dm)
    const first = await firstPictureAt(page, dm, () => win.evaluate((w, [width, height]) => w!.setSize(width, height), size))
    await mapFollowed(dm)
    await check(size.join('x'), first, await canvasPicture(page, dm))
  }
}

test('the Turn Order Strip is in its place in the first picture of the Table View window at a new size', () =>
  withApp(async (app, dm) => {
    const { player } = await fight(app, dm)
    const strip = player.getByRole('list', { name: 'Turn Order Strip' })
    const box = () => strip.evaluate((strip) => JSON.stringify(strip.getBoundingClientRect()))
    const before = await box()
    const first = await strip.evaluateHandle((strip) => {
      const width = innerWidth
      const first: { box?: string } = {}
      // It is told just before the frame is painted.
      new ResizeObserver(() => void (innerWidth !== width && (first.box ??= JSON.stringify(strip.getBoundingClientRect())))).observe(document.documentElement)
      return first
    })
    await (await browserWindowShowing(app, 'player.html')).evaluate((w) => w!.setSize(620, 460))
    await expect.poll(() => first.evaluate((f) => f.box)).toBeDefined()
    await player.evaluate(() => window.__mapDrawn!())
    expect(await box()).not.toBe(before)
    expect(await first.evaluate((f) => f.box)).toBe(await box())
  }))

for (const scale of [1, 1.75]) {
  test(`the first picture of the Table View window at a new size is right, and shows no hidden Map, at ${scale * 100}%`, () =>
    withApp(async (app, dm) => {
      const player = await sentMap(app, dm)
      const sent = await followSends(app, player)
      const hall = await largeHall(dm)
      await dispatch(dm, { type: 'fitTableViewRectToMap' })
      await dispatch(dm, { type: 'send' })
      await sent()
      await mistClock(player, 5)
      await atNewSizes(app, dm, player, async (size, first, settled) => {
        expect(differ(first, settled, 4), `${size}: pixels that change after the first picture`).toBe(0)
        // The mist is never as light as the Map.
        const map = first.where((rgb) => rgb[1] > 75)
        expect(map.length).toBeGreaterThan(20_000)
        const outline = (await onScreen(player, hall)).map((p) => ({ x: p.x * scale, y: p.y * scale }))
        expect(map.filter((p) => !inOutline({ x: p.x + 0.5, y: p.y + 0.5 }, outline, 1.5)).length, `${size}: pixels of hidden Map`).toBe(0)
      })
    }, undefined, { scale }))

  test(`the first picture of the DM View at a new size is right, with the Map fitted and with it panned, at ${scale * 100}%`, () =>
    withApp(async (app, dm) => {
      await importMap(dm)
      await largeHall(dm)
      // Its Marker Texture is drawn all the time, also while the clock it follows is stopped.
      await dispatch(dm, { type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 450, y: 300 }, sizeFt: 10, damageType: 'fire' } })
      await markersFullSize([dm])
      await textureClock([dm], 1000)
      const marker = await mapPoint(dm, 450, 300)
      // Without a graphics card its shaders can take over 10 s to compile.
      await expect.poll(async () => (await pictureRound(dm, dm, marker, 200)).where(([r, g, b]) => r > 200 && g > 90 && b < 90).length, { timeout: 30_000 }).toBeGreaterThan(50)
      const win = await browserWindowShowing(app, 'dm.html')
      const wide = await win.evaluate((w) => (w!.unmaximize(), w!.getContentSize()[0]))
      await expect.poll(async () => Math.abs((await dm.evaluate(() => innerWidth)) - wide)).toBeLessThan(4)
      for (const map of ['fitted', 'panned']) {
        if (map === 'panned') await pan(dm, 40, 30)
        await atNewSizes(app, dm, dm, (size, first, settled) => expect(differ(first, settled), `${map}, ${size}: pixels that change after the first picture`).toBe(0))
      }
    }, undefined, { scale }))
}

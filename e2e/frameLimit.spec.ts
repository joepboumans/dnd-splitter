import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { barePoint, followSends, mapFollowed, mapPoint, showTableViewWindow, windowFor, withApp } from './electronApp'
import { markersFullSize } from './clocks'
import { dispatch, pictureRound, type Picture } from './pixels'
import { solidPng } from './pngFixture'

/** How many times a second `page` draws its canvas, over one second. */
const drawsPerSecond = (page: Page) =>
  page.evaluate(async () => {
    const proto = WebGL2RenderingContext.prototype
    const clear = proto.clear
    const frames = new Set<number>()
    // Every draw of the canvas clears it first; all clears of one frame share the timeline's time.
    proto.clear = function (mask) {
      frames.add(document.timeline.currentTime as number)
      return clear.call(this, mask)
    }
    await new Promise((done) => setTimeout(done, 1000))
    proto.clear = clear
    return frames.size
  })

/** Whether two pictures are the same, but for a shade of rounding. */
const same = (a: Picture, b: Picture) => a.where((rgb, x, y) => b.at(x - a.clip.x + b.clip.x, y - a.clip.y + b.clip.y).some((v, i) => Math.abs(v - rgb[i]) > 1)).length === 0

/** Opens a plain Map with an Inverse Area on it, Sent to a Table View window, which is returned. */
async function sentMap(app: ElectronApplication, dm: Page): Promise<Page> {
  await dm.evaluate(async (bytes) => {
    await window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Frames' })
  }, [...solidPng(700, 700, [60, 90, 60])])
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
    const at = await barePoint(dm)
    const panned = drawsPerSecond(dm)
    await dm.mouse.move(at.x, at.y)
    await dm.mouse.down({ button: 'right' })
    await dm.mouse.move(at.x + 60, at.y + 40, { steps: 60 })
    await dm.mouse.up({ button: 'right' })
    expect(await panned).toBeGreaterThan(0)
    expect(await panned).toBeLessThanOrEqual(12)
  }, undefined, { maxFps: 10 }))

test('a Map at rest is not drawn again on the DM View, and the mist or a Marker Texture alone 30 times a second', () =>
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
  }, undefined, { maxFps: 0 }))

test('F7 shows and hides the frame rate of the last 30 seconds', () =>
  withApp(async (app, dm) => {
    await sentMap(app, dm)
    await dm.keyboard.press('F7')
    const graph = dm.getByRole('region', { name: 'Frame rate' })
    await expect(graph).toBeVisible()
    const at = await barePoint(dm)
    await dm.mouse.move(at.x, at.y)
    await dm.mouse.down({ button: 'right' })
    await dm.mouse.move(at.x + 60, at.y + 40, { steps: 60 })
    await dm.mouse.up({ button: 'right' })
    for (const name of ['p50', 'p95', 'p99', 'slowest']) await expect(graph).toContainText(new RegExp(`${name}\\d+ fps\\d+\\.\\d ms`))
    await expect(graph.locator('.bars')).toHaveAttribute('d', /V/)
    await dm.keyboard.press('F7')
    await expect(graph).toBeHidden()
  }, undefined, { maxFps: 0 }))

test('the Fog stays in its place on the Map while the DM pans, a little and far', () =>
  withApp(async (app, dm) => {
    await sentMap(app, dm)
    const hall = await dispatch(dm, { type: 'addArea', name: 'Hall', shapes: [{ kind: 'polygon', points: [{ x: 250, y: 250 }, { x: 450, y: 290 }, { x: 380, y: 450 }] }] })
    await dispatch(dm, { type: 'setRevealed', areaIds: [hall], revealed: true })
    /** The slanting edge of the Hall, wherever it is now. */
    const edge = async () => {
      const { x, y } = await mapPoint(dm, 350, 270)
      return pictureRound(dm, dm, { x: Math.round(x), y: Math.round(y) }, 40)
    }
    const before = await edge()
    const at = await barePoint(dm)
    // Past what is drawn round the window (256 px) at the second step.
    for (const [dx, dy] of [[-120, 60], [-200, 60], [320, -120]]) {
      await dm.mouse.move(at.x, at.y)
      await dm.mouse.down({ button: 'right' })
      await dm.mouse.move(at.x + dx, at.y + dy, { steps: 5 })
      await dm.mouse.up({ button: 'right' })
      expect(same(await edge(), before), `after a pan of ${dx}, ${dy}`).toBe(true)
    }
  }))

test('while an Effect Marker is dragged, all under it is one picture, the same as before, until something in it changes', () =>
  withApp(async (app, dm) => {
    await sentMap(app, dm)
    const hall = await dispatch(dm, { type: 'addArea', name: 'Hall', shapes: [{ kind: 'polygon', points: [{ x: 250, y: 250 }, { x: 450, y: 290 }, { x: 380, y: 450 }] }] })
    await dispatch(dm, { type: 'setRevealed', areaIds: [hall], revealed: true })
    await dispatch(dm, { type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 100, y: 600 }, sizeFt: 5, damageType: 'fire' } })
    await markersFullSize([dm])
    const { x, y } = await mapPoint(dm, 350, 270)
    /** The Hall's slanting edge, far from the marker. */
    const edge = () => pictureRound(dm, dm, { x: Math.round(x), y: Math.round(y) }, 40)
    const onePicture = () => dm.evaluate(() => !window.__tokenLayer!.view.parent!.renderable)
    const revealed = await edge()
    const at = await mapPoint(dm, 100, 600)
    await dm.mouse.move(at.x, at.y)
    await dm.mouse.down()
    let step = 0
    const drag = async () => {
      for (let i = 0; i < 10; i++) await dm.mouse.move(at.x + 20 + (++step % 10), at.y - 20)
      return onePicture()
    }
    await expect.poll(drag).toBe(true)
    expect(same(await edge(), revealed)).toBe(true)
    await dispatch(dm, { type: 'setRevealed', areaIds: [hall], revealed: false })
    await expect.poll(drag).toBe(true)
    expect(same(await edge(), revealed)).toBe(false)
    await dispatch(dm, { type: 'setRevealed', areaIds: [hall], revealed: true })
    await expect.poll(drag).toBe(true)
    expect(same(await edge(), revealed)).toBe(true)
    await dm.mouse.up()
  }, undefined, { maxFps: 0 }))

test('while an Effect Marker is dragged, the Map and Tokens under it stay one picture on the Table View window', () =>
  withApp(async (app, dm) => {
    const player = await sentMap(app, dm)
    await dispatch(dm, { type: 'setGridOverlay', screen: 'player', visible: true })
    await dispatch(dm, { type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 100, y: 600 }, sizeFt: 5, damageType: 'fire' } })
    await markersFullSize([dm, player])
    const at = await mapPoint(dm, 100, 600)
    await dm.mouse.move(at.x, at.y)
    await dm.mouse.down()
    let step = 0
    const drag = async (steps: number) => {
      for (let i = 0; i < steps; i++) await dm.mouse.move(at.x + 20 + ((++step * 5) % 200), at.y - 20)
    }
    await expect.poll(async () => (await drag(10), await player.evaluate(() => !window.__tokenLayer!.view.parent!.renderable))).toBe(true)
    /** How many of the frames in one second drew what is under the marker again, and where the marker was in them. */
    const seen = player.evaluate(async () => {
      const under = window.__tokenLayer!.view.parent!
      const places = new Set<string>()
      let again = 0
      for (const end = performance.now() + 1000; performance.now() < end; ) {
        await window.__mapDrawn!()
        if (under.renderable) again++
        places.add(JSON.stringify(window.__playerModel!.effectMarkers.map((m) => m.origin)))
      }
      return { again, places: places.size }
    })
    let done = false
    void seen.finally(() => (done = true))
    while (!done) await drag(5)
    const { again, places } = await seen
    await dm.mouse.up()
    expect(places, 'the marker moved on the Table View window').toBeGreaterThan(3)
    expect(again).toBe(0)
  }, undefined, { maxFps: 0 }))

// What is written on Tokens is as sharp as the text of the page, and their pictures show nothing that is not in them (#502).
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { markRings } from '../src/renderer/src/render/concentrationRing'
import { markersFullSize } from './clocks'
import { followSends, mapFollowed, openNarrowCombatTracker, panClear, showTableViewWindow, windowFor, withApp } from './electronApp'
import { canvasPicture, combatantsOf, dispatch, is, onScreen, pagePicture, type Picture } from './pixels'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

/** The radius of the Medium Tokens on the Map, in Map pixels. */
const R = 35
const CONCENTRATING = { x: 175, y: 245 }
const HEXED = { x: 455, y: 245 }
const PICTURED = { x: 315, y: 455 }

/**
 * Three Goblins in Combat on a Sent 700 x 700 Map: G1 Concentrating, G2 with a Custom Condition of two letters for 7 more
 * rounds, and G3 Charmed. G3's Token Image and the icon of Charmed are full of fine circles.
 */
async function fight(app: ElectronApplication, dm: Page) {
  await openNarrowCombatTracker(dm)
  await dm.evaluate(async (bytes) => void (await window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })), [...solidPng(700, 700, [60, 90, 60])])
  await dispatch(dm, { type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
  const area = await dispatch(dm, { type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
  await dispatch(dm, { type: 'setRevealed', areaIds: [area], revealed: true })
  const goblin = { id: 'goblin', name: 'Goblin', size: 'medium', ac: 15, hp: 8, speed: '30 ft.' } as const
  const tokens = [await dispatch(dm, { type: 'addToken', statBlock: goblin, at: CONCENTRATING }), await dispatch(dm, { type: 'addToken', statBlock: goblin, at: HEXED })]
  tokens.push(await dm.evaluate(async ({ statBlock, at }) => {
    const circles = async (size: number) => {
      const canvas = new OffscreenCanvas(size, size)
      const context = Object.assign(canvas.getContext('2d')!, { fillStyle: '#7a3a1c', strokeStyle: '#faf0dc', lineWidth: size / 170 })
      context.fillRect(0, 0, size, size)
      for (let r = size / 60; r < size; r += size / 85) {
        context.beginPath()
        context.arc(size / 2, size / 2, r, 0, 2 * Math.PI)
        context.stroke()
      }
      return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/webp', quality: 0.95 })).arrayBuffer())
    }
    await window.dndSplitter.library({ type: 'setConditionIcon', target: { kind: '5e', condition: 'charmed' }, webp: await circles(128) })
    const r = await window.dndSplitter.dispatch({ type: 'addToken', statBlock, at, tokenImage: await circles(512) })
    if (!r.ok) throw new Error(r.error)
    return r.result.createdId!
  }, { statBlock: goblin, at: PICTURED }))
  await dispatch(dm, { type: 'startCombat', tokenIds: tokens, initiatives: { [tokens[0]]: 20, [tokens[1]]: 10, [tokens[2]]: 5 } })
  const combatants = await combatantsOf(dm, tokens)
  await dispatch(dm, { type: 'setConcentration', combatantId: combatants[0] })
  await dispatch(dm, { type: 'addCondition', combatantId: combatants[1], custom: { name: 'Hexed' }, ends: { combatantId: combatants[1], at: 'end', rounds: 7 } })
  await dispatch(dm, { type: 'addCondition', combatantId: combatants[2], condition: 'charmed' })
  await showTableViewWindow(dm)
  const player = await windowFor(app, 'player.html')
  const sent = await followSends(app, player)
  const send = async () => {
    await dispatch(dm, { type: 'send' })
    await sent()
  }
  await dispatch(dm, { type: 'fitTableViewRectToMap' })
  await send()
  await mapFollowed(dm)
  return { player, tokens, combatants, send }
}

/** How many pixels of the screen a Map pixel is across. */
const zoomOf = (page: Page) => page.evaluate(() => {
  const { a, b } = window.__tokenLayer!.view.worldTransform
  return Math.hypot(a, b) * devicePixelRatio
})

/** Zooms the DM View with the wheel until a Map pixel is `zoom` page pixels across, with a Map point clear of the panels. */
async function zoomTo(dm: Page, zoom: number, on: { x: number; y: number }) {
  await panClear(dm, on.x, on.y)
  const [at] = await onScreen(dm, [on])
  await dm.mouse.move(at.x, at.y)
  const now = await dm.evaluate(() => window.__tokenLayer!.view.worldTransform.a)
  await dm.mouse.wheel(0, -Math.log(zoom / now) / 0.0015)
  await expect.poll(() => dm.evaluate(() => window.__tokenLayer!.view.worldTransform.a)).toBeCloseTo(zoom, 1)
  await mapFollowed(dm)
}

/** A round part of a picture. */
interface Round { x: number; y: number; from?: number; to: number }

/**
 * How sharp the edges in part of a picture are: how much they change over two pixels, as a share of the range of all its
 * shades. A quarter of the pixels on an edge change more. As sharp as pixels can show it is about 0.5; an edge drawn over six
 * pixels has 0.17.
 */
function sharpness({ clip, at }: Picture, { x, y, from = 0, to }: Round): number {
  const steps: number[] = []
  let [low, high] = [255, 0]
  for (let py = Math.max(clip.y + 1, Math.ceil(y - to)); py < Math.min(clip.y + clip.height - 1, y + to); py++)
    for (let px = Math.max(clip.x + 1, Math.ceil(x - to)); px < Math.min(clip.x + clip.width - 1, x + to); px++) {
      const off = Math.hypot(px + 0.5 - x, py + 0.5 - y)
      if (off < from || off > to) continue
      const [here, left, right, up, down] = [at(px, py), at(px - 1, py), at(px + 1, py), at(px, py - 1), at(px, py + 1)].map((rgb) => rgb[1])
      low = Math.min(low, here)
      high = Math.max(high, here)
      steps.push(Math.hypot(right - left, down - up) / 2)
    }
  const edges = steps.filter((step) => step > (high - low) * 0.05).sort((a, b) => b - a)
  return edges[Math.floor(edges.length / 4)] / (high - low)
}

/** The same of `text` as the page itself writes it, `size` pixels of the screen tall. */
async function pageSharpness(dm: Page, text: string, size: number, font: string, ink: string, ground: string) {
  const picture = await pagePicture(dm, dm, { text, style: `font: 700 ${size / (await dm.evaluate(() => devicePixelRatio))}px ${font}; color: ${ink}; background: ${ground}` })
  const { x, y, width, height } = picture.clip
  return sharpness(picture, { x: x + width / 2, y: y + height / 2, to: Math.max(width, height) })
}

/** The middle and the size of the Condition Icon on a Token, in pixels of the screen. */
const iconOn = (page: Page, token: number) => page.evaluate((token) => {
  const layer = window.__tokenLayer!
  const { left, top } = document.querySelector('canvas')!.getBoundingClientRect()
  const { x, y } = layer.view.children[token].getChildByLabel('conditionIcons', true)!.children[0].toGlobal({ x: 0, y: 0 })
  return { x: (left + x) * devicePixelRatio, y: (top + y) * devicePixelRatio, d: layer.inspect().iconDiameters[token]! * Math.hypot(layer.view.worldTransform.a, layer.view.worldTransform.b) * devicePixelRatio }
}, token)

/** What is written on the Tokens, each with how sharp it is and how sharp the page writes the same. */
async function written(page: Page, dm: Page) {
  const scale = await page.evaluate(() => devicePixelRatio)
  const zoom = await zoomOf(page)
  const picture = await canvasPicture(page, dm)
  const inside = ({ x, y }: Round) => x > picture.clip.x && y > picture.clip.y && x < picture.clip.x + picture.clip.width && y < picture.clip.y + picture.clip.height
  const [ring, hexed] = (await onScreen(page, [CONCENTRATING, HEXED])).map(({ x, y }) => ({ x: x * scale, y: y * scale }))
  const icon = await iconOn(page, 1)
  const { at, width } = markRings(R, { hpRing: page === dm, concentrating: true }).concentration!
  const all: [string, Round, Parameters<typeof pageSharpness> extends [Page, ...infer Rest] ? Rest : never][] = [
    ['the Token Label', { ...hexed, to: 0.62 * R * zoom }, ['G2', 0.8 * R * zoom, "'Space Grotesk'", '#fff', '#000']],
    ['the Concentration ring', { ...ring, from: (at - 0.42 * width) * zoom, to: (at + 0.42 * width) * zoom }, ['CONCENTRATION', 0.72 * width * zoom, "'Space Grotesk'", '#fff', '#24489a']],
    ['the letters of a Condition Icon', { x: icon.x - 0.12 * icon.d, y: icon.y - 0.1 * icon.d, to: 0.2 * icon.d }, ['He', 0.46 * icon.d, "'Space Grotesk'", '#fff', '#574a78']],
    ['the turns left', { x: icon.x + 0.36 * icon.d, y: icon.y + 0.36 * icon.d, to: 0.22 * icon.d }, ['7', 0.39 * icon.d, "'Space Mono'", '#15171b', '#f4f1ea']],
  ]
  const seen: { what: string; is: number; page: number }[] = []
  for (const [what, round, text] of all) if (inside(round)) seen.push({ what, is: sharpness(picture, round), page: await pageSharpness(dm, ...text) })
  return seen
}

for (const scale of [1, 1.5])
  test(`what is written on Tokens is as sharp as the page's own text at every zoom, on both screens, at ${scale * 100}%`, { tag: '@local' }, () =>
    withApp(async (app, dm) => {
      const { player } = await fight(app, dm)
      const check = async (page: Page, where: string) => {
        await page.waitForTimeout(400)
        if (shots) await page.screenshot({ path: `${shots}/sharp-${scale}-${where.replaceAll(' ', '-')}.png` })
        const seen = await written(page, dm)
        expect(seen.length).toBeGreaterThan(0)
        for (const { what, is, page: wanted } of seen) expect.soft(is, `${what}, ${where}`).toBeGreaterThan(wanted * 0.75)
      }
      await check(player, 'on the table')
      await check(dm, 'on the DM View')
      for (const zoom of [0.6, 2.6, 8])
        for (const [name, on] of [['ring', CONCENTRATING], ['icon', { x: HEXED.x, y: HEXED.y - 20 }]] as const) {
          await zoomTo(dm, zoom, on)
          await check(dm, `on the DM View at ${zoom} on the ${name}`)
        }
    }, undefined, { scale }))

/** A round part of a picture and how many of its pixels are one long, in any unit. */
interface Seen { picture: Picture; x: number; y: number; one: number }

/**
 * The colours of part of a Token drawn small, between `from` and `to` from its middle, each with the colour there when it is
 * drawn large and then made as small: the mean of what the pixel covers.
 */
function besideLarge(large: Seen, small: Seen, { from = 0, to }: { from?: number; to: number }): [number[], number[]][] {
  const ratio = large.one / small.one
  const samples = Math.ceil(ratio)
  const pixels: [number[], number[]][] = []
  for (let py = Math.floor(small.y - to * small.one); py < small.y + to * small.one; py++)
    for (let px = Math.floor(small.x - to * small.one); px < small.x + to * small.one; px++) {
      const far = Math.hypot(px + 0.5 - small.x, py + 0.5 - small.y) / small.one
      if (far < from || far > to) continue
      const sum = [0, 0, 0]
      for (let i = 0; i < samples; i++)
        for (let j = 0; j < samples; j++) {
          const rgb = large.picture.at(large.x + (px + (i + 0.5) / samples - small.x) * ratio, large.y + (py + (j + 0.5) / samples - small.y) * ratio)
          rgb.forEach((v, c) => (sum[c] += v))
        }
      pixels.push([small.picture.at(px, py), sum.map((v) => v / samples ** 2)])
    }
  return pixels
}

/** How far apart two colours are, from 0 to 1. */
const apart = (a: number[], b: number[]) => a.reduce((sum, v, c) => sum + Math.abs(v - b[c]), 0) / 3 / 255
const total = (all: number[]) => all.reduce((sum, v) => sum + v, 0)

/** How far a picture drawn small is off the large one made small, from 0 to 1. */
function offBy(pixels: [number[], number[]][]): number {
  return total(pixels.map(([small, large]) => apart(small, large))) / pixels.length
}

/** The part of the ink of letters on `ground` that is not where the large ones have it. Their shape only: a browser writes small letters a little heavier. */
function inkOff(pixels: [number[], number[]][], ground: number[]): number {
  const [small, large] = [0, 1].map((i) => pixels.map((pixel) => apart(pixel[i], ground)))
  const [inkSmall, inkLarge] = [total(small), total(large)]
  return total(small.map((ink, i) => Math.abs(ink / inkSmall - large[i] / inkLarge))) / 2
}

for (const scale of [1, 1.5])
  test(`drawn small, the letters of a Concentration ring and detailed images look like their large pictures, on both screens, at ${scale * 100}%`, { tag: '@local' }, () =>
    withApp(async (app, dm) => {
      const { player } = await fight(app, dm)
      // The ring stands still, at an angle where no letter is straight.
      for (const page of [dm, player]) await page.evaluate(() => Object.defineProperty(window.__tokenLayer!, 'elapsed', { get: () => 1700, set: () => {} }))
      const token = async (page: Page, at: { x: number; y: number }): Promise<Seen> => {
        await page.waitForTimeout(400)
        const [{ x, y }] = await onScreen(page, [at])
        return { picture: await canvasPicture(page, dm), x: x * scale, y: y * scale, one: await zoomOf(page) }
      }
      const icon = async (page: Page): Promise<Seen> => {
        await page.waitForTimeout(400)
        const { x, y, d } = await iconOn(page, 2)
        return { picture: await canvasPicture(page, dm), x, y, one: d }
      }
      const { at, width } = markRings(R, { hpRing: true, concentrating: true }).concentration!
      const band = { from: at - 0.45 * width, to: at + 0.45 * width }
      const BLUE = [36, 72, 154]
      // Inside the band of the Token.
      const image = { to: R * 0.8 }
      const picture = { to: 0.38 }

      const fitted = { image: await token(dm, PICTURED), icon: await icon(dm) }
      const table = { image: await token(player, PICTURED), icon: await icon(player) }
      // As large as on many a table.
      await zoomTo(dm, 1, CONCENTRATING)
      const ringAt1 = await token(dm, CONCENTRATING)
      await zoomTo(dm, 0.6, PICTURED)
      const small = { ring: await token(dm, CONCENTRATING), image: await token(dm, PICTURED), icon: await icon(dm) }
      await zoomTo(dm, 4, CONCENTRATING)
      const ring = await token(dm, CONCENTRATING)
      await zoomTo(dm, 8, { x: PICTURED.x, y: PICTURED.y - 20 })
      const large = { image: await token(dm, PICTURED), icon: await icon(dm) }
      for (const [where, seen] of Object.entries({ fitted, small, table })) {
        expect.soft(offBy(besideLarge(large.image, seen.image, image)), `the Token Image, ${where}`).toBeLessThan(0.1)
        expect.soft(offBy(besideLarge(large.icon, seen.icon, picture)), `the uploaded Condition Icon, ${where}`).toBeLessThan(0.03)
      }
      expect.soft(inkOff(besideLarge(ring, ringAt1, band), BLUE), 'the letters of the ring').toBeLessThan(0.15)
      expect.soft(inkOff(besideLarge(ring, small.ring, band), BLUE), 'the letters of the ring, small').toBeLessThan(0.15)
    }, undefined, { scale }))

for (const scale of [1, 1.5])
  test(`Wounds on a Token drawn large are sharp and stay inside its band, at ${scale * 100}%`, { tag: '@local' }, () =>
    withApp(async (app, dm) => {
      const { tokens } = await fight(app, dm)
      await dispatch(dm, { type: 'setHp', tokenId: tokens[1], hp: { current: 3 } })
      await dispatch(dm, { type: 'setGridOverlay', screen: 'dm', visible: false })
      await zoomTo(dm, 6, HEXED)
      await dm.waitForTimeout(1000)
      if (shots) await dm.screenshot({ path: `${shots}/wounds-${scale}.png` })
      const zoom = await zoomOf(dm)
      const [{ x, y }] = (await onScreen(dm, [HEXED])).map((p) => ({ x: p.x * scale, y: p.y * scale }))
      const picture = await canvasPicture(dm, dm)
      // Between the Token and its HP ring there is only the Map, clear of the Condition Icon at the top.
      const past = picture.where((rgb, px, py) => {
        const off = Math.hypot(px + 0.5 - x, py + 0.5 - y)
        return py > y && off > R * zoom + 1.5 && off < (R + 1.5) * zoom && !is(rgb, '#3c5a3c', 3)
      })
      expect.soft(past.length, 'pixels of Wounds past the band').toBe(0)
      // Between the Token Label and the band.
      const wounds = sharpness(picture, { x, y, from: 0.68 * R * zoom, to: 0.8 * R * zoom })
      expect(wounds).toBeGreaterThan(0.25)
    }, undefined, { scale }))

test('while an Effect Marker is dragged without a stop, what players see of the Tokens gets sharp after a Table Zoom', { tag: '@local' }, () =>
  withApp(async (app, dm) => {
    const { player, send } = await fight(app, dm)
    const markerId = await dispatch(dm, { type: 'addEffectMarker', marker: { kind: 'cube', origin: { x: 595, y: 595 }, sizeFt: 5 } })
    await markersFullSize([dm, player])
    await dm.evaluate((markerId) => {
      const drag = { stop: false }
      const run = async () => {
        for (let n = 0; !drag.stop; n++) {
          await window.dndSplitter.dispatch({ type: 'showInProgressEffectMarker', inProgress: { markerId, changes: { origin: { x: 595 + 50 * Math.sin(n / 10), y: 595 } } } })
          await new Promise((next) => setTimeout(next, 8))
        }
      }
      Object.assign(window, { drag, dragging: run() })
    }, markerId)
    const before = await zoomOf(player)
    await dispatch(dm, { type: 'zoomTableViewRect', zoom: 3 })
    await send()
    expect(await zoomOf(player)).toBeGreaterThan(before * 1.5)
    await player.waitForTimeout(500)
    const seen = await written(player, dm)
    await dm.evaluate(async () => {
      const { drag, dragging } = window as unknown as { drag: { stop: boolean }; dragging: Promise<void> }
      drag.stop = true
      await dragging
    })
    expect(seen.length).toBeGreaterThan(0)
    for (const { what, is, page } of seen) expect.soft(is, what).toBeGreaterThan(page * 0.75)
  }))

/** Counts what a window draws from now on: texts on a canvas, by their letters, and the textures there are on the graphics card. */
const countDrawing = (page: Page) =>
  page.evaluateHandle(() => {
    const counted = { texts: [] as string[], textures: 0 }
    const { fillText } = OffscreenCanvasRenderingContext2D.prototype
    OffscreenCanvasRenderingContext2D.prototype.fillText = function (text, ...at) {
      counted.texts.push(text)
      fillText.call(this, text, ...at)
    }
    const { createTexture, deleteTexture } = WebGL2RenderingContext.prototype
    WebGL2RenderingContext.prototype.createTexture = function () {
      counted.textures++
      return createTexture.call(this)
    }
    WebGL2RenderingContext.prototype.deleteTexture = function (texture) {
      counted.textures--
      deleteTexture.call(this, texture)
    }
    return counted
  })

test('dragged over just after a zoom, an Effect Marker leaves the Tokens under it sharp (#502)', { tag: '@local' }, () =>
  withApp(async (app, dm) => {
    await fight(app, dm)
    await dispatch(dm, { type: 'addEffectMarker', marker: { kind: 'cube', origin: { x: 595, y: 595 }, sizeFt: 5 } })
    await markersFullSize([dm])
    await zoomTo(dm, 2.6, { x: 455, y: 400 })
    const [from] = await onScreen(dm, [{ x: 595, y: 595 }])
    await dm.mouse.move(from.x, from.y)
    // Another step, and the drag starts before the zoom has come to rest.
    await dm.mouse.wheel(0, -100)
    await dm.mouse.down()
    const drag = async (steps: number) => {
      for (let i = 0; i < steps; i++) await dm.mouse.move(from.x + 20 + 10 * (i % 2), from.y)
    }
    await drag(60)
    const during = written(dm, dm)
    await Promise.all([during, drag(60)])
    await dm.mouse.up()
    const label = (await during).find((seen) => seen.what === 'the Token Label')!
    expect(label.is).toBeGreaterThan(label.page * 0.75)
  }))

test('what is written on Tokens is drawn once for each size, after a zoom comes to rest, and not again as Tokens move', () =>
  withApp(async (app, dm) => {
    const { player, tokens, send } = await fight(app, dm)
    const everything = ['7', 'A', 'C', 'E', 'G1', 'G2', 'G3', 'He', 'I', 'N', 'O', 'R', 'T']
    const at = await dm.evaluate(() => ({ x: innerWidth / 2, y: innerHeight / 2 }))
    await dm.mouse.move(at.x, at.y)
    await dm.waitForTimeout(400)
    const [onDm, onTable] = [await countDrawing(dm), await countDrawing(player)]
    const texts = async (counted: typeof onDm) => (await counted.evaluate((c) => c.texts.splice(0))).sort()

    // One zoom of many steps: each text once, those written twice too.
    for (let i = 0; i < 12; i++) await dm.mouse.wheel(0, -60)
    await expect.poll(() => onDm.evaluate((c) => c.texts.length)).toBeGreaterThan(0)
    await dm.waitForTimeout(400)
    expect(await texts(onDm)).toEqual(everything)

    // Moved, wounded and with the turn passed on, the Tokens are drawn again, but not what is written on them: only the turns
    // left of a Condition, one fewer after a round.
    for (const by of [1, 2, 3]) {
      await dispatch(dm, { type: 'moveToken', tokenId: tokens[0], to: { x: CONCENTRATING.x, y: CONCENTRATING.y + 70 * by } })
      await dispatch(dm, { type: 'setHp', tokenId: tokens[1], hp: { current: 8 - by } })
      await dispatch(dm, { type: 'nextTurn' })
      await send()
    }
    await dm.waitForTimeout(400)
    expect(await texts(onDm)).toEqual(['6'])
    expect(await texts(onTable)).toEqual(['6'])

    // There and back again leaves no pictures of the sizes on the way. What goes out of sight as it gets large is not drawn.
    const before = await onDm.evaluate((c) => c.textures)
    for (const step of [-300, -300, 300, 300]) {
      await dm.mouse.wheel(0, step)
      await expect.poll(() => onDm.evaluate((c) => c.texts.length)).toBeGreaterThan(0)
      await dm.waitForTimeout(400)
      const drawn = await texts(onDm)
      expect(drawn).toEqual([...new Set(drawn)])
    }
    expect(await onDm.evaluate((c) => c.textures)).toBeLessThanOrEqual(before)
  }))

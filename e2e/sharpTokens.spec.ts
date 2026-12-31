// What is drawn on Tokens is sharp (#502): what is written on them is as sharp as the text of the page, their pictures show nothing that is
// not in them, the edges of their shapes go without steps, and Wounds are as sharp as their art.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { FIVE_E_CONDITIONS } from '../src/core/conditions'
import { markRings } from '../src/renderer/src/render/concentrationRing'
import { markersFullSize, ringClock } from './clocks'
import { followSends, mapFollowed, openNarrowCombatTracker, panClear, showTableViewWindow, tokensSharp, windowFor, withApp } from './electronApp'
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

/** Sends the Table View rectangle to a Map point, enlarged so a Square is large on the table: at a `zoom` of 2 a Map pixel is about 5 pixels of the window. */
async function zoomTableTo(dm: Page, send: () => Promise<void>, zoom: number, centre: { x: number; y: number }) {
  await dispatch(dm, { type: 'setDisplay', diagonalCm: 22 })
  await dispatch(dm, { type: 'zoomTableViewRect', zoom })
  await dispatch(dm, { type: 'centreTableViewRect', centre })
  await send()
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

/** The middle and the size of a Condition Icon on a Token, in pixels of the screen. */
const iconOn = (page: Page, token: number, icon = 0) => page.evaluate(([token, icon]) => {
  const layer = window.__tokenLayer!
  const { left, top } = document.querySelector('canvas')!.getBoundingClientRect()
  const { x, y } = layer.view.children[token].getChildByLabel('conditionIcons', true)!.children[icon].toGlobal({ x: 0, y: 0 })
  return { x: (left + x) * devicePixelRatio, y: (top + y) * devicePixelRatio, d: layer.inspect().iconDiameters[token]! * Math.hypot(layer.view.worldTransform.a, layer.view.worldTransform.b) * devicePixelRatio }
}, [token, icon] as const)

/** What is written on the Tokens, each with how sharp it is and how sharp the page writes the same. */
async function written(page: Page, dm: Page) {
  const scale = await page.evaluate(() => devicePixelRatio)
  const zoom = await zoomOf(page)
  const picture = await canvasPicture(page, dm)
  const inside = ({ x, y }: Round) => x > picture.clip.x && y > picture.clip.y && x < picture.clip.x + picture.clip.width && y < picture.clip.y + picture.clip.height
  const [ring, hexed] = (await onScreen(page, [CONCENTRATING, HEXED])).map(({ x, y }) => ({ x: x * scale, y: y * scale }))
  const icon = await iconOn(page, 1)
  const { at, width } = markRings(R, { hpRing: page === dm, concentrating: true }).concentration!
  // The letters only, clear of the edges of their band.
  const letters = Math.min(0.42 * width * zoom, 0.5 * width * zoom - 1.5)
  const all: [string, Round, Parameters<typeof pageSharpness> extends [Page, ...infer Rest] ? Rest : never][] = [
    ['the Token Label', { ...hexed, to: 0.62 * R * zoom }, ['G2', 0.8 * R * zoom, "'Space Grotesk'", '#fff', '#000']],
    ['the Concentration ring', { ...ring, from: at * zoom - letters, to: at * zoom + letters }, ['CONCENTRATION', 0.72 * width * zoom, "'Space Grotesk'", '#fff', '#24489a']],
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
        await tokensSharp(page)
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
      await ringClock([dm, player], 1700)
      const token = async (page: Page, at: { x: number; y: number }): Promise<Seen> => {
        await tokensSharp(page)
        const [{ x, y }] = await onScreen(page, [at])
        return { picture: await canvasPicture(page, dm), x: x * scale, y: y * scale, one: await zoomOf(page) }
      }
      const icon = async (page: Page): Promise<Seen> => {
        await tokensSharp(page)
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

/**
 * How far the pixels on the edges of a Token are off, from 0 to 1, smallest first: each has to show as much of either side as the
 * edge leaves it, or the edge goes in steps. `skip`: what is no edge, or not of the same size in both pictures.
 */
function edgesOff(large: Seen, small: Seen, { to, skip }: { to: number; skip: (x: number, y: number) => boolean }): number[] {
  const ratio = large.one / small.one
  // The pixels of the large picture that one of the small covers a part of, each with how much of it.
  const covered = (from: number) =>
    Array.from({ length: Math.ceil(from + ratio) - Math.floor(from) }, (_, i) => Math.floor(from) + i).map((v) => [v, (Math.min(v + 1, from + ratio) - Math.max(v, from)) / ratio])
  const range = (all: number[]) => Math.max(...all) - Math.min(...all)
  const off: number[] = []
  for (let py = Math.floor(small.y - to * small.one); py < small.y + to * small.one; py++)
    for (let px = Math.floor(small.x - to * small.one); px < small.x + to * small.one; px++) {
      if (skip((px + 0.5 - small.x) / small.one, (py + 0.5 - small.y) / small.one)) continue
      const [xs, ys] = [covered(large.x + (px - small.x) * ratio), covered(large.y + (py - small.y) * ratio)]
      const under = ys.flatMap(([y, tall]) => xs.map(([x, wide]) => ({ rgb: large.picture.at(x, y), part: wide * tall })))
      // What is on both sides of the edge can lie half a pixel further.
      const beside = [xs[0][0] - ratio / 2, xs[xs.length - 1][0] + ratio / 2].flatMap((x) => [ys[0][0] - ratio / 2, ys[ys.length - 1][0] + ratio / 2].map((y) => large.picture.at(x, y)))
      const channels = [0, 1, 2].map((c) => ({ here: range(under.map(({ rgb }) => rgb[c])), sides: range([...under.map(({ rgb }) => rgb[c]), ...beside.map((rgb) => rgb[c])]), mean: total(under.map(({ rgb, part }) => rgb[c] * part)), is: small.picture.at(px, py)[c] }))
      const { here, sides, mean, is } = channels.reduce((most, channel) => (channel.sides > most.sides ? channel : most))
      if (here > 30 && sides > 60) off.push(Math.abs(is - mean) / sides)
    }
  return off.sort((a, b) => a - b)
}

for (const scale of [1, 1.5])
  test(`the edges of Tokens, their rings and their marks go without steps, on both screens, at ${scale * 100}%`, { tag: '@local' }, () =>
    withApp(async (app, dm) => {
      const { player, tokens, send } = await fight(app, dm)
      // The HP ring of G1 ends at an angle of its own; G2 is Dead, and so has a cross.
      await dispatch(dm, { type: 'setHp', tokenId: tokens[0], hp: { current: 5 } })
      await dispatch(dm, { type: 'setHp', tokenId: tokens[1], hp: { current: 0 } })
      await dispatch(dm, { type: 'setGridOverlay', screen: 'dm', visible: false })
      await dispatch(dm, { type: 'setGridOverlay', screen: 'player', visible: false })
      await send()
      const see = async (page: Page) => {
        await tokensSharp(page)
        // Wounds are a picture of their own, baked for each size.
        await page.evaluate(() => window.__tokenLayer!.view.children.forEach((token) => token.getChildByLabel('wounds')?.destroy()))
        const [rings, cross] = await onScreen(page, [CONCENTRATING, HEXED])
        const picture = await canvasPicture(page, dm)
        const one = await zoomOf(page)
        const { x, y, d } = await iconOn(page, 1)
        const at = ({ x, y }: { x: number; y: number }) => ({ picture, x: x * scale, y: y * scale, one })
        return { rings: at(rings), cross: at(cross), icon: { picture, x, y, one: d } }
      }
      /** The colours inside a Dead Token above, below and beside its cross, clear of the Token Label. */
      const inDead = ({ picture, x, y, one }: Seen) =>
        new Set(
          picture
            .where((_, px, py) => {
              const [dx, dy] = [Math.abs(px + 0.5 - x) / one, (py + 0.5 - y) / one]
              return Math.hypot(dx, dy) < R * 0.78 && Math.hypot(dx, dy) > R * 0.6 && (Math.abs(dy) < dx * 0.4 || dx < dy * 0.4)
            })
            .map((p) => picture.at(p.x, p.y).join()),
        )
      const check = (large: Awaited<ReturnType<typeof see>>, small: Awaited<ReturnType<typeof see>>, where: string) => {
        const { concentration, halo } = markRings(R, { hpRing: !where.includes('table'), concentrating: true })
        const { at, width } = concentration!
        const parts = {
          // From inside the band to past the points of the turn ring, but for the letters.
          rings: { to: halo.at + 16, skip: (x: number, y: number) => Math.hypot(x, y) < R * 0.78 || Math.abs(Math.hypot(x, y) - at) < width * 0.4 || Math.hypot(x, y) > halo.at + 16 },
          // Between the Token Label and the band.
          cross: { to: R * 0.8, skip: (x: number, y: number) => Math.hypot(x, y) < R * 0.62 || Math.hypot(x, y) > R * 0.8 },
          // But for its letters and its number.
          icon: { to: 0.7, skip: (x: number, y: number) => Math.max(Math.abs(x), Math.abs(y)) < 0.36 || Math.hypot(x - 0.36, y - 0.36) < 0.2 },
        }
        for (const [part, round] of Object.entries(parts)) {
          const off = edgesOff(large[part as keyof typeof parts], small[part as keyof typeof parts], round)
          expect(off.length, `pixels on edges of the ${part}, ${where}`).toBeGreaterThan(40)
          // Smoothed with 4 samples in each pixel it is 0.14 to 0.18.
          expect.soft(off[Math.floor(off.length * 0.95)], `the ${part}, ${where}`).toBeLessThan(0.07)
        }
      }
      const table = await see(player)
      if (shots) await player.screenshot({ path: `${shots}/edges-${scale}-table.png` })
      const largeOn = async (centre: { x: number; y: number }) => {
        await zoomTableTo(dm, send, 2, centre)
        return see(player)
      }
      const onTable = { ...(await largeOn({ x: HEXED.x, y: HEXED.y - 15 })), rings: (await largeOn(CONCENTRATING)).rings }
      check(onTable, table, 'on the table')
      expect.soft(inDead(onTable.cross).size, 'colours inside the Dead Token on the table').toBe(1)

      await zoomTo(dm, 1.5, { x: 315, y: 245 })
      const small = await see(dm)
      if (shots) await dm.screenshot({ path: `${shots}/edges-${scale}-dm.png` })
      await zoomTo(dm, 5, CONCENTRATING)
      const { rings } = await see(dm)
      await zoomTo(dm, 5, { x: HEXED.x, y: HEXED.y - 15 })
      const large = { ...(await see(dm)), rings }
      check(large, small, 'on the DM View')
      expect.soft(inDead(large.cross).size, 'colours inside the Dead Token on the DM View').toBe(1)
    }, undefined, { scale }))

test('the symbol of each built-in Condition Icon looks like its artwork, on both screens', () =>
  withApp(async (app, dm) => {
    // G1 has no other Condition, whose turns left would lie over a symbol.
    const { player, combatants, send } = await fight(app, dm)
    for (const condition of FIVE_E_CONDITIONS.filter((c) => c !== 'charmed')) await dispatch(dm, { type: 'addCondition', combatantId: combatants[0], condition })
    await zoomTo(dm, 4, CONCENTRATING)
    await zoomTableTo(dm, send, 1.6, CONCENTRATING)
    for (const [screen, page] of [['DM View', dm], ['table', player]] as const) {
      await tokensSharp(page)
      if (shots) await page.screenshot({ path: `${shots}/symbols-${page === dm ? 'dm' : 'table'}.png` })
      const names = await page.evaluate(() => window.__tokenLayer!.inspect().icons[0].map((icon) => icon.split(':')[0]))
      const picture = await canvasPicture(page, dm)
      const seen: string[] = []
      for (const [i, name] of names.entries()) {
        const { x, y, d } = await iconOn(page, 0, i)
        const [from, down, side] = [x - 0.33 * d, y - 0.33 * d, 0.66 * d]
        const [left, top, size] = [Math.floor(from), Math.floor(down), Math.ceil(side) + 1]
        const inside = left > picture.clip.x && top > picture.clip.y && left + size < picture.clip.x + picture.clip.width && top + size < picture.clip.y + picture.clip.height
        if (!inside) continue
        const [path] = readFileSync(join(__dirname, `../src/renderer/src/assets/condition-icons/${name}.svg`), 'utf8').match(/<path[^>]*>/)!
        // On the same part of a pixel as on the Token: the box starts there within the picture, as the page puts a picture on whole pixels.
        const box = [left - from, top - down, size, size].map((v) => (v * 512) / side).join(' ')
        const art = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" width="${size}" height="${size}"><g fill="#fff">${path}</g></svg>`)}`
        const drawn = await pagePicture(dm, dm, { text: '', style: `padding: 0; width: ${size}px; height: ${size}px; background: #1e1e2e url('${art}')` })
        const off = drawn.where((rgb, px, py) => Math.abs(rgb[1] - picture.at(left + px, top + py)[1]) > 160)
        expect.soft(off.length / size ** 2, `${name} on the ${screen}: the share of it that is light in one and dark in the other`).toBeLessThan(0.005)
        seen.push(name)
      }
      expect(seen.length, `symbols seen on the ${screen}`).toBeGreaterThan(8)
    }
  }))

for (const scale of [1, 1.5])
  test(`Wounds on a Token drawn large are sharp and stay inside its band, on both screens, at ${scale * 100}%`, { tag: '@local' }, () =>
    withApp(async (app, dm) => {
      const { player, tokens, send } = await fight(app, dm)
      await dispatch(dm, { type: 'setHp', tokenId: tokens[1], hp: { current: 3 } })
      for (const screen of ['dm', 'player'] as const) await dispatch(dm, { type: 'setGridOverlay', screen, visible: false })
      await zoomTo(dm, 6, HEXED)
      await zoomTableTo(dm, send, 2, HEXED)
      for (const [screen, page] of [['DM View', dm], ['table', player]] as const) {
        await tokensSharp(page)
        if (shots) await page.screenshot({ path: `${shots}/wounds-${scale}-${page === dm ? 'dm' : 'table'}.png` })
        const zoom = await zoomOf(page)
        // At 256 pixels across, as they were once at most, they would be drawn enlarged.
        expect(2 * R * zoom, `how large it is on the ${screen}`).toBeGreaterThan(300)
        const [{ x, y }] = (await onScreen(page, [HEXED])).map((p) => ({ x: p.x * scale, y: p.y * scale }))
        const picture = await canvasPicture(page, dm)
        // Right round the band, on the DM View as far as the HP ring, there is only the Map, clear of the Condition Icon at the top.
        const past = picture.where((rgb, px, py) => {
          const off = Math.hypot(px + 0.5 - x, py + 0.5 - y)
          return py > y && off > R * zoom + 1.5 && off < (R + 1.5) * zoom && !is(rgb, '#3c5a3c', 3)
        })
        expect.soft(past.length, `pixels of Wounds past the band on the ${screen}`).toBe(0)
        // Between the Token Label and the band.
        const wounds = sharpness(picture, { x, y, from: 0.68 * R * zoom, to: 0.8 * R * zoom })
        expect.soft(wounds, `how sharp they are on the ${screen}`).toBeGreaterThan(0.25)
      }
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
    await tokensSharp(player)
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
    /** Goes on with the drag until something is done. */
    const during = async <T>(something: Promise<T>): Promise<T> => {
      let over = false
      const end = () => void (over = true)
      something.then(end, end)
      for (let i = 0; !over; i++) await dm.mouse.move(from.x + 20 + 10 * (i % 2), from.y)
      return something
    }
    await during(tokensSharp(dm))
    const seen = await during(written(dm, dm))
    await dm.mouse.up()
    const label = seen.find(({ what }) => what === 'the Token Label')!
    expect(label.is).toBeGreaterThan(label.page * 0.75)
  }))

test('what is written on Tokens is drawn once for each size, after a zoom comes to rest, and not again as Tokens move', () =>
  withApp(async (app, dm) => {
    const { player, tokens, send } = await fight(app, dm)
    const everything = ['7', 'A', 'C', 'E', 'G1', 'G2', 'G3', 'He', 'I', 'N', 'O', 'R', 'T']
    await tokensSharp(dm, player)
    const [onDm, onTable] = [await countDrawing(dm), await countDrawing(player)]
    const texts = async (counted: typeof onDm) => (await counted.evaluate((c) => c.texts.splice(0))).sort()

    // One zoom of many steps, one in each frame so it rests nowhere on its way: each text once, those written twice too.
    await dm.evaluate(async () => {
      const canvas = document.querySelector('canvas')!
      for (let i = 0; i < 12; i++) {
        await new Promise(requestAnimationFrame)
        canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -60, clientX: innerWidth / 2, clientY: innerHeight / 2, bubbles: true, cancelable: true }))
      }
    })
    await tokensSharp(dm)
    expect(await texts(onDm)).toEqual(everything)

    // Moved, wounded and with the turn passed on, the Tokens are drawn again, but not what is written on them: only the turns
    // left of a Condition, one fewer after a round.
    for (const by of [1, 2, 3]) {
      await dispatch(dm, { type: 'moveToken', tokenId: tokens[0], to: { x: CONCENTRATING.x, y: CONCENTRATING.y + 70 * by } })
      await dispatch(dm, { type: 'setHp', tokenId: tokens[1], hp: { current: 8 - by } })
      await dispatch(dm, { type: 'nextTurn' })
      await send()
    }
    for (const page of [dm, player]) await expect.poll(() => page.evaluate(() => window.__tokenLayer!.inspect().icons[1])).toEqual(['Hexed:letters:6'])
    await tokensSharp(dm, player)
    expect(await texts(onDm)).toEqual(['6'])
    expect(await texts(onTable)).toEqual(['6'])

    // There and back again leaves no pictures of the sizes on the way. What goes out of sight as it gets large is not drawn.
    const at = await dm.evaluate(() => ({ x: innerWidth / 2, y: innerHeight / 2 }))
    await dm.mouse.move(at.x, at.y)
    const before = await onDm.evaluate((c) => c.textures)
    for (const step of [-300, -300, 300, 300]) {
      await dm.mouse.wheel(0, step)
      await expect.poll(() => onDm.evaluate((c) => c.texts.length)).toBeGreaterThan(0)
      await tokensSharp(dm)
      const drawn = await texts(onDm)
      expect(drawn).toEqual([...new Set(drawn)])
    }
    expect(await onDm.evaluate((c) => c.textures)).toBeLessThanOrEqual(before)
  }))

test('what is written large on a Token stays as it is when the Token is wounded, instead of turning soft for a moment', () =>
  withApp(async (app, dm) => {
    const { tokens } = await fight(app, dm)
    // As large as the DM View goes. With display scaling the Token Label is then over 512 pixels tall.
    await zoomTo(dm, 8, CONCENTRATING)
    await tokensSharp(dm)
    const counted = await countDrawing(dm)
    const draws = () => dm.evaluate(() => window.__tokenLayer!.inspect().draws)
    const before = await draws()
    await dispatch(dm, { type: 'setHp', tokenId: tokens[0], hp: { current: 5 } })
    await expect.poll(draws).toBeGreaterThan(before)
    await tokensSharp(dm)
    expect(await counted.evaluate((c) => c.texts)).toEqual([])
  }, undefined, { scale: 1.5 }))

test('a Token Label has its black line, and the same letters on a Condition Icon as large have none, on both screens', () =>
  withApp(async (app, dm) => {
    const { player, tokens, send } = await fight(app, dm)
    // On the image of a Tiny Token the letters are as tall as those of Hexed at this Condition Icon size.
    const TINY = { x: 385, y: 245 }
    await dispatch(dm, { type: 'setDisplay', conditionIconSize: 0.3 })
    const tiny = await dm.evaluate(async (at) => {
      const context = Object.assign(new OffscreenCanvas(64, 64).getContext('2d')!, { fillStyle: '#d08020' })
      context.fillRect(0, 0, 64, 64)
      const tokenImage = new Uint8Array(await (await context.canvas.convertToBlob({ type: 'image/webp', quality: 1 })).arrayBuffer())
      const r = await window.dndSplitter.dispatch({ type: 'addToken', statBlock: { id: 'imp', name: 'Imp', size: 'tiny', ac: 13, hp: 10, speed: '20 ft.' }, tokenImage, at })
      if (!r.ok) throw new Error(r.error)
      return r.result.createdId!
    }, TINY)
    await dispatch(dm, { type: 'updateToken', tokenId: tiny, changes: { label: 'He' } })
    await send()
    await zoomTo(dm, 6, { x: 420, y: 240 })
    await zoomTableTo(dm, send, 2, { x: 420, y: 240 })
    for (const [screen, page] of [['DM View', dm], ['table', player]] as const) {
      await expect.poll(() => page.evaluate(() => window.__tokenLayer!.view.children.length)).toBe(tokens.length + 1)
      await tokensSharp(page)
      if (shots) await page.screenshot({ path: `${shots}/same-letters-${page === dm ? 'dm' : 'table'}.png` })
      const [zoom, scale] = [await zoomOf(page), await page.evaluate(() => devicePixelRatio)]
      const picture = await canvasPicture(page, dm)
      const black = (centre: { x: number; y: number }, across: number, tall: number) =>
        picture.where((rgb, x, y) => Math.max(...rgb) < 12 && Math.abs(x - centre.x) < across && Math.abs(y - centre.y) < tall).length
      const [label] = (await onScreen(page, [{ x: TINY.x, y: TINY.y + 0.55 * 17.5 }])).map(({ x, y }) => ({ x: x * scale, y: y * scale }))
      const icon = await iconOn(page, 1)
      expect.soft(black(label, 9 * zoom, 3 * zoom), `black pixels at the Token Label on the ${screen}`).toBeGreaterThan(10 * zoom)
      expect.soft(black(icon, 0.35 * icon.d, 0.2 * icon.d), `black pixels at the letters of the Condition Icon on the ${screen}`).toBe(0)
    }
  }))

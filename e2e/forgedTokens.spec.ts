// The Forged look of Tokens (#426): a dark disc with its colour in a band, a pointed turn ring and selection brackets.
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import type { Point } from '../src/core/types'
import { selectedDetails, toolButton, detailsTab } from './dmPanels'
import { followSends, mapFollowed, openNarrowCombatTracker, panClear, pickTheme, resizeDm, showTableViewWindow, windowFor, withApp } from './electronApp'
import { combatantsOf, dark, dispatch, hex, is as isNear, onScreen, pictureRound, rgb, type Picture } from './pixels'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

const PALE: [number, number, number] = [236, 226, 200]
const MAP = '#ece2c8'
const BLUE = '#285ac8'
const PICKED = '#a0522d'
/** The spec's colours (#364), and those of health, the same in every Theme. */
const C = { body: '#1e1e2e', turn: '#f9e2af', selection: '#cba6f7', healthy: '#3ccf5a', hurt: '#f0a020', blood: '#c81e1e' }

/** The dark edge of a line, #11111b at 85%, as it is over the pale Map. */
const EDGE = rgb(MAP).map((v, i) => 0.15 * v + 0.85 * rgb('#11111b')[i])
/** Whether a pixel is one of two colours or a mix of only those, each channel at most `by` off. */
const blendOf = (pixel: number[], a: number[], b: number[], by = 24) => {
  const along = pixel.reduce((sum, v, i) => sum + (v - b[i]) * (a[i] - b[i]), 0) / a.reduce((sum, v, i) => sum + (v - b[i]) ** 2, 0)
  return along >= 0 && along <= 1 && pixel.every((v, i) => Math.abs(v - b[i] - along * (a[i] - b[i])) <= by)
}

/** Closer than the other specs take it: these colours are of plain, wide parts. */
const is = (pixel: number[], colour: string, by = 6) => isNear(pixel, colour, by)

interface Placed { size: 'tiny' | 'medium' | 'large' | 'huge' | 'gargantuan'; at: Point; image?: boolean; colour?: string }

/** A pale Map of `width` x `height` Map pixels, all revealed, with Tokens on both screens; the first `fighting` of them are in Combat, in order. */
async function scene(app: ElectronApplication, dm: Page, width: number, height: number, tokens: Placed[], fighting = tokens.length) {
  await resizeDm(app, dm, 1600, 950)
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  await openNarrowCombatTracker(dm)
  const ids = await dm.evaluate(
    async ({ map, blue, width, height, tokens, fighting }) => {
      const api = window.dndSplitter
      // A face on blue: its corners and edges are blue.
      const face = Object.assign(document.createElement('canvas'), { width: 256, height: 256 })
      const draw = face.getContext('2d')!
      draw.fillStyle = blue
      draw.fillRect(0, 0, 256, 256)
      draw.fillStyle = '#e8c890'
      for (const [x, y, r] of [[128, 100, 45], [128, 200, 60]]) {
        draw.beginPath()
        draw.arc(x, y, r, 0, 2 * Math.PI)
        draw.fill()
      }
      const blob = await new Promise<Blob>((done) => face.toBlob((b) => done(b!), 'image/webp', 1))
      const image = new Uint8Array(await blob.arrayBuffer())
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(map), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      await api.dispatch({ type: 'setGridOverlay', screen: 'dm', visible: false })
      const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: width, y: height } }] })
      if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
      const ids: string[] = []
      for (const [i, t] of tokens.entries()) {
        const statBlock = { id: `ogre-${i}`, name: 'Ogre', size: t.size, ac: 11, hp: 50, speed: '40 ft.', ...(t.colour ? { colour: t.colour } : {}), abilities: { str: 19, dex: 8, con: 16, int: 5, wis: 7, cha: 7 } }
        const r = await api.dispatch({ type: 'addToken', statBlock, at: t.at, offGrid: true, ...(t.image ? { tokenImage: image } : {}) })
        if (!r.ok) throw new Error(r.error)
        ids.push(r.result.createdId!)
      }
      await api.dispatch({ type: 'fitTableViewRectToMap' })
      if (fighting) await api.dispatch({ type: 'startCombat', tokenIds: ids.slice(0, fighting), initiatives: Object.fromEntries(ids.map((id, i) => [id, 20 - i])) })
      return ids
    },
    { map: [...solidPng(width, height, PALE)], blue: BLUE, width, height, tokens, fighting },
  )
  await showTableViewWindow(dm)
  const player = await windowFor(app, 'player.html')
  const sentArrived = await followSends(app, player)
  await dm.getByRole('button', { name: /^Send/ }).click()
  await expect.poll(() => player.evaluate(() => window.__playerModel?.tokens.length)).toBe(tokens.length)
  await sentArrived()
  await mapFollowed(dm)
  return { player, ids, sentArrived }
}

/** A Token as a screen draws it now: colours by Map pixels from its centre. */
async function tokenOn(page: Page, dm: Page, centre: Point, reach: number) {
  const [c, side] = await onScreen(page, [centre, { x: centre.x + 100, y: centre.y }])
  const px = Math.hypot(side.x - c.x, side.y - c.y) / 100
  const picture = await pictureRound(page, dm, c, reach * px)
  return { picture, c, px, at: (x: number, y: number) => picture.at(c.x + x * px, c.y + y * px) }
}

/** The colours a ray crosses from a Token's centre straight to its right, one per page pixel. */
const ray = ({ picture, c }: { picture: Picture; c: Point }) => Array.from({ length: Math.floor(picture.clip.x + picture.clip.width - c.x) }, (_, i) => picture.at(c.x + i, c.y))

const shoot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/tokens-${name}.png` })
}

test('a Token is a dark disc with its colour in a band, an image inside it, and a pointed, dark-edged turn ring on its turn, on both screens (#426)', () =>
  withApp(async (app, dm) => {
    // Huge Tokens, 210 Map pixels across.
    const [plain, pictured] = [{ x: 200, y: 200 }, { x: 560, y: 200 }]
    const { player, ids } = await scene(app, dm, 760, 400, [{ size: 'huge', at: plain, colour: PICKED }, { size: 'huge', at: pictured, image: true, colour: PICKED }])
    for (const page of [dm, player]) {
      const screen = page === dm ? 'dm' : 'table'
      await expect.poll(async () => is((await tokenOn(page, dm, pictured, 90)).at(-60, 0), BLUE), { message: `the image on the ${screen}` }).toBe(true)
      await shoot(page, `band-${screen}`)
      for (const [name, centre, inside] of [['plain', plain, C.body], ['pictured', pictured, BLUE]] as const) {
        const token = await tokenOn(page, dm, centre, 195)
        for (const [radius, colour, what] of [[97, PICKED, 'the band'], [80, inside, 'the inside']] as const) {
          for (const [x, y] of [[1, 0], [-1, 0], [0, -1]]) {
            const pixel = token.at(x * radius, y * radius)
            expect(is(pixel, colour), `${what} of the ${name} Token on the ${screen}, at ${x}, ${y}: ${hex(pixel)}, not ${colour}`).toBe(true)
          }
        }
        // No dark edge on the Token itself: past its band comes the Map or, on the DM View, its HP ring.
        expect(ray(token).findIndex((p) => is(p, PICKED)) / token.px).toBeGreaterThan(84)
        expect(ray(token).map((p) => is(p, PICKED)).lastIndexOf(true) / token.px).toBeLessThan(107)
      }

      // The turn ring: dark on both sides, and four points on the diagonals, none elsewhere.
      const token = await tokenOn(page, dm, plain, 195)
      const across = ray(token)
      const [first, last] = [across.findIndex((p) => is(p, C.turn)), across.map((p) => is(p, C.turn)).lastIndexOf(true)]
      expect(first, `a turn ring on the ${screen}`).toBeGreaterThan(105 * token.px)
      expect(across.slice(first - 5, first).some(dark), 'dark inside the turn ring').toBe(true)
      expect(across.slice(last + 1, last + 6).some(dark), 'dark outside the turn ring').toBe(true)
      expect(hex(across[last + 12])).toBe(MAP)
      const ring = last / token.px
      const [d, out] = [Math.SQRT1_2, ring + 14]
      for (const [x, y] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) expect(hex(token.at(x * d * out, y * d * out)), `the point at ${x}, ${y} on the ${screen}`).toBe(C.turn)
      for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) expect(hex(token.at(x * out, y * out)), `between the points at ${x}, ${y} on the ${screen}`).toBe(MAP)
      // Each point has the dark edge too.
      const gold = token.picture.where((p, x, y) => is(p, C.turn) && Math.hypot(x - token.c.x, y - token.c.y) > last + 4)
      const tip = gold.reduce((a, b) => (b.x - b.y > a.x - a.y ? b : a))
      expect([2, 3, 4].some((i) => dark(token.picture.at(tip.x + i, tip.y - i))), 'dark past the tip of a point').toBe(true)
      // The other Token has none.
      expect((await tokenOn(page, dm, pictured, 195)).picture.where((p) => is(p, C.turn))).toEqual([])
    }

    // The HP ring's colour is only in the ring, whatever the HP.
    for (const [current, colour] of [[50, C.healthy], [20, C.hurt], [5, C.blood]] as const) {
      await dispatch(dm, { type: 'setHp', tokenId: ids[0], hp: { current } })
      await expect.poll(async () => (await tokenOn(dm, dm, plain, 125)).picture.where((p) => is(p, colour)).length, { message: `an HP ring at ${current} HP` }).toBeGreaterThan(50)
      const { picture, c, px } = await tokenOn(dm, dm, plain, 125)
      // Wounds are red as well, but keep off the line straight up from the centre, below the band.
      const inside = picture.where((p, x, y) => is(p, colour) && Math.hypot(x - c.x, y - c.y) < 108 * px && (colour !== C.blood || Math.abs(x - c.x) < 3))
      expect(inside, `the HP ring's colour inside the ring at ${current} HP`).toEqual([])
    }
  }))

const CONDITIONS = ['restrained', 'prone', 'poisoned', 'blinded', 'grappled', 'charmed', 'deafened', 'frightened', 'stunned'] as const

const select = async (dm: Page, centre: Point) => {
  const [at] = await onScreen(dm, [centre])
  await dm.mouse.click(at.x, at.y)
  await expect(detailsTab(dm).or(selectedDetails(dm).getByRole('heading', { level: 2 }))).toContainText('Ogre 1')
  // The Details opened over the Map (#383). Here the Turn box and the Details, which have a Token's colours, are out of
  // every picture of the Token.
  await panClear(dm, centre.x, centre.y, { x: 960, y: 565 })
  // Off the Map, so nothing is under the mouse.
  await dm.mouse.move(5, 5)
  await mapFollowed(dm)
}

/** Every page point of a Token's turn ring points, which are all of its colour that is further out than the ring. */
function pointsOf({ picture, c }: Awaited<ReturnType<typeof tokenOn>>) {
  const ring = ray({ picture, c }).map((p) => is(p, C.turn)).lastIndexOf(true)
  return picture.where((p, x, y) => is(p, C.turn, 0) && Math.hypot(x + 0.5 - c.x, y + 0.5 - c.y) > ring + 3)
}

test('a selected Token has four corner brackets outside all its rings, on the DM View only (#426)', { tag: '@local' }, () =>
  withApp(async (app, dm) => {
    const centre = { x: 210, y: 210 }
    const { player, ids } = await scene(app, dm, 420, 420, [{ size: 'medium', at: centre, colour: PICKED }], 0)
    const brackets = async (page: Page) => {
      const token = await tokenOn(page, dm, centre, 105)
      return { token, found: token.picture.where((p) => is(p, C.selection)).map(({ x, y }) => ({ x: x + 0.5 - token.c.x, y: y + 0.5 - token.c.y })) }
    }
    expect((await brackets(dm)).found).toEqual([])
    await select(dm, centre)

    let last = 0
    const check = async (rings: string, turn: boolean) => {
      // The Medium Token's own ring colours at its right, where no bracket is.
      await expect.poll(async () => pointsOf(await tokenOn(dm, dm, centre, 105)).length > 0, { message: `the points, ${rings}` }).toBe(turn)
      await expect.poll(async () => (await brackets(dm)).found.length, { message: rings }).toBeGreaterThan(80)
      const { token, found } = await brackets(dm)
      if (shots) await dm.screenshot({ path: `${shots}/tokens-brackets-${rings.replaceAll(' ', '-')}.png` })
      const outermost = ray(token).map((p) => hex(p) !== MAP).lastIndexOf(true)
      const nearest = Math.min(...found.map(({ x, y }) => Math.max(Math.abs(x), Math.abs(y))))
      expect(nearest, `the brackets are outside the ${rings}`).toBeGreaterThan(outermost)
      expect(nearest, 'and close to it').toBeLessThan(outermost + 12)
      // One in each corner, with as much in each, and none in the middle of a side.
      const corner = (sx: number, sy: number) => found.filter(({ x, y }) => x * sx > nearest * 0.4 && y * sy > nearest * 0.4).length
      const corners = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)]
      expect(corners.reduce((a, b) => a + b, 0)).toBe(found.length)
      expect(Math.min(...corners)).toBeGreaterThan(Math.max(...corners) * 0.7)
      // A dark edge right outside them. Where the line ends between two pixels, the first one beside it is a blend of the line
      // and that edge, with nothing of the Map between them, and the edge is on the second.
      const right = Math.max(...found.map(({ x }) => x))
      const arm = found.filter(({ x }) => x > right - 1).map(({ y }) => y).sort((a, b) => b - a)
      const beside = [1, 2].map((off) => token.picture.at(token.c.x + right + off, token.c.y + arm[Math.floor(arm.length / 2)]))
      expect(dark(beside[0]) || (blendOf(beside[0], rgb(C.selection), EDGE) && dark(beside[1])), `the edge of a bracket: ${beside.map(hex)}`).toBe(true)
      // The points are inside them.
      for (const p of pointsOf(token)) expect(Math.max(Math.abs(p.x - token.c.x), Math.abs(p.y - token.c.y))).toBeLessThan(nearest)
      expect(nearest).toBeGreaterThan(last)
      last = nearest
      expect((await brackets(player)).found, 'players see no selection').toEqual([])
    }
    await check('HP ring', false)
    await dispatch(dm, { type: 'startCombat', tokenIds: ids })
    await mapFollowed(dm)
    await check('turn ring', true)
    await dispatch(dm, { type: 'setConcentration', combatantId: (await combatantsOf(dm, ids))[0] })
    await check('Concentration and turn ring', true)

    // Selected Tokens go on being told from others when nothing is selected any more.
    await dm.keyboard.press('Escape')
    await expect(selectedDetails(dm)).toHaveCount(0)
    await mapFollowed(dm)
    await expect.poll(async () => (await brackets(dm)).found.length).toBe(0)
  }))

for (const [size, reach, width, count] of [['medium', 110, 420, 5], ['huge', 280, 700, 9]] as const) {
  test(`the Condition Icons of a ${size} Token are above the points of its turn ring, its selection brackets above the icons, and nothing covers the turns left (#426)`, () =>
    withApp(async (app, dm) => {
      const centre = { x: width / 2, y: width / 2 }
      // The Tiny one, in the corner, takes the turn from the other.
      const { player, ids } = await scene(app, dm, width, width, [{ size, at: centre, colour: PICKED }, { size: 'tiny', at: { x: 25, y: width - 25 }, colour: PICKED }])
      const [combatantId] = await combatantsOf(dm, ids)
      await select(dm, centre)
      const on: string[] = []
      let started = false
      for (const [turn, concentrating] of [[true, false], [false, false], [true, true], [false, true]]) {
        for (const conditionId of on.splice(0)) await dispatch(dm, { type: 'removeCondition', conditionId })
        if (started) await dispatch(dm, { type: 'nextTurn' })
        started = true
        if (concentrating && turn) await dispatch(dm, { type: 'setConcentration', combatantId })
        const iconsOn = (page: Page) => page.evaluate(() => window.__tokenLayer!.inspect().icons[0]?.length)
        const before = new Map<Page, { points: Point[]; brackets: Point[] }>()
        for (const page of [dm, player]) {
          await expect.poll(() => iconsOn(page)).toBe(0)
          await expect.poll(() => page.evaluate(() => window.__tokenLayer!.inspect().rings.length)).toBe(concentrating ? 1 : 0)
          await expect.poll(async () => pointsOf(await tokenOn(page, dm, centre, reach)).length > 60, { message: 'the points' }).toBe(turn)
          const token = await tokenOn(page, dm, centre, reach)
          const all = { points: turn ? pointsOf(token) : [], brackets: token.picture.where((p) => is(p, C.selection, 0)) }
          expect(all.brackets.length > 80).toBe(page === dm)
          before.set(page, all)
        }
        for (const condition of CONDITIONS.slice(0, count)) on.push(await dispatch(dm, { type: 'addCondition', combatantId, condition, ends: { combatantId, at: 'end', rounds: 8 } }))
        for (const page of [dm, player]) {
          await expect.poll(() => iconsOn(page)).toBe(count)
          const screen = page === dm ? 'dm' : 'table'
          await shoot(page, `icons-${size}${turn ? '-turn' : ''}${concentrating ? '-concentrating' : ''}-${screen}`)
          const { picture, c } = await tokenOn(page, dm, centre, reach)
          const { icons, badges } = await page.evaluate(() => {
            const { left, top } = document.querySelector('canvas')!.getBoundingClientRect()
            const layer = window.__tokenLayer!
            const token = layer.view.children[0]
            const boxes = (all: { getBounds: () => { x: number; y: number; width: number; height: number } }[]) => all.map((o) => o.getBounds()).map((b) => ({ x: left + b.x, y: top + b.y, width: b.width, height: b.height }))
            const turns = token.getChildByLabel('conditionTurns', true) ?? layer.selectedTurnsLeft.getChildByLabel('conditionTurns', true)
            return { icons: boxes(token.getChildByLabel('conditionIcons', true)!.children), badges: boxes(turns!.children) }
          })
          expect(badges).toHaveLength(count)
          const within = (p: Point, boxes: typeof icons, more = 0) => boxes.some((b) => p.x >= b.x - more && p.x < b.x + b.width + more && p.y >= b.y - more && p.y < b.y + b.height + more)
          const { points, brackets } = before.get(page)!
          /** Whether a page pixel is well inside an icon's rounded square, whose corners' radius is some quarter of its side. */
          const inIcon = (p: Point) =>
            icons.some((b) => {
              const [half, round] = [b.width / 2 - 1, b.width * 0.27]
              const [dx, dy] = [Math.abs(p.x + 0.5 - b.x - b.width / 2), Math.abs(p.y + 0.5 - b.y - b.height / 2)]
              return dx <= half && dy <= half && Math.hypot(Math.max(0, dx - half + round), Math.max(0, dy - half + round)) <= round
            })
          // The icons do meet the points, but for a Concentrating Huge Token's, on its wide blue ring.
          if (turn && !(concentrating && size === 'huge')) expect(points.filter(inIcon).length, `icons meet the points on the ${screen}`).toBeGreaterThan(0)
          if (page === dm) {
            // The movement readout covers none of them either.
            const readout = (await dm.getByRole('status', { name: 'Movement' }).boundingBox())!
            expect(readout.y).toBeGreaterThan(0)
            expect(readout.y + readout.height, 'the readout is above the icons and brackets').toBeLessThanOrEqual(Math.min(...icons.map((b) => b.y), ...brackets.map((p) => p.y)))
          }
          if (page === dm && !turn && !concentrating) expect(brackets.filter((p) => within(p, icons)).length, 'icons meet the brackets').toBeGreaterThan(0)
          const covered = (all: Point[], colour: string) => all.filter((p) => !within(p, badges, 1) && !is(picture.at(p.x, p.y), colour, 12))
          // Players can always read every Condition: no point shows in an icon, and beside the icons each point is still there.
          expect(picture.where((p, x, y) => is(p, C.turn, 12) && inIcon({ x, y })), `a point over an icon on the ${screen}`).toHaveLength(0)
          expect(covered(points.filter((p) => !within(p, icons, 1)), C.turn), `covered points beside the icons on the ${screen}`).toHaveLength(0)
          // The brackets have only a number above them.
          expect(covered(brackets, C.selection), `covered brackets on the ${screen}`).toHaveLength(0)
          // Each number's badge is whole: its light ground shows all round, inside its outline.
          for (const b of badges) {
            const middle = { x: b.x + b.width / 2, y: b.y + b.height / 2 }
            const round = Array.from({ length: 12 }, (_, i) => picture.at(middle.x + b.width * 0.36 * Math.cos((i * Math.PI) / 6), middle.y + b.width * 0.36 * Math.sin((i * Math.PI) / 6)))
            expect(round.filter((p) => Math.min(...p) > 150).length, `a badge at ${middle.x - c.x}, ${middle.y - c.y} on the ${screen}: ${round.map(hex)}`).toBeGreaterThanOrEqual(10)
          }
        }
      }
    }))
}

test('a Path being drawn starts at its Token’s edge and leaves its label alone (#426)', () =>
  withApp(async (app, dm) => {
    const centre = { x: 105, y: 105 }
    await scene(app, dm, 420, 420, [{ size: 'medium', at: centre, colour: PICKED }], 0)
    await select(dm, centre)
    await dm.keyboard.press('w')
    await expect(toolButton(dm, 'Path')).toHaveAttribute('aria-pressed', 'true')
    // Further up, so the Path goes down to its waypoint clear of the tool's options above the Hotbar.
    await panClear(dm, centre.x, centre.y, { x: 960, y: 360 })
    // Clear of the band, which the brackets do not reach either.
    const inside = async () => {
      const { picture, c, px } = await tokenOn(dm, dm, centre, 34)
      return { px, c, seen: picture.where((_, x, y) => Math.hypot(x - c.x, y - c.y) < 32 * px).map((p) => picture.at(p.x, p.y)) }
    }
    const before = await inside()
    const [first, to] = await onScreen(dm, [{ x: 105, y: 245 }, { x: 245, y: 245 }])
    await dm.mouse.click(first.x, first.y)
    await dm.mouse.move(to.x, to.y)
    // The line is there, from just below the Token on.
    const below = async () => (await tokenOn(dm, dm, { x: 105, y: 175 }, 30)).picture.where((p) => is(p, C.selection, 24))
    await expect.poll(async () => (await below()).length).toBeGreaterThan(20)
    await shoot(dm, 'path-drawing')
    const after = await inside()
    expect(after.c).toEqual(before.c)
    expect(after.seen).toHaveLength(before.seen.length)
    // A shade off is no difference: a Token that changed is drawn straight in the window, and one that stands still under something
    // that changes comes from the picture kept of it, where a pixel on the edge of its band can be rounded the other way.
    const changed = after.seen.flatMap((p, i) => (p.some((v, k) => Math.abs(v - before.seen[i][k]) > 2) ? [`${hex(before.seen[i])} → ${hex(p)}`] : []))
    expect(changed).toEqual([])
  }))

test('Tiny to Gargantuan Tokens read well with and without an image, wounded, Concentrating or Dead, also on a turned table, with health the same in every Theme (#426)', () =>
  withApp(async (app, dm) => {
    // The large one stands clear of the huge one's Concentration ring, which turns.
    const sizes = [['tiny', 50, 17.5], ['medium', 150, 35], ['large', 296, 70], ['huge', 540, 105], ['gargantuan', 950, 140]] as const
    const colours = [undefined, '#5b8c3a', PICKED, '#3a6ea5', undefined]
    const tokens = [250, 670].flatMap((y, row) => sizes.map(([size, x], i): Placed => ({ size, at: { x, y }, image: row === 1, colour: colours[(i + row) % 5] })))
    const { player, ids, sentArrived } = await scene(app, dm, 1200, 840, tokens)
    const fighters = await combatantsOf(dm, ids)
    const [PLAIN, PICTURED] = [0, 5]
    const [TINY, MEDIUM, LARGE, HUGE, GARGANTUAN] = [0, 1, 2, 3, 4]
    const wounded = [PLAIN + LARGE, PLAIN + HUGE, PICTURED + LARGE, PICTURED + GARGANTUAN]
    const dead = [PLAIN + TINY, PICTURED + MEDIUM]
    for (const i of wounded) await dispatch(dm, { type: 'setHp', tokenId: ids[i], hp: { current: 14 } })
    for (const i of dead) await dispatch(dm, { type: 'setHp', tokenId: ids[i], hp: { current: 0 } })
    for (const i of [PLAIN + HUGE, PLAIN + GARGANTUAN, PICTURED + TINY, PICTURED + HUGE]) await dispatch(dm, { type: 'setConcentration', combatantId: fighters[i] })
    for (const i of [PLAIN + MEDIUM, PLAIN + GARGANTUAN, PICTURED + HUGE]) {
      for (const condition of ['restrained', 'prone', 'poisoned'] as const) await dispatch(dm, { type: 'addCondition', combatantId: fighters[i], condition, ends: { combatantId: fighters[i], at: 'end', rounds: 3 } })
    }
    // The turn goes to the plain Gargantuan Token.
    for (let i = 0; i < PLAIN + GARGANTUAN; i++) await dispatch(dm, { type: 'nextTurn' })
    await expect.poll(() => player.evaluate(() => window.__playerModel!.tokens.map((t) => !!t.marks?.active).indexOf(true))).toBe(PLAIN + GARGANTUAN)
    for (const page of [dm, player]) await expect.poll(async () => Object.keys(await page.evaluate(() => window.__tokenWounds ?? {})).length).toBeGreaterThanOrEqual(wounded.length)
    await mapFollowed(dm)

    const readsWell = async (page: Page, screen: string) => {
      for (const [i, { at, image }] of tokens.entries()) {
        const r = sizes[i % 5][2]
        const what = `the ${image ? 'pictured' : 'plain'} ${sizes[i % 5][0]} Token on the ${screen}`
        const { picture, c, px } = await tokenOn(page, dm, at, r)
        // The label is white, upright (wider than tall) and inside the Token, on an image low in it. Condition Icons reach in at the top.
        const white = picture.where((p, x, y) => Math.min(...p) > 170 && y - c.y > -0.55 * r * px && Math.hypot(x - c.x, y - c.y) < r * px * (image ? 0.95 : 0.75))
        expect(white.length, `the label of ${what}`).toBeGreaterThan(r * px * 0.3)
        const [xs, ys] = [white.map((p) => p.x), white.map((p) => p.y)]
        const box = { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }
        expect(box.right - box.left, `the label of ${what} is upright`).toBeGreaterThan(box.bottom - box.top)
        expect(Math.abs((box.left + box.right) / 2 - c.x), `the label of ${what} is in the middle`).toBeLessThan(r * px * 0.12 + 1.5)
        const low = ((box.top + box.bottom) / 2 - c.y) / (r * px)
        expect(low > 0.35, `the label of ${what} is low on an image: ${low}`).toBe(!!image)
        const red = picture.where((p, x, y) => p[0] > 90 && p[1] < 60 && p[2] < 60 && Math.hypot(x - c.x, y - c.y) < r * px * 0.8)
        expect(red.length > r * px, `blood on ${what}: ${red.length}`).toBe(wounded.includes(i) || dead.includes(i))
      }
    }
    await shoot(dm, 'all-sizes-dm')
    await shoot(player, 'all-sizes-table')
    await readsWell(dm, 'DM View')
    await readsWell(player, 'table')

    // Health keeps its looks in every Theme, in every pixel, where the Token's own colour was picked.
    const health = async () => {
      const seen: number[][] = []
      for (const i of [PICTURED + LARGE, PICTURED + MEDIUM]) {
        // As far as the HP ring: a neighbour's Concentration ring turns just past it.
        const r = sizes[i % 5][2] * 1.18
        const { picture, c, px } = await tokenOn(dm, dm, tokens[i].at, r)
        seen.push(...picture.where((_, x, y) => Math.hypot(x - c.x, y - c.y) < r * px).map((p) => [...picture.at(p.x, p.y)]))
      }
      return seen
    }
    // The graphics card draws a few pixels up to 4 shades off now and then, and what stands still is kept as it was drawn.
    const before = await health()
    const differs = (now: number[][]) => now.filter((p, i) => p.some((v, k) => Math.abs(v - before[i][k]) > 4)).length
    expect(before.map(hex)).toContain(C.hurt)
    expect(before.map(hex)).toContain(C.blood)
    for (const theme of ['Dark', 'Light', 'Parchment', 'High contrast']) {
      await pickTheme(dm, theme)
      await expect.poll(async () => differs(await health()), { message: `pixels of health that differ in ${theme}` }).toBe(0)
    }
    await pickTheme(dm, 'Default')

    // Turned a quarter, players still read every label, and the turn ring keeps its points.
    await dispatch(dm, { type: 'rotateTableViewRect', rotation: 90 })
    await dispatch(dm, { type: 'fitTableViewRectToMap' })
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(() => player.evaluate(() => {
      const { a, b } = window.__tokenLayer!.view.worldTransform
      return Math.atan2(b, a)
    })).not.toBeCloseTo(0)
    await sentArrived()
    await shoot(player, 'all-sizes-table-turned')
    await readsWell(player, 'turned table')
    expect(pointsOf(await tokenOn(player, dm, tokens[PLAIN + GARGANTUAN].at, 280)).length).toBeGreaterThan(60)
  }))

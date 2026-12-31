// The Forged look of Effect Markers (#429): strongest at the edge and fading inward, with a plain edge line or a Marker
// Texture, and an edge line in the selection colour with a dark edge once selected. On a light Map, where lines are hard to see.
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import type { EffectMarkerInput, Point } from '../src/core/types'
import { followSends, mapFollowed, openNarrowCombatTracker, pickTheme, resizeDm, showTableViewWindow, windowFor, withApp } from './electronApp'
import { markersFullSize } from './clocks'
import { combatantsOf, dark, dispatch, is, onScreen, pictureRound, pixelsAt, rgb } from './pixels'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS
const PALE: [number, number, number] = [236, 226, 200]
const SQUARE = 70
const BLUE = '#2040c0'
/** The colour of fire damage, and Default's for the selection and a marker nobody coloured. */
const C = { fire: '#e8452c', selection: '#cba6f7', marker: '#fab387' }

/** A Map of 16 x 9 Squares, revealed as far as x = `revealedTo` and Sent, on both screens. */
async function arena(app: ElectronApplication, dm: Page, revealedTo = 1120) {
  await resizeDm(app, dm, 1500, 900)
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  await openNarrowCombatTracker(dm)
  await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' }), [...solidPng(1120, 630, PALE)])
  await dispatch(dm, { type: 'setCalibration', calibration: { pixelsPerSquare: SQUARE, offsetX: 0, offsetY: 0 } })
  for (const screen of ['dm', 'player'] as const) await dispatch(dm, { type: 'setGridOverlay', screen, visible: false })
  const area = await dispatch(dm, { type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: revealedTo, y: 630 } }] })
  await dispatch(dm, { type: 'setRevealed', areaIds: [area], revealed: true })
  await dispatch(dm, { type: 'fitTableViewRectToMap' })
  await showTableViewWindow(dm)
  const player = await windowFor(app, 'player.html')
  const sentArrived = await followSends(app, player)
  await dm.getByRole('button', { name: /^Send/ }).click()
  await expect.poll(() => player.evaluate(() => window.__playerModel?.map?.width), { timeout: 20_000 }).toBe(1120)
  await sentArrived()
  await mapFollowed(dm)
  // A reading while one still grows would find its edge elsewhere.
  await markersFullSize([dm, player])
  return {
    player,
    sentArrived,
    screens: [['DM View', dm], ['table', player]] as const,
    place: (marker: EffectMarkerInput) => dispatch(dm, { type: 'addEffectMarker', marker }),
    /** What a screen shows at Map points. */
    at: async (page: Page, points: Point[]) => pixelsAt(page, dm, await onScreen(page, points)),
    shoot: async (name: string) => {
      if (!shots) return
      await dm.locator('.map-host').screenshot({ path: `${shots}/${name}-dm.png` })
      await player.screenshot({ path: `${shots}/${name}-table.png` })
    },
  }
}

/** How much of `hex` lies over the Map at a pixel, 0 to 1, by the channel where the two differ most. */
function strength(pixel: number[], hex: string) {
  const colour = rgb(hex)
  const by = PALE.map((v, i) => Math.abs(v - colour[i]))
  const i = by.indexOf(Math.max(...by))
  return (PALE[i] - pixel[i]) / (PALE[i] - colour[i])
}

/** All four shapes, at least two Squares across, each with the Map point `d` inside the middle of one of its sides. */
const SHAPES: Record<string, { marker: Pick<EffectMarkerInput, 'kind' | 'origin' | 'sizeFt' | 'widthFt'>; inside: (d: number) => Point }> = {
  sphere: { marker: { kind: 'sphere', origin: { x: 175, y: 175 }, sizeFt: 10 }, inside: (d) => ({ x: 175 + (140 - d) * Math.SQRT1_2, y: 175 + (140 - d) * Math.SQRT1_2 }) },
  cube: { marker: { kind: 'cube', origin: { x: 420, y: 175 }, sizeFt: 10 }, inside: (d) => ({ x: 490, y: 105 + d }) },
  cone: { marker: { kind: 'cone', origin: { x: 735, y: 175 }, sizeFt: 20 }, inside: (d) => ({ x: 1015 - d, y: 175 }) },
  line: { marker: { kind: 'line', origin: { x: 105, y: 490 }, sizeFt: 40, widthFt: 10 }, inside: (d) => ({ x: 385, y: 420 + d }) },
}

test('an Effect Marker of any shape is strongest at its edge and fades inward, with a Marker Texture or without, on both screens (#429)', () =>
  withApp(async (app, dm) => {
    const { player, screens, place, at, shoot } = await arena(app, dm)
    const looks = { plain: { colour: BLUE }, textured: { damageType: 'fire' } } as const
    for (const [look, as] of Object.entries(looks)) {
      const colour = look === 'plain' ? BLUE : C.fire
      const ids = []
      for (const { marker } of Object.values(SHAPES)) ids.push(await place({ ...marker, ...as, label: '' }))
      for (const [screen, page] of screens)
        for (const [shape, { inside }] of Object.entries(SHAPES)) {
          const what = `${look} ${shape}, ${screen}`
          const seen = async () => (await at(page, [6, 18, 30, 60].map(inside))).map((p) => strength(p, colour))
          // Strongest at its edge, and clear in the middle.
          await expect.poll(async () => (await seen())[0], `strong at its edge, ${what}`).toBeGreaterThan(0.4)
          const [edge, near, far, middle] = await seen()
          expect(edge, what).toBeGreaterThan(near + 0.05)
          expect(near, what).toBeGreaterThan(far + 0.03)
          expect(far, what).toBeGreaterThan(middle)
          expect(middle, `the Map shows through the middle, ${what}`).toBeLessThan(0.25)
          expect(middle, `but it is still filled, ${what}`).toBeGreaterThan(0.15)
          if (look === 'plain') {
            const [line, outside] = await at(page, [inside(0), inside(-8)])
            expect(is(line, colour, 40), `a plain edge line, ${what}`).toBe(true)
            expect(strength(outside, colour), `nothing outside it, ${what}`).toBeLessThan(0.03)
          }
        }
      await shoot(`shapes-${look}`)
      for (const markerId of ids) await dispatch(dm, { type: 'removeEffectMarker', markerId })
    }

    // The Theme colours only the marker nobody coloured, not the one with a damage type.
    await place({ ...SHAPES.sphere.marker, label: '' })
    await place({ ...SHAPES.line.marker, damageType: 'fire', label: '' })
    for (const [theme, own] of [['Default', C.marker], ['Dark', '#ff7a1a']] as const) {
      await pickTheme(dm, theme)
      for (const [screen, page] of screens) {
        await expect.poll(async () => is((await at(page, [SHAPES.sphere.inside(0)]))[0], own, 30), `${theme}, ${screen}`).toBe(true)
        const [fire] = await at(page, [SHAPES.line.inside(60)])
        expect(is(fire, C.fire, 255) && Math.abs(strength(fire, C.fire) - 0.2) < 0.05, `fire in ${theme}, ${screen}`).toBe(true)
      }
    }
    expect(await player.evaluate(() => window.__playerModel!.effectMarkers.length)).toBe(2)
  }))

test('a selected Effect Marker has its edge line in the selection colour with a dark edge, over a Marker Texture and hidden from players too; players see none of it (#429)', () =>
  withApp(async (app, dm) => {
    const { player, place, at, shoot } = await arena(app, dm)
    const origins = { plain: { x: 245, y: 315 }, textured: { x: 595, y: 315 }, hidden: { x: 910, y: 315 } }
    await place({ kind: 'sphere', origin: origins.plain, sizeFt: 10, colour: BLUE, label: 'Silence' })
    await place({ kind: 'sphere', origin: origins.textured, sizeFt: 10, damageType: 'radiant', label: 'Dawn' })
    await place({ kind: 'sphere', origin: origins.hidden, sizeFt: 10, colour: BLUE, hiddenFromPlayers: true, label: 'Trap' })
    const box = dm.getByRole('region', { name: 'Selected Effect Marker' })
    /** The pixels straight across the edge line, `reach` Map pixels to each side, below left of the centre. */
    const across = (page: Page, { x, y }: Point, reach = 9) =>
      at(page, Array.from({ length: reach * 4 + 1 }, (_, i) => 140 - reach + i / 2).map((r) => ({ x: x - r * Math.SQRT1_2, y: y + r * Math.SQRT1_2 })))
    for (const [name, origin] of Object.entries(origins)) {
      await mapFollowed(dm)
      const [spot] = await onScreen(dm, [{ x: origin.x + 60, y: origin.y + 60 }])
      await dm.mouse.click(spot.x, spot.y)
      await expect(box).toBeVisible()
      await mapFollowed(dm)
      await expect.poll(async () => (await across(dm, origin)).some((p) => is(p, C.selection)), `${name} in the selection colour`).toBe(true)
      await shoot(`selected-${name}`)
      const row = await across(dm, origin)
      const own = row.map((p) => is(p, C.selection))
      const [first, last] = [own.indexOf(true), own.lastIndexOf(true)]
      const darkIn = (from: number, to: number) => row.slice(Math.max(0, from), to).some(dark)
      expect(last - first, `${name}: no wider than a line`).toBeLessThan(12)
      expect(darkIn(first - 5, first), `${name}: dark inside it`).toBe(true)
      expect(darkIn(last + 1, last + 6), `${name}: dark outside it`).toBe(true)
      expect((await across(player, origin)).some((p) => is(p, C.selection)), `${name}: players see no selection`).toBe(false)
      await dm.keyboard.press('Escape')
      await expect(box).toBeHidden()
      await mapFollowed(dm)
      await expect.poll(async () => (await across(dm, origin)).some((p) => is(p, C.selection))).toBe(false)
    }
  }))

test('a Token in an Effect Marker looks just as it does without one, on both screens, and the name is white with a black edge straight on the marker (#429)', () =>
  withApp(async (app, dm) => {
    const { player, sentArrived, screens, place, at, shoot } = await arena(app, dm)
    const goblin = { id: 'goblin', name: 'Goblin', size: 'medium', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
    // One at the marker's strong edge, one in its clear middle.
    const tokens = [{ x: 385, y: 455 }, { x: 525, y: 455 }]
    for (const p of tokens) await dispatch(dm, { type: 'addToken', statBlock: goblin, at: p })
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(() => player.evaluate(() => window.__playerModel?.tokens.length)).toBe(2)
    await sentArrived()
    await dm.keyboard.press('Escape')
    await dm.mouse.move(0, 0)
    await mapFollowed(dm)
    const disc = tokens.flatMap(({ x, y }) => Array.from({ length: 13 * 13 }, (_, i) => ({ x: x - 30 + (i % 13) * 5, y: y - 30 + Math.floor(i / 13) * 5 })).filter((p) => Math.hypot(p.x - x, p.y - y) < 30))
    const bare = [await at(dm, disc), await at(player, disc)]
    expect(new Set(bare[0].map(String)).size).toBeGreaterThan(10)
    await place({ kind: 'sphere', origin: { x: 490, y: 385 }, sizeFt: 10, colour: BLUE, label: 'Silence' })
    for (const [i, [screen, page]] of screens.entries()) {
      await expect.poll(async () => is((await at(page, [{ x: 630, y: 385 }]))[0], BLUE, 40), screen).toBe(true)
      // The same but for rounding.
      const apart = (await at(page, disc)).map((p, j) => Math.max(...p.map((v, c) => Math.abs(v - bare[i][j][c]))))
      expect(Math.max(...apart), `the Tokens, ${screen}`).toBeLessThan(3)
      // The name, 70 px above the Origin: white letters edged in black, and just above them the marker's own fill.
      const name = await at(page, Array.from({ length: 160 }, (_, i) => ({ x: 450 + i / 2, y: 317 })))
      expect(name.filter((p) => Math.min(...p) > 230).length, `white letters, ${screen}`).toBeGreaterThan(8)
      expect(name.filter((p) => Math.max(...p) < 40).length, `a black edge, ${screen}`).toBeGreaterThan(8)
      const [above, middle] = await at(page, [{ x: 490, y: 296 }, { x: 490, y: 360 }])
      expect(is(above, `#${middle.map((v) => v.toString(16).padStart(2, '0')).join('')}`, 4), `no box round it, ${screen}`).toBe(true)
    }
    await shoot('over-token')
  }))

const ogre = { id: 'ogre', name: 'Ogre', size: 'large', ac: 11, hp: 50, speed: '40 ft.', abilities: { str: 19, dex: 8, con: 16, int: 5, wis: 7, cha: 7 } } as const

test('the HP ring of a Token in an Effect Marker looks just as it does without one, full or hurt, and the marker goes on round it (#429)', () =>
  withApp(async (app, dm) => {
    const { place, at, shoot } = await arena(app, dm)
    // One across the marker's strong edge, one in its clear middle, which has lost most of its HP.
    const tokens = [{ x: 350, y: 350 }, { x: 560, y: 350 }]
    const ids: string[] = []
    for (const p of tokens) ids.push(await dispatch(dm, { type: 'addToken', statBlock: ogre, at: p }))
    await dispatch(dm, { type: 'setHp', tokenId: ids[1], hp: { current: 14 } })
    await dm.keyboard.press('Escape')
    await dm.mouse.move(0, 0)
    await mapFollowed(dm)
    const round = ({ x, y }: Point, r: number) => Array.from({ length: 72 }, (_, i) => ({ x: x + r * Math.cos((i * Math.PI) / 36), y: y + r * Math.sin((i * Math.PI) / 36) }))
    // A Large Token is 70 Map pixels from its middle to its edge; its HP ring is some 8 wide, 8.4 further out.
    const rings = tokens.map((t) => round(t, 78.4))
    const bare = [await at(dm, rings[0]), await at(dm, rings[1])]
    expect(bare[0].filter((p) => is(p, '#3ccf5a', 6)).length, 'a full green ring').toBeGreaterThan(68)
    expect(bare[1].filter((p) => is(p, '#f0a020', 6)).length, 'an amber part').toBeGreaterThan(15)
    await place({ kind: 'sphere', origin: tokens[1], sizeFt: 15, colour: BLUE, label: '' })
    await expect.poll(async () => is((await at(dm, [{ x: 770, y: 350 }]))[0], BLUE, 40)).toBe(true)
    await shoot('hp-ring')
    for (const [i, ring] of rings.entries()) {
      // The same but for rounding.
      const apart = (await at(dm, ring)).map((p, j) => Math.max(...p.map((v, c) => Math.abs(v - bare[i][j][c]))))
      expect.soft(Math.max(...apart), `the HP ring of Token ${i + 1}`).toBeLessThan(6)
    }
    // Only the ring is clear of the marker: right outside it the marker still tints the Map.
    for (const p of await at(dm, round(tokens[1], 90))) expect(strength(p, BLUE)).toBeGreaterThan(0.15)
  }))

/** Large Tokens in Combat, each Concentrating and with four Conditions; it is the first one's turn. Their Concentration rings stand still, to compare. */
async function fight(dm: Page, player: Page, sentArrived: () => Promise<void>, tokens: { at: Point; hidden?: boolean }[]) {
  for (const page of [dm, player]) await page.evaluate(() => void (window.__tokenLayer!.tick = () => {}))
  const ids: string[] = []
  for (const { at, hidden } of tokens) {
    const tokenId = await dispatch(dm, { type: 'addToken', statBlock: ogre, at, offGrid: true })
    ids.push(tokenId)
    if (hidden) await dispatch(dm, { type: 'updateToken', tokenId, changes: { hiddenFromPlayers: true } })
  }
  await dispatch(dm, { type: 'startCombat', tokenIds: ids, initiatives: Object.fromEntries(ids.map((id, i) => [id, 20 - i])) })
  for (const combatantId of await combatantsOf(dm, ids)) {
    await dispatch(dm, { type: 'setConcentration', combatantId })
    for (const condition of ['restrained', 'prone', 'poisoned'] as const) await dispatch(dm, { type: 'addCondition', combatantId, condition, ends: { combatantId, at: 'end', rounds: 8 } })
    await dispatch(dm, { type: 'addCondition', combatantId, custom: { name: 'Hexed' } })
  }
  await dm.getByRole('button', { name: /^Send/ }).click()
  await dm.keyboard.press('Escape')
  await dm.mouse.move(0, 0)
  await mapFollowed(dm)
  const marked = (page: Page) => page.evaluate(() => window.__tokenLayer!.inspect()).then(({ icons, rings }) => [icons.filter((i) => i.length === 4).length, rings.length])
  await expect.poll(() => marked(dm)).toEqual([tokens.length, tokens.length])
  const shown = tokens.filter((t) => !t.hidden && t.at.x < 750).length
  await expect.poll(() => marked(player)).toEqual([shown, shown])
  await sentArrived()
}

/** A screen's pixels within `reach` Map pixels of a point, read by Map pixels from it. */
async function near(page: Page, dm: Page, centre: Point, reach: number) {
  const [c, right, down] = await onScreen(page, [centre, { x: centre.x + 100, y: centre.y }, { x: centre.x, y: centre.y + 100 }])
  const [ux, uy] = [{ x: (right.x - c.x) / 100, y: (right.y - c.y) / 100 }, { x: (down.x - c.x) / 100, y: (down.y - c.y) / 100 }]
  const px = Math.hypot(ux.x, ux.y)
  const { at, where } = await pictureRound(page, dm, c, reach * px)
  /** Where a page pixel is, in Map pixels. */
  const onMap = (x: number, y: number): Point => {
    const [dx, dy] = [x + 0.5 - c.x, y + 0.5 - c.y]
    return { x: centre.x + (dx * ux.x + dy * ux.y) / px ** 2, y: centre.y + (dx * uy.x + dy * uy.y) / px ** 2 }
  }
  const points = where((_, x, y) => Math.hypot(x + 0.5 - c.x, y + 0.5 - c.y) < (reach - 3) * px)
  return { at: ({ x, y }: Point) => at(x, y), points, onMap }
}
const apart = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i])))
const isMap = (pixel: number[]) => apart(pixel, PALE) <= 2
/** The pixels well inside one colour of what is drawn on the Map: there an edge's smoothing plays no part. */
const inMarks = ({ at, points }: Awaited<ReturnType<typeof near>>) =>
  points.filter((p) => !isMap(at(p)) && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => apart(at(p), at({ x: p.x + dx, y: p.y + dy })) <= 2))

test('the turn ring, Concentration ring and Condition Icons of a Token in an Effect Marker look just as they do without one, on both screens, and the marker goes on round them (#429)', () =>
  withApp(async (app, dm) => {
    const { player, sentArrived, screens, place, at, shoot } = await arena(app, dm)
    // Turned a quarter, so the icons stand elsewhere round the Token on the table than on the DM View.
    await dispatch(dm, { type: 'rotateTableViewRect', rotation: 90 })
    await dispatch(dm, { type: 'fitTableViewRectToMap' })
    // One in the marker's clear middle, one across its strong edge.
    const tokens = [{ x: 420, y: 350 }, { x: 700, y: 350 }]
    await fight(dm, player, sentArrived, tokens.map((at) => ({ at })))
    // The cosine: the sine is this close to 1 while the table still has a third of a pixel to turn.
    await expect.poll(() => player.evaluate(() => {
      const { a, b } = window.__tokenLayer!.view.worldTransform
      return a / Math.hypot(a, b)
    })).toBeCloseTo(0, 5)
    const bare = new Map<Page, Awaited<ReturnType<typeof near>>[]>()
    for (const [screen, page] of screens) {
      const seen = [await near(page, dm, tokens[0], 145), await near(page, dm, tokens[1], 145)]
      bare.set(page, seen)
      const all = inMarks(seen[0]).map(seen[0].at)
      // The turn ring, the Concentration ring, an icon's border and ground, a Custom Condition's ground and a badge.
      // A badge is 8 px across on the table, nearly all of it its number and its edge, so few of its pixels are well inside.
      for (const colour of ['#f9e2af', '#24489a', '#ffffff', '#1e1e2e', '#574a78', '#f4f1ea']) expect(all.filter((p) => is(p, colour, 3)).length, `${colour} on the ${screen}`).toBeGreaterThan(colour === '#f4f1ea' ? 4 : 8)
    }
    await place({ kind: 'sphere', origin: tokens[0], sizeFt: 20, colour: BLUE, label: '' })
    for (const [screen, page] of screens) {
      await expect.poll(async () => is((await at(page, [{ x: 420 - 280, y: 350 }]))[0], BLUE, 60), screen).toBe(true)
      for (const [i, was] of bare.get(page)!.entries()) {
        const now = await near(page, dm, tokens[i], 145)
        const tinted = inMarks(was).filter((p) => apart(now.at(p), was.at(p)) > 6)
        expect.soft(tinted.length, `tinted marks of Token ${i + 1} on the ${screen}`).toBe(0)
        // Only the marks are clear of it: the Map a few pixels from them is still tinted.
        const around = [-3, 0, 3].flatMap((dx) => [-3, 0, 3].map((dy) => [dx, dy]))
        const open = was.points.filter((p) => {
          const { x, y } = was.onMap(p.x, p.y)
          return Math.hypot(x - tokens[0].x, y - tokens[0].y) < 274 && around.every(([dx, dy]) => isMap(was.at({ x: p.x + dx, y: p.y + dy })))
        })
        expect(open.length).toBeGreaterThan(500)
        expect(open.filter((p) => strength(now.at(p), BLUE) < 0.15).length, `the Map without the marker round Token ${i + 1} on the ${screen}`).toBe(0)
      }
    }
    await shoot('marks-in-marker')
  }))

test('an Effect Marker gives away no marks of a Token that is hidden or under Fog, nor of the part of one under Fog (#429)', () =>
  withApp(async (app, dm) => {
    const { player, sentArrived, place, at, shoot } = await arena(app, dm, 700)
    const [fogged, across, hidden] = [{ x: 950, y: 400 }, { x: 700, y: 490 }, { x: 500, y: 250 }]
    // It covers all three. Fog is a bluish grey, so red over it is the marker's.
    const RED = '#ff2020'
    const middle = { x: 700, y: 315 }
    const marker = await place({ kind: 'sphere', origin: middle, sizeFt: 30, colour: RED, label: '' })
    await expect.poll(async () => is((await at(player, [{ x: 700 - 420, y: 315 }]))[0], RED, 60)).toBe(true)
    const before = await near(player, dm, hidden, 130)
    await fight(dm, player, sentArrived, [{ at: fogged }, { at: across }, { at: hidden, hidden: true }])
    await shoot('marks-under-fog')

    const after = await near(player, dm, hidden, 130)
    expect(after.points.filter((p) => apart(after.at(p), before.at(p)) > 3).length, 'signs of the hidden Token').toBe(0)
    // The one players see a part of has its marks there, and none past the edge of the Fog.
    const part = await near(player, dm, across, 145)
    expect(inMarks(part).filter((p) => is(part.at(p), '#24489a', 6)).length, 'its Concentration ring').toBeGreaterThan(50)
    for (const [name, seen] of [['fogged', await near(player, dm, fogged, 145)], ['partly fogged', part]] as const) {
      const under = seen.points.filter((p) => {
        const { x, y } = seen.onMap(p.x, p.y)
        return x > 708 && y < 625 && Math.hypot(x - middle.x, y - middle.y) < 410
      })
      expect(under.length).toBeGreaterThan(5000)
      expect(under.filter((p) => seen.at(p)[0] - seen.at(p)[1] < 25).length, `Fog without the marker over the ${name} Token`).toBe(0)
    }

    // On the DM View too it lies over a Token under Fog, marks and all, but not over the marks of the hidden one in the open.
    const [overFogged, overHidden] = [await near(dm, dm, fogged, 140), await near(dm, dm, hidden, 130)]
    await dispatch(dm, { type: 'removeEffectMarker', markerId: marker })
    await expect.poll(async () => isMap((await at(dm, [{ x: 420, y: 400 }]))[0])).toBe(true)
    const [bareFogged, bareHidden] = [await near(dm, dm, fogged, 140), await near(dm, dm, hidden, 130)]
    expect(bareFogged.points.filter((p) => apart(bareFogged.at(p), overFogged.at(p)) < 6).length, 'the fogged Token without the marker on the DM View').toBe(0)
    expect(inMarks(bareHidden).filter((p) => apart(bareHidden.at(p), overHidden.at(p)) > 6).length, 'tinted marks of the hidden Token on the DM View').toBe(0)
  }))

test('the rings round a Token are whole: nothing under them shows where a circle starts and ends (#377)', () =>
  withApp(async (app, dm) => {
    const { player, sentArrived } = await arena(app, dm)
    const tokens = [160, 420, 680].flatMap((x) => [{ x: x + 0.3, y: 160.6 }, { x, y: 460 }])
    await fight(dm, player, sentArrived, tokens.map((at) => ({ at })))
    // Out from the middle of a Large Token on the DM View, well inside each ring's own colour (see `markRings`).
    const rings = [
      { label: 'hpRing', from: 77, to: 80, colour: '#3ccf5a', of: tokens },
      { label: 'concentrating', from: 88, to: 101, colour: '#24489a', of: tokens },
      { label: 'turn', from: 112, to: 116, colour: '#f9e2af', of: tokens.slice(0, 1) },
    ]
    // Each ring by itself, as graphics cards then show a gap most often, and turned, which brings its start to other pixels.
    for (const { label, from, to, colour, of } of rings)
      for (const turn of [0, 0.225, 0.236, 0.247, 0.258, 0.269]) {
        await dm.evaluate(([label, turn]) => {
          for (const token of window.__tokenLayer!.view.children)
            for (const part of token.children) {
              part.visible = part.label === label
              if (part.visible) part.rotation = turn as number
            }
        }, [label, turn])
        for (const [i, token] of of.entries()) {
          const seen = await near(dm, dm, token, 125)
          const start = seen.points.filter((p) => {
            const m = seen.onMap(p.x, p.y)
            const [r, angle] = [Math.hypot(m.x - token.x, m.y - token.y), Math.atan2(m.y - token.y, m.x - token.x) - turn]
            return r > from && r < to && Math.abs(angle) < 0.1
          })
          expect(start.length, `${label} of Token ${i + 1}`).toBeGreaterThan(20)
          expect.soft(start.map(seen.at).filter((p) => !is(p, colour, 6)), `${label} of Token ${i + 1} turned ${turn}`).toEqual([])
        }
      }
  }))

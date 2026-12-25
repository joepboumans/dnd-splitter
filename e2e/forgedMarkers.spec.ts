// The Forged look of Effect Markers (#429): strongest at the edge and fading inward, with a plain edge line or a Marker
// Texture, and an edge line in the selection colour with a dark edge once selected. On a light Map, where lines are hard to see.
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import type { Command, EffectMarkerInput, Point } from '../src/core/types'
import { mapFollowed, openNarrowCombatTracker, pickTheme, resizeDm, showTableViewWindow, windowFor, withApp } from './electronApp'
import { onScreen, pixelsAt } from './pixels'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS
const PALE: [number, number, number] = [236, 226, 200]
const SQUARE = 70
const BLUE = '#2040c0'
/** The colour of fire damage, and Default's for the selection and a marker nobody coloured. */
const C = { fire: '#e8452c', selection: '#cba6f7', marker: '#fab387' }

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const is = (pixel: number[], hex: string, by = 24) => rgb(hex).every((v, i) => Math.abs(v - pixel[i]) <= by)

const dispatch = (dm: Page, command: Command) =>
  dm.evaluate(async (command) => {
    const r = await window.dndSplitter.dispatch(command)
    if (!r.ok) throw new Error(r.error)
    return r.result.createdId!
  }, command)

/** A Map of 16 x 9 Squares, all revealed and Sent, on both screens. */
async function arena(app: ElectronApplication, dm: Page, map = PALE) {
  await resizeDm(app, dm, 1500, 900)
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  await openNarrowCombatTracker(dm)
  await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' }), [...solidPng(1120, 630, map)])
  await dispatch(dm, { type: 'setCalibration', calibration: { pixelsPerSquare: SQUARE, offsetX: 0, offsetY: 0 } })
  for (const screen of ['dm', 'player'] as const) await dispatch(dm, { type: 'setGridOverlay', screen, visible: false })
  const area = await dispatch(dm, { type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 1120, y: 630 } }] })
  await dispatch(dm, { type: 'setRevealed', areaIds: [area], revealed: true })
  await dispatch(dm, { type: 'fitTableViewRectToMap' })
  await showTableViewWindow(dm)
  const player = await windowFor(app, 'player.html')
  await dm.getByRole('button', { name: /^Send/ }).click()
  await expect.poll(() => player.evaluate(() => window.__playerModel?.map?.width)).toBe(1120)
  await mapFollowed(dm)
  return {
    player,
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
          // Grown to its full size, and clear in the middle.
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
      const dark = (from: number, to: number) => row.slice(Math.max(0, from), to).some((p) => Math.max(...p) < 130)
      expect(last - first, `${name}: no wider than a line`).toBeLessThan(12)
      expect(dark(first - 5, first), `${name}: dark inside it`).toBe(true)
      expect(dark(last + 1, last + 6), `${name}: dark outside it`).toBe(true)
      expect((await across(player, origin)).some((p) => is(p, C.selection)), `${name}: players see no selection`).toBe(false)
      await dm.keyboard.press('Escape')
      await expect(box).toBeHidden()
      await mapFollowed(dm)
      await expect.poll(async () => (await across(dm, origin)).some((p) => is(p, C.selection))).toBe(false)
    }
  }))

test('a Token in an Effect Marker looks just as it does without one, on both screens, and the name is white with a black edge straight on the marker (#429)', () =>
  withApp(async (app, dm) => {
    const { player, screens, place, at, shoot } = await arena(app, dm)
    const goblin = { id: 'goblin', name: 'Goblin', size: 'medium', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
    // One at the marker's strong edge, one in its clear middle.
    const tokens = [{ x: 385, y: 455 }, { x: 525, y: 455 }]
    for (const p of tokens) await dispatch(dm, { type: 'addToken', statBlock: goblin, at: p })
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(() => player.evaluate(() => window.__playerModel?.tokens.length)).toBe(2)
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

test('the HP ring of a Token in an Effect Marker looks just as it does without one, full or hurt, and the marker goes on round it (#429)', () =>
  withApp(async (app, dm) => {
    const { place, at, shoot } = await arena(app, dm)
    const ogre = { id: 'ogre', name: 'Ogre', size: 'large', ac: 11, hp: 50, speed: '40 ft.', abilities: { str: 19, dex: 8, con: 16, int: 5, wis: 7, cha: 7 } } as const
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

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import type { FiveECondition } from '../src/core/conditions'
import type { Command, Point } from '../src/core/types'
import { mapFollowed, pickEffectMarkerTool, pickTheme, settled, withApp } from './electronApp'
import { combatantIds, drawArt, drawSheets, MAPS, openWindows, px, type Sheet, SIZES, slug, SQUARE } from './pictures'
import { dispatch as dispatchFrom, onScreen } from './pixels'

/**
 * Not a test of behaviour: pictures of everything drawn on the Map (#430), for the DM to judge by eye. Three scenes, on a
 * light and a dark Map, on both screens, in every ready-made Theme, at both sizes; then contact sheets of them:
 *
 *   E2E_SHOTS=<folder> npm run test:e2e:hidden -- e2e/forgedMapPictures.spec.ts
 *
 * Look at `<folder>/sheets` first; the pictures themselves are in `<folder>/1280x800` and `<folder>/1920x1080`. The second
 * size needs a screen at least that big. Nothing in it is left to chance or to the clock, so a second run over the same
 * code gives the same pictures, but for the graphics card rounding some pixels by a shade. Without `E2E_SHOTS` it is skipped.
 */
const shots = process.env.E2E_SHOTS

const THEMES = ['Default', 'Dark', 'Light', 'Parchment', 'High contrast']
/** How long after its start the Ping is pictured, in ms: its rings are apart, and still clear. */
const PING_AT = 650

interface Placed {
  name: string
  size: 'tiny' | 'small' | 'medium' | 'large' | 'huge' | 'gargantuan'
  at: Point
  image?: boolean
  colour?: string
  /** Of 100. */
  hp?: number
  concentrating?: boolean
  conditions?: number
  hidden?: boolean
}

const CONDITIONS: FiveECondition[] = ['restrained', 'prone', 'poisoned', 'blinded', 'grappled', 'charmed', 'deafened', 'frightened', 'stunned']

interface Stage {
  app: ElectronApplication
  dm: Page
  player: Page
  dispatch: (command: Command) => Promise<string>
  /** Puts Tokens on the Map, in Combat in their order: the first has the turn. Returns their ids. */
  tokens: (all: Placed[]) => Promise<string[]>
  area: (name: string, from: Point, to: Point, how?: { revealed?: boolean; inverse?: boolean }) => Promise<void>
  /** Clicks a Map point. */
  click: (at: Point) => Promise<void>
}

interface Scene {
  build: (s: Stage) => Promise<void>
  /** What is drawn after the Theme is picked, as picking one ends a drag; returns how to stop it. */
  live?: (s: Stage) => Promise<() => Promise<void>>
  /** Parts of the picture also saved on their own: a middle and how far each side of it reaches, in Squares. */
  closeUps: Record<string, { at: Point; reach: [number, number]; screens: ('dm' | 'table')[] }>
}

const SCENES: Record<string, Scene> = {
  /** Every Token size, with and without an image, with every mark; the turn on a Token whose icons meet the points of its ring. */
  tokens: {
    build: async ({ tokens, area, dispatch, click, dm }) => {
      await area('Hall', px(1.2, 1.2), px(20.8, 10.8), { revealed: true })
      await area('Crypt', px(2, 11.2), px(8, 13.2))
      const selected = px(3.5, 9.5)
      await tokens([
        { name: 'Ogre', size: 'large', at: px(14.2, 4), colour: '#a0522d', hp: 80, conditions: 9 },
        { name: 'Dragon', size: 'gargantuan', at: px(4.6, 4.7), hp: 45, concentrating: true, conditions: 3 },
        { name: 'Giant', size: 'huge', at: px(10, 4), image: true, colour: '#3a6ea5', hp: 15, conditions: 5 },
        { name: 'Troll', size: 'large', at: px(18.2, 4), image: true, hp: 40, concentrating: true },
        { name: 'Bandit', size: 'medium', at: selected, hp: 60, conditions: 4 },
        { name: 'Knight', size: 'medium', at: px(6.5, 9.5), image: true, colour: '#5b8c3a' },
        { name: 'Scout', size: 'medium', at: px(9, 9.5), image: true, hp: 0 },
        { name: 'Veteran', size: 'medium', at: px(11.5, 9.5), hp: 0 },
        { name: 'Goblin', size: 'small', at: px(14, 9.5), colour: '#5b8c3a', hp: 30, conditions: 1 },
        { name: 'Rat', size: 'tiny', at: px(16.2, 9.3) },
        { name: 'Imp', size: 'tiny', at: px(17, 9.7), image: true, hp: 40 },
        { name: 'Lurker', size: 'medium', at: px(19, 9.5), hidden: true },
      ])
      await dispatch({ type: 'addNotePin', path: 'The Ruined Hall.md', ...px(11, 12) })
      await dispatch({ type: 'addNotePin', path: 'Bob.md', ...px(16, 12) })
      await dispatch({ type: 'send' })
      // Room for the Detail window beside the Map, also on the small screen.
      await dm.keyboard.press('t')
      await expect(dm.getByRole('complementary', { name: 'Combat Tracker' })).toBeHidden()
      await click(selected)
      await expect(dm.getByRole('region', { name: 'Detail window' })).toContainText('Bandit 1')
    },
    closeUps: {
      'turn-ring': { at: px(14.2, 4), reach: [2.2, 2.2], screens: ['dm', 'table'] },
      'selected-token': { at: px(3.5, 9.5), reach: [1.5, 1.5], screens: ['dm'] },
    },
  },
  /** All four shapes of Effect Marker, plain and with a Marker Texture, over Tokens and over Fog; one selected, one hidden from players. */
  markers: {
    build: async ({ tokens, area, dispatch, click, dm }) => {
      await area('All but the vault', px(10.6, 8), px(20.8, 12), { revealed: true, inverse: true })
      await tokens([
        { name: 'Ogre', size: 'large', at: px(19.2, 5.3), hp: 80 },
        { name: 'Bandit', size: 'medium', at: px(3.5, 10.5), hp: 40 },
        { name: 'Knight', size: 'medium', at: px(5.5, 4.5), image: true, colour: '#5b8c3a' },
        { name: 'Scout', size: 'medium', at: px(9.4, 10.7), image: true, hp: 15 },
      ])
      const shapes = [
        { kind: 'sphere', at: 4, sizeFt: 10, plain: 'Silence', textured: 'Fireball', damageType: 'fire' },
        { kind: 'cone', at: 7, sizeFt: 15, plain: 'Breath', textured: 'Cone of Cold', damageType: 'cold', colour: '#285ac8' },
        { kind: 'line', at: 11, sizeFt: 20, plain: 'Gust', textured: 'Lightning', damageType: 'lightning' },
        { kind: 'cube', at: 16.5, sizeFt: 15, plain: 'Web', textured: 'Cloudkill', damageType: 'poison' },
      ] as const
      for (const { kind, at, sizeFt, plain, textured, damageType, ...own } of shapes) {
        await dispatch({ type: 'addEffectMarker', marker: { kind, origin: px(at, 4), offGrid: true, sizeFt, label: plain, ...own } })
        await dispatch({ type: 'addEffectMarker', marker: { kind, origin: px(at, 9.8), offGrid: true, sizeFt, label: textured, damageType } })
      }
      await dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: px(13, 6.5), offGrid: true, sizeFt: 5, label: 'Trap', hiddenFromPlayers: true } })
      await dispatch({ type: 'send' })
      await click(px(5, 9.2))
      await expect(dm.getByRole('region', { name: 'Selected Effect Marker' })).toBeVisible()
    },
    closeUps: {
      'selected-marker': { at: px(4, 9.8), reach: [2.6, 2.6], screens: ['dm', 'table'] },
      'default-marker': { at: px(18.2, 4.4), reach: [2.6, 2.6], screens: ['dm', 'table'] },
    },
  },
  /** The lines: Areas with an Inverse one, a Path, the placer, a Ping, the Ruler, Note Pins and the zoomed Table View rectangle. */
  lines: {
    build: async ({ tokens, area, dispatch }) => {
      await area('All but the cellar', px(2, 3), px(7, 7), { inverse: true })
      await area('Hall', px(9, 2), px(20.5, 7.5), { revealed: true })
      // Half of the placer lies in it, the other half on Fog.
      await area('Yard', px(10, 8.3), px(12.7, 12.7), { revealed: true })
      const [, , runner] = await tokens([
        { name: 'Bandit', size: 'medium', at: px(11.5, 4.5), hp: 60, conditions: 5 },
        { name: 'Ogre', size: 'large', at: px(4, 5), hp: 80 },
        { name: 'Scout', size: 'medium', at: px(14.5, 6.5), image: true },
      ])
      await dispatch({ type: 'addNotePin', path: 'The Ruined Hall.md', ...px(4.5, 9.5) })
      await dispatch({ type: 'addNotePin', path: 'Bob.md', ...px(17, 11.5) })
      await dispatch({ type: 'zoomTableViewRect', zoom: 0.95 })
      await dispatch({ type: 'centreTableViewRect', centre: px(11, 7) })
      await dispatch({ type: 'send' })
      await dispatch({ type: 'moveTokenAlongPath', tokenId: runner, waypoints: [px(14.5, 3.5), px(18.5, 3.5)] })
    },
    live: async ({ dm, player, dispatch }) => {
      await pickEffectMarkerTool(dm, 'Cube')
      await mapFollowed(dm)
      const [from, to] = await onScreen(dm, [px(8.5, 10.5), px(11.5, 10.5)])
      await dm.mouse.move(from.x, from.y)
      await dm.mouse.down()
      await dm.mouse.move(to.x, to.y, { steps: 3 })
      await expect.poll(() => player.evaluate(() => window.__playerModel!.effectMarkers.length)).toBe(1)
      // Set for each Theme: the Esc after the one before took it off.
      const mapId = await dm.evaluate(() => new Promise<string>((done) => {
        const stop = window.dndSplitter.onDmModel((m) => (stop(), done(m.map!.id)))
        window.dndSplitter.ready()
      }))
      await dispatch({ type: 'setRuler', mapId, ruler: { a: px(13, 9), b: px(19, 9) } })
      await expect.poll(() => player.evaluate(() => window.__playerModel!.ruler?.feet)).toBe(30)
      await dispatch({ type: 'ping', target: { point: px(17.5, 5.8) } })
      return async () => {
        await dm.keyboard.press('Escape')
        await dm.mouse.up()
        await dm.keyboard.press('Escape')
        await expect(dm.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Select', exact: true })).toHaveAttribute('aria-pressed', 'true')
      }
    },
    closeUps: {
      'inverse-area': { at: px(4.5, 5), reach: [3.2, 2.7], screens: ['dm'] },
      placer: { at: px(10, 10.5), reach: [2.4, 2.1], screens: ['dm', 'table'] },
      'zoomed-rectangle': { at: px(11, 6.8), reach: [10.9, 6.5], screens: ['dm'] },
      ping: { at: px(17.5, 5.8), reach: [2, 1.7], screens: ['dm', 'table'] },
    },
  },
}

/** Sets up the Project of one picture, with nothing on its Map, and both windows at the picture's size. */
async function openStage(app: ElectronApplication, dm: Page, notes: string, map: (typeof MAPS)[number], width: number, height: number): Promise<Stage> {
  const art = await drawArt(dm, map)
  const player = await openWindows(app, dm, art.map, width, height)
  const dispatch = (command: Command) => dispatchFrom(dm, command)
  await dispatch({ type: 'setNotesFolder', path: notes })

  return {
    app,
    dm,
    player,
    dispatch,
    tokens: async (all) => {
      const ids: string[] = []
      for (const { name, size, at, image, colour } of all)
        ids.push(
          await dm.evaluate(
            async ({ name, size, at, image, colour }) => {
              const statBlock = { id: name.toLowerCase(), name, size, ac: 13, hp: 100, speed: '30 ft.', abilities: { str: 14, dex: 12, con: 13, int: 10, wis: 10, cha: 10 }, ...(colour && { colour }) }
              const r = await window.dndSplitter.dispatch({ type: 'addToken', statBlock, at, offGrid: true, ...(image && { tokenImage: new Uint8Array(image) }) })
              if (!r.ok) throw new Error(r.error)
              return r.result.createdId!
            },
            { name, size, at, colour, image: image ? art.face : null },
          ),
        )
      // The initiatives are given, so nothing is rolled.
      await dispatch({ type: 'startCombat', tokenIds: ids, initiatives: Object.fromEntries(ids.map((id, i) => [id, 30 - i])) })
      const combatants = await combatantIds(dm)
      for (const [i, { hp = 100, concentrating, conditions = 0, hidden, name }] of all.entries()) {
        const [tokenId, combatantId] = [ids[i], combatants[ids[i]]]
        if (hp < 100) await dispatch({ type: 'setHp', tokenId, hp: { current: hp } })
        if (concentrating) await dispatch({ type: 'setConcentration', combatantId })
        if (hidden) await dispatch({ type: 'updateToken', tokenId, changes: { hiddenFromPlayers: true } })
        // A Custom Condition on the Goblin; every other icon has its turns left.
        if (name === 'Goblin') await dispatch({ type: 'addCondition', combatantId, custom: { name: 'Hexed' } })
        else for (const [k, condition] of CONDITIONS.slice(0, conditions).entries()) await dispatch({ type: 'addCondition', combatantId, condition, ...(k % 2 === 0 && { ends: { combatantId, at: 'end' as const, rounds: k + 2 } }) })
      }
      return ids
    },
    area: async (name, from, to, { revealed = false, inverse = false } = {}) => {
      const points = [from, { x: to.x, y: from.y }, to, { x: from.x, y: to.y }].map((p) => ({ ...p, offGrid: true }))
      const id = await dispatch({ type: 'addArea', name, shapes: [{ kind: 'polygon', points }], inverse })
      if (revealed) await dispatch({ type: 'setRevealed', areaIds: [id], revealed: true })
    },
    click: async (at) => {
      await mapFollowed(dm)
      const [p] = await onScreen(dm, [at])
      await dm.mouse.click(p.x, p.y)
      await dm.mouse.move(1, 1)
      await mapFollowed(dm)
    },
  }
}

/** Stops everything that moves by itself on a screen, each at the same moment of its movement every time; with `null` its clocks run again. */
const holdStill = (page: Page, now: number | null) =>
  page.evaluate(async (now) => {
    const w = window as unknown as { __clocks?: { date: () => number; performance: () => number } }
    w.__clocks ??= { date: Date.now, performance: performance.now.bind(performance) }
    Date.now = now === null ? w.__clocks.date : () => now
    // Marker Textures.
    performance.now = now === null ? w.__clocks.performance : () => 10_000
    if (now !== null) {
      // The Concentration rings.
      const layer = window.__tokenLayer!
      const ring = layer.inspect().rings[0]?.rotation
      if (ring !== undefined) {
        delete (layer as { tick?: unknown }).tick
        layer.tick(((0.4 - ring) / (2 * Math.PI)) * 20_000)
        layer.tick = () => {}
      }
    }
    // The mist of the placer and the Fog: its time is set just before each frame is drawn.
    type Uniforms = Record<string, { uniforms: { uTime: number } } | undefined>
    type Part = { children: Part[]; onRender: (() => void) | null; shader?: { resources?: Uniforms }; filters?: { resources?: Uniforms }[] }
    const visit = (part: Part) => {
      const mists = [part.shader, ...(part.filters ?? [])].flatMap((drawn) => [drawn?.resources?.placerUniforms, drawn?.resources?.mistUniforms]).flatMap((group) => (group ? [group.uniforms] : []))
      if (mists.length) part.onRender = now === null ? null : () => mists.forEach((mist) => (mist.uTime = 5))
      part.children.forEach(visit)
    }
    visit(window.__tokenLayer!.view.parent as unknown as Part)
    for (let i = 0; i < 4; i++) await new Promise((done) => requestAnimationFrame(done))
  }, now)

for (const [width, height] of SIZES)
  for (const map of MAPS)
    for (const [scene, { build, live, closeUps }] of Object.entries(SCENES))
      test(`Forged Map pictures at ${width}x${height}: ${scene} on a ${map} Map`, async () => {
        test.skip(!shots, 'needs E2E_SHOTS')
        test.setTimeout(170_000)
        const folder = join(shots!, `${width}x${height}`)
        const details = join(folder, 'close-ups')
        mkdirSync(details, { recursive: true })
        const notes = mkdtempSync(join(tmpdir(), 'dnd-splitter-forged-map-'))
        writeFileSync(join(notes, 'The Ruined Hall.md'), '# The Ruined Hall\n')
        writeFileSync(join(notes, 'Bob.md'), '# Bob\n')
        try {
          await withApp(async (app, dm) => {
            const stage = await openStage(app, dm, notes, map, width, height)
            const { player } = stage
            await build(stage)
            // Effect Markers grow and the Table View rectangle glides into place, and images and textures arrive.
            await player.waitForTimeout(2500)
            for (const theme of THEMES) {
              await pickTheme(dm, theme)
              await dm.mouse.move(1, 1)
              const stop = await live?.(stage)
              if (live) await player.waitForTimeout(PING_AT)
              const now = await player.evaluate(() => window.__playerModel!.pings[0]?.startedAt)
              for (const page of [dm, player]) {
                await settled(page)
                await holdStill(page, now ? now + PING_AT : await page.evaluate(() => Date.now()))
              }
              for (const [screen, page] of [['dm', dm], ['table', player]] as const) {
                const name = `${scene}-${map}-${slug(theme)}-${screen}`
                await page.screenshot({ path: join(folder, `${name}.png`) })
                for (const [part, { at, reach: [across, down], screens }] of Object.entries(closeUps)) {
                  if (!screens.includes(screen)) continue
                  const [a, b] = await onScreen(page, [{ x: at.x - across * SQUARE, y: at.y - down * SQUARE }, { x: at.x + across * SQUARE, y: at.y + down * SQUARE }])
                  await page.screenshot({ path: join(details, `${part}-${map}-${slug(theme)}-${screen}.png`), clip: { x: Math.round(a.x), y: Math.round(a.y), width: Math.round(b.x - a.x), height: Math.round(b.y - a.y) } })
                }
              }
              for (const page of [dm, player]) await holdStill(page, null)
              await stop?.()
            }
          })
        } finally {
          rmSync(notes, { recursive: true, force: true })
        }
      })

const SCREENS = { dm: 'DM View', table: 'Table View' }
const picture = (size: string, scene: string, map: string, theme: string, screen: keyof typeof SCREENS): [string, string] => [
  `${theme}, ${map} Map, ${SCREENS[screen]}`,
  `${size}/${scene}-${map}-${slug(theme)}-${screen}.png`,
]
const closeUp = (part: string, map: string, theme: string, screen: keyof typeof SCREENS): [string, string] => [
  `${part.replaceAll('-', ' ')}: ${theme}, ${map} Map, ${SCREENS[screen]}`,
  `1920x1080/close-ups/${part}-${map}-${slug(theme)}-${screen}.png`,
]
const bothScreens = (size: string, scene: string, theme: string) => MAPS.map((map) => [picture(size, scene, map, theme, 'dm'), picture(size, scene, map, theme, 'table')])
/** On each Map, in the Default Theme's colours and in those of every other. */
const closeUps = (parts: [string, keyof typeof SCREENS][]) => MAPS.flatMap((map) => ['Default', 'Dark'].map((theme) => parts.map(([part, screen]) => closeUp(part, map, theme, screen))))

const SHEETS: Record<string, Sheet> = {
  '00-new-things': {
    title: 'Not in the prototype: a hidden Inverse Area, the placer and the zoomed Table View rectangle (Dark stands for every Theme but Default)',
    width: 760,
    rows: closeUps([['inverse-area', 'dm'], ['zoomed-rectangle', 'dm'], ['placer', 'dm'], ['placer', 'table']]),
  },
  '01-close-ups': {
    title: 'Close-ups (Dark stands for every Theme but Default)',
    width: 520,
    rows: closeUps([['turn-ring', 'dm'], ['turn-ring', 'table'], ['selected-token', 'dm'], ['selected-marker', 'dm'], ['selected-marker', 'table'], ['default-marker', 'dm'], ['ping', 'dm']]),
  },
  ...Object.fromEntries(
    Object.keys(SCENES).flatMap((scene, i): [string, Sheet][] => [
      [`${i * 3 + 2}`.padStart(2, '0') + `-${scene}-default-1920`, { title: `The ${scene} scene in Default, at 1920x1080`, width: 1600, rows: bothScreens('1920x1080', scene, 'Default') }],
      [`${i * 3 + 3}`.padStart(2, '0') + `-${scene}-dark-1920`, { title: `The ${scene} scene in Dark, at 1920x1080 (its Map colours are those of every Theme but Default)`, width: 1600, rows: bothScreens('1920x1080', scene, 'Dark') }],
      [`${i * 3 + 4}`.padStart(2, '0') + `-${scene}-default-1280`, { title: `The ${scene} scene in Default, at 1280x800`, width: 1280, rows: bothScreens('1280x800', scene, 'Default') }],
    ]),
  ),
  '11-other-themes': {
    title: 'The other three Themes, at 1920x1080',
    width: 1280,
    rows: ['Light', 'Parchment', 'High contrast'].map((theme, i) => Object.keys(SCENES).map((scene, k) => picture('1920x1080', scene, MAPS[(i + k) % 2], theme, 'dm'))),
  },
}

test('Forged Map pictures: contact sheets', async () => {
  test.skip(!shots, 'needs E2E_SHOTS')
  test.setTimeout(170_000)
  await withApp(async (_app, dm) => expect(await drawSheets(dm, shots!, SHEETS)).toEqual([]))
})

import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import type { FiveECondition } from '../src/core/conditions'
import type { Command, StripEdge } from '../src/core/types'
import type { StripSize } from '../src/core/stripSize'
import { pickTheme, settled, withApp } from './electronApp'
import { combatantIds, drawArt, drawSheets, openWindows, px, type Sheet, slug, TABLE_SQUARES } from './pictures'
import { dispatch as dispatchFrom } from './pixels'

/**
 * Not a test of behaviour: pictures of the Turn Order Strip on the Table View window (#434), for the DM to judge by eye.
 * Fights of 5, 14 and 20 Combatants and one with Groups, on every edge, flipped, upright and turned, at both sizes; then
 * contact sheets of them:
 *
 *   E2E_SHOTS=<folder> npm run test:e2e:hidden -- e2e/turnOrderStripPictures.spec.ts
 *
 * Look at `<folder>/sheets` first; the pictures themselves are in `<folder>/1280x800` and `<folder>/1920x1080`. The second
 * size needs a screen at least that big. A picture the app could not be brought to is called `FAILED-…`, and fails the
 * test at its end. Without `E2E_SHOTS` it is skipped.
 */
const shots = process.env.E2E_SHOTS

/** A Condition and its Rounds left; without a number it stays until taken off. */
type Has = [FiveECondition | 'Hexed', number?]

interface Fighter {
  name: string
  /** A PC's colour; null for a PC without one of its own. Without this it is a monster. */
  pc?: string | null
  lair?: true
  friendly?: true
  /** Of 100. */
  hp?: number
  hidden?: true
  concentrating?: true
  has?: Has[]
}
interface Band {
  name: string
  friendly?: true
  members: Fighter[]
}

const long = 'Bandit Captain of the Marsh'
/** The twenty, in turn order. A smaller fight has some of them, so that a card can be compared. */
const TWENTY: Fighter[] = [
  { name: 'Aria', pc: null },
  { name: 'Ogre', hp: 40, has: [['poisoned', 3], ['prone'], ['restrained', 10]] },
  { name: 'Tom', pc: '#f2e05a', has: [['restrained', 2]] },
  { name: 'Guard', friendly: true },
  { name: 'Spy', hidden: true, hp: 20 },
  { name: 'Lair', lair: true },
  { name: 'Nox', pc: '#2b1b4d', concentrating: true },
  { name: 'Zombie', hp: 0 },
  { name: long, hp: 70, has: [['poisoned', 10], ['prone'], ['Hexed']] },
  { name: 'Shaman', hp: 15, concentrating: true, has: [['frightened', 1], ['charmed', 4]] },
  { name: 'Druid', friendly: true, hp: 60, concentrating: true, has: [['blinded', 2]] },
  { name: 'Brakka', pc: '#f5f0e6', has: [['grappled'], ['deafened', 3]] },
  { name: 'Orc' },
  { name: 'Elowen Nightbreeze', pc: '#4f9d5d', concentrating: true, has: [['poisoned', 2]] },
  { name: 'Cultist', hp: 45 },
  { name: 'Young Red Dragon', hp: 90 },
  { name: 'Wraith', hidden: true, hp: 0 },
  { name: 'Vex', pc: '#7a1f1f' },
  { name: 'Mercenary', friendly: true, hp: 10 },
  { name: 'Wolf', hp: 30, has: [['prone']] },
]
/** Twenty Combatants again, on ten cards. */
const GROUPS: (Fighter | Band)[] = [
  { name: 'Aria', pc: null },
  {
    name: 'Goblins',
    members: [
      { name: 'G1', hp: 70, concentrating: true, has: [['poisoned', 3], ['prone']] },
      { name: 'G2', hp: 0 },
      { name: 'G3', hidden: true, has: [['restrained']] },
      { name: 'G4', hp: 20, has: [['frightened', 2], ['charmed', 10], ['blinded'], ['prone'], ['grappled']] },
    ],
  },
  { name: 'Tom', pc: '#f2e05a', has: [['restrained', 2]] },
  { name: 'Lair', lair: true },
  {
    name: 'Skeleton Archers',
    members: [
      { name: 'S1' },
      { name: 'S2', hp: 30, has: [['prone']] },
      { name: 'S3', hp: 0 },
      { name: 'S4', hp: 45, has: [['poisoned', 2], ['restrained', 10]] },
      { name: 'S5', concentrating: true },
      { name: 'S6', hp: 10 },
      { name: 'S7', hidden: true },
    ],
  },
  { name: 'Ogre', hp: 40, has: [['poisoned', 3], ['prone'], ['restrained', 10]] },
  { name: 'Nox', pc: '#2b1b4d', concentrating: true },
  { name: 'Town Guards', friendly: true, members: [{ name: 'Bram', hp: 70, has: [['frightened', 2]] }, { name: 'Odette' }] },
  { name: 'Spy', hidden: true },
  { name: 'Elowen Nightbreeze', pc: '#4f9d5d' },
]

const only = (...names: string[]) => TWENTY.filter((f) => names.includes(f.name))
/** Each fight, and whose turn it is in most of its pictures: one with cards on both sides. */
const FIGHTS: Record<string, { all: (Fighter | Band)[]; turn: string }> = {
  five: { all: only('Aria', 'Ogre', 'Tom', 'Guard', 'Spy'), turn: 'Ogre' },
  fourteen: { all: TWENTY.slice(0, 14), turn: 'Nox' },
  twenty: { all: TWENTY, turn: long },
  groups: { all: GROUPS, turn: 'Tom' },
}
/** How long the app lets a card flash, in ms (`cardFlashes.ts`, which a spec cannot import). */
const FLASH_MS = 1400
/** The sizes of the Table View window, each with its Map: a light and a dark one. */
interface Screen {
  width: number
  height: number
  map: 'light' | 'dark'
}
const LARGE: Screen = { width: 1920, height: 1080, map: 'light' }
const SMALL: Screen = { width: 1280, height: 800, map: 'dark' }
const SCREENS = [SMALL, LARGE]
const sizeOf = ({ width, height }: Screen) => `${width}x${height}`
const EDGES = ['bottom', 'top', 'left', 'right'] as const

/** Puts a fight on the Map, revealed all over, everything Sent. The initiatives are given, so nothing is rolled. */
async function fight(dm: Page, all: (Fighter | Band)[]) {
  const dispatch = (command: Command) => dispatchFrom(dm, command)
  const area = await dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: px(0, 0), to: px(22, 14) }] })
  await dispatch({ type: 'setRevealed', areaIds: [area], revealed: true })
  const lair = all.findIndex((f) => 'lair' in f)
  if (lair >= 0) await dispatch({ type: 'addLairAction', name: 'Quake', text: 'The ground shakes.' })
  // The Lair always acts on 20.
  const initiative = (i: number) => (lair < 0 || i < lair ? 40 - i : 19 - i + lair)
  const ids = new Map<Fighter, string>()
  const initiatives: Record<string, number> = {}
  const groups: { tokenIds: string[]; initiative: number }[] = []
  const add = async (f: Fighter) => {
    if (f.pc !== undefined) {
      const id = await dispatch({ type: 'addPc', name: f.name })
      if (f.pc) await dispatch({ type: 'setPcColour', pcId: id, colour: f.pc })
      return id
    }
    const at = px(4.5 + (ids.size % 7) * 2, 4.5 + Math.floor(ids.size / 7) * 2)
    const id = await dispatch({ type: 'addToken', statBlock: { id: f.name.toLowerCase(), name: f.name, size: 'medium', ac: 13, hp: 100, speed: '30 ft.', abilities: { str: 14, dex: 12, con: 13, int: 10, wis: 10, cha: 10 } }, at })
    await dispatch({ type: 'updateToken', tokenId: id, changes: { label: f.name } })
    ids.set(f, id)
    return id
  }
  for (const [i, f] of all.entries()) {
    if ('members' in f) {
      const tokenIds: string[] = []
      for (const member of f.members) tokenIds.push(await add(member))
      groups.push({ tokenIds, initiative: initiative(i) })
    } else if (!f.lair) initiatives[await add(f)] = initiative(i)
  }
  await dispatch({ type: 'startCombat', groups, initiatives })
  const combatants = await combatantIds(dm)
  const everyone = all.flatMap((f) => ('members' in f ? f.members : [f]))
  for (const f of everyone) {
    const tokenId = ids.get(f)
    const combatantId = combatants[tokenId ?? f.name]
    if (tokenId && f.hidden) await dispatch({ type: 'setHealthHidden', tokenId, hidden: true })
    if (tokenId && f.hp !== undefined) await dispatch({ type: 'setHp', tokenId, hp: { current: f.hp } })
    if (f.friendly) await dispatch({ type: 'setFriendly', combatantId, friendly: true })
    if (f.concentrating) await dispatch({ type: 'setConcentration', combatantId })
    for (const [condition, rounds] of f.has ?? [])
      await dispatch({ type: 'addCondition', combatantId, ...(condition === 'Hexed' ? { custom: { name: condition } } : { condition }), ...(rounds && { ends: { combatantId, at: 'end' as const, rounds } }) })
  }
  await dispatch({ type: 'send' })
  return { tokenOf: (name: string) => ids.get(everyone.find((f) => f.name === name)!)! }
}

type Clip = { x: number; y: number; width: number; height: number }

/** Takes the pictures of one fight at one size: each brought about by its own steps, so that one failure leaves the rest. */
async function camera(app: ElectronApplication, dm: Page, folder: string, fightName: string, { width, height, map }: Screen) {
  const player = await openWindows(app, dm, (await drawArt(dm, map)).map, width, height)
  const { all, turn } = FIGHTS[fightName]
  const { tokenOf } = await fight(dm, all)
  const groups = all.filter((f): f is Band => 'members' in f)
  const cards = player.getByRole('list', { name: 'Turn Order Strip' }).getByRole('listitem')
  await expect(cards).toHaveCount(all.length)
  // Groups are named after what is in them until the DM renames them; they stand in turn order.
  for (const [i, { name, friendly }] of groups.entries()) {
    const groupId = await player.evaluate((i) => {
      const { combatants } = window.__playerModel!.combat!
      return [...new Set(combatants.flatMap((c) => (c.groupId ? [c.groupId] : [])))][i]
    }, i)
    await dispatchFrom(dm, { type: 'renameGroup', groupId, name })
    if (friendly) await dispatchFrom(dm, { type: 'setGroupFriendly', groupId, friendly })
  }
  const inch = width / TABLE_SQUARES
  const failed: string[] = []

  /** Waits until the Strip shows `matches`, at rest. */
  const shows = async (matches: { edge?: StripEdge; flipped?: boolean; size?: number; active?: string }) => {
    await expect
      .poll(() => player.evaluate(() => {
        const { edge, flipped, size, combatants } = window.__playerModel!.combat!
        return { edge, flipped, size, active: combatants.find((c) => c.active)?.name }
      }))
      .toMatchObject(matches)
    await player.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    await settled(player)
  }
  const strip = async (edge: StripEdge, flipped = false, size: StripSize = 1) => {
    await dispatchFrom(dm, { type: 'setDisplay', stripEdge: edge, stripFlipped: flipped, stripSize: size })
    await shows({ edge, flipped, size })
  }
  const turnTo = async (name: string) => {
    const active = () => player.evaluate(() => window.__playerModel!.combat!.combatants.find((c) => c.active)?.name)
    for (let i = 0; i < 40 && (await active()) !== name; i++) {
      const [before, round] = [await active(), await player.evaluate(() => window.__playerModel!.combat!.round)]
      await dispatchFrom(dm, { type: 'nextTurn' })
      await expect.poll(async () => `${await active()} ${await player.evaluate(() => window.__playerModel!.combat!.round)}`).not.toBe(`${before} ${round}`)
    }
    await shows({ active: name })
  }
  /** The part of the window along `edge` that the Strip takes, its raised card's point included. */
  const along = (edge: StripEdge, size = 1): Clip => {
    const deep = Math.round(inch * (1.5 * size + 0.3))
    if (edge === 'left' || edge === 'right') return { x: edge === 'left' ? 0 : width - deep, y: 0, width: deep, height }
    return { x: 0, y: edge === 'top' ? 0 : height - deep, width, height: deep }
  }
  /** Around the raised card on the bottom edge, with a part of the cards beside it. */
  const raised = async (size = 1): Promise<Clip> => {
    const card = (await cards.and(player.locator('[aria-current="step"]')).boundingBox())!
    const [across, band] = [Math.round(4 * inch * size), along('bottom', size)]
    return { ...band, x: Math.max(0, Math.min(width - across, Math.round(card.x + card.width / 2 - across / 2))), width: across }
  }
  const picture = async (name: string, reach: () => Promise<unknown>, clip?: () => Clip | Promise<Clip>) => {
    let reached = true
    let part: Clip | undefined
    try {
      await reach()
      part = await clip?.()
    } catch (e) {
      reached = false
      failed.push(`${name}: ${e instanceof Error ? e.message.split('\n')[0] : String(e)}`)
    }
    await player.screenshot({ path: join(folder, `${reached ? '' : 'FAILED-'}${fightName}-${slug(name)}.png`), clip: part })
  }
  await turnTo(turn)
  return { dm, player, tokenOf, failed, strip, turnTo, along, raised, picture }
}

/** Those of the fourteen who get a turn: the Dead are passed over. */
const TURNS = TWENTY.slice(0, 14).filter((f) => f.hp !== 0)
/** The same, from the one whose turn it is: a whole Round more would end some of their Conditions. */
const FROM_NOX = [...TURNS.slice(TURNS.findIndex((f) => f.name === 'Nox')), ...TURNS.slice(0, TURNS.findIndex((f) => f.name === 'Nox'))]

/** The Strip sizes each fight is pictured at besides 1, on the bottom edge: turned, without health words, and piled up. */
const LARGER: Record<string, StripSize[]> = { five: [2], fourteen: [1.5, 2], twenty: [2, 3], groups: [2] }

for (const screen of SCREENS)
  for (const [name, { turn }] of Object.entries(FIGHTS))
    test(`Turn Order Strip pictures at ${sizeOf(screen)}: ${name}`, { tag: '@pictures' }, async () => {
      test.skip(!shots, 'needs E2E_SHOTS')
      test.setTimeout(170_000)
      const folder = join(shots!, sizeOf(screen))
      mkdirSync(folder, { recursive: true })
      await withApp(async (app, dm) => {
        const { player, tokenOf, failed, strip, turnTo, along, raised, picture } = await camera(app, dm, folder, name, screen)
        for (const flipped of [false, true])
          for (const edge of EDGES) {
            const as = `${edge}${flipped ? '-flipped' : ''}`
            await picture(as, () => strip(edge, flipped), () => along(edge))
            if (!flipped && (edge === 'bottom' || edge === 'right')) await picture(`${as}-window`, async () => {})
          }
        for (const larger of LARGER[name]) await picture(`bottom-size-${larger}`, () => strip('bottom', false, larger), () => along('bottom', larger))
        await strip('bottom')

        // Everyone's card on its own turn, and the Groups'.
        if (name === 'fourteen') for (const f of FROM_NOX) await picture(`turn-${slug(f.name)}`, () => turnTo(f.name), raised)
        if (name === 'groups')
          for (const [member, group] of [['G1', 'goblins'], ['G4', 'goblins-last'], ['S4', 'skeletons'], ['Bram', 'guards']]) {
            await picture(`turn-${group}`, async () => { await turnTo(member); await strip('bottom') }, raised)
            await picture(`turn-${group}-turned`, () => strip('bottom', false, 2), () => raised(2))
            if (group === 'goblins') await picture(`turn-${group}-flipped`, () => strip('bottom', true, 2), () => raised(2))
          }

        if (name === 'five') {
          await picture('theme-dark', () => pickTheme(dm, 'Dark'), () => along('bottom'))
          await pickTheme(dm, 'Default')
        }

        // Last, the health flash held at its brightest: the raised Ogre and a waiting Guard get worse, then better.
        if (name === 'five' || name === 'twenty') {
          await turnTo(turn)
          // A busy computer can take longer to come and look than a flash lasts, so it does not end.
          await player.addStyleTag({ content: '.flash-worse, .flash-better { animation-play-state: paused !important; animation-delay: -280ms !important }' })
          await player.evaluate((flashMs) => {
            const later = window.setTimeout.bind(window)
            window.setTimeout = ((run: TimerHandler, ms?: number) => (ms === flashMs ? 0 : later(run, ms))) as typeof window.setTimeout
          }, FLASH_MS)
          for (const [flash, hp] of [['worse', 15], ['better', 95]] as const)
            await picture(`flash-${flash}`, async () => {
              for (const who of ['Ogre', 'Guard']) await dispatchFrom(dm, { type: 'setHp', tokenId: tokenOf(who), hp: { current: hp } })
              await expect(player.locator(`.flash-${flash}`)).toHaveCount(2)
            }, () => along('bottom'))
        }
        expect(failed).toEqual([])
      })
    })

const COUNTS: Record<string, string> = { five: '5 Combatants', fourteen: '14 Combatants', twenty: '20 Combatants', groups: '20 Combatants, 13 of them in three Groups' }
const at = (size: string, fight: string, name: string, caption: string): [string, string] => [caption, `${size}/${fight}-${name}.png`]
const sheetsOf = (screen: Screen, first: number): [string, Sheet][] => {
  const { width, height, map } = screen
  const size = sizeOf(screen)
  const number = (i: number) => `${first + i}`.padStart(2, '0')
  const side = Math.round((width / TABLE_SQUARES) * 1.8)
  return [
    [`${number(0)}-long-edge-${size}`, {
      title: `The bottom edge at ${size}, on a ${map} Map`,
      width,
      rows: Object.keys(FIGHTS).flatMap((f) => [
        [at(size, f, 'bottom', `${COUNTS[f]}, Strip size 1`)],
        ...LARGER[f].map((larger) => [at(size, f, `bottom-size-${larger}`, `${COUNTS[f]}, Strip size ${larger}`)]),
      ]),
    }],
    [`${number(1)}-long-edge-flipped-${size}`, {
      title: `The top edge, and the bottom and top edges flipped, at ${size}`,
      width,
      rows: Object.keys(FIGHTS).flatMap((f) => [['top', 'top edge'], ['bottom-flipped', 'bottom edge, flipped'], ['top-flipped', 'top edge, flipped']].map(([name, says]) => [at(size, f, name, `${COUNTS[f]}, ${says}`)])),
    }],
    [`${number(2)}-short-edges-${size}`, {
      title: `The left and right edges (${height} high), as they are and flipped, at ${size}`,
      width: side,
      rows: [Object.keys(FIGHTS).flatMap((f) => ['left', 'left-flipped', 'right', 'right-flipped'].map((edge) => at(size, f, edge, `${f === 'groups' ? 'Groups' : COUNTS[f].split(' ')[0]}, ${edge.replace('-', ', ')}`)))],
    }],
  ]
}
const full = sizeOf(LARGE)
const pairs = <T,>(all: T[], n: number) => Array.from({ length: Math.ceil(all.length / n) }, (_, i) => all.slice(i * n, i * n + n))

const SHEETS: Record<string, Sheet> = {
  '00-windows': {
    title: 'The whole Table View window',
    width: 1200,
    rows: SCREENS.map(sizeOf).flatMap((s) => [
      [at(s, 'five', 'bottom-window', `5 Combatants, ${s}`), at(s, 'twenty', 'bottom-window', `20 Combatants, ${s}`)],
      [at(s, 'fourteen', 'right-window', `14 Combatants on the right edge, ${s}`), at(s, 'groups', 'bottom-window', `Groups, ${s}`)],
    ]),
  },
  ...Object.fromEntries([...sheetsOf(LARGE, 1), ...sheetsOf(SMALL, 4)]),
  '07-raised-cards': {
    title: 'In the fight of 14, everyone taking their turn, at 1920x1080',
    width: 480,
    rows: pairs(TURNS.map((f) => at(full, 'fourteen', `turn-${slug(f.name)}`, f.name)), 4),
  },
  '08-groups': {
    title: 'A Group taking its turn, at 1920x1080',
    width: 640,
    rows: [
      ['turn-goblins', 'turn-goblins-turned', 'turn-goblins-flipped'],
      ['turn-goblins-last', 'turn-goblins-last-turned', 'turn-skeletons'],
      ['turn-skeletons-turned', 'turn-guards', 'turn-guards-turned'],
    ].map((row) => row.map((name) => at(full, 'groups', name, name.replace('turn-', '').replaceAll('-', ', ')))),
  },
  '09-flashes-and-theme': {
    title: 'The health flash at its brightest, and the Dark Theme, at 1920x1080',
    width: 1920,
    rows: [
      ...['five', 'twenty'].flatMap((f) => ['worse', 'better'].map((flash) => [at(full, f, `flash-${flash}`, `${COUNTS[f]}: the Ogre and the Guard get ${flash}`)])),
      [at(full, 'five', 'theme-dark', '5 Combatants in the Dark Theme')],
    ],
  },
}

test('Turn Order Strip pictures: contact sheets', { tag: '@pictures' }, async () => {
  test.skip(!shots, 'needs E2E_SHOTS')
  test.setTimeout(170_000)
  await withApp(async (_app, dm) => expect(await drawSheets(dm, shots!, SHEETS)).toEqual([]))
})

// Reactions, legendary actions and the Lair Combatant (ADR-0013), through the Session.
import { strFromU8, strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import type { StatBlock } from './library'
import { Session } from './session'
import { fakePng, fakeWebp, format11Files } from './testing'
import type { CombatantView } from './types'

const goblin: StatBlock = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } }
const knight: StatBlock = {
  id: 'knight',
  name: 'Knight',
  size: 'medium',
  ac: 18,
  hp: 52,
  speed: '30 ft.',
  abilities: { str: 16, dex: 11, con: 14, int: 11, wis: 11, cha: 15 },
  reactions: [{ name: 'Parry', text: 'The knight adds 2 to its AC against one melee attack that would hit it.' }],
}
const dragon: StatBlock = {
  id: 'dragon',
  name: 'Adult Red Dragon',
  size: 'huge',
  ac: 19,
  hp: 256,
  speed: '40 ft., climb 40 ft., fly 80 ft.',
  abilities: { str: 27, dex: 10, con: 25, int: 16, wis: 13, cha: 21 },
  legendaryActions: [{ name: 'Tail Attack', text: 'The dragon makes a tail attack.' }],
  lairActions: [{ name: 'Magma Eruption', text: 'Magma erupts from a point on the ground.' }],
}
const lich: StatBlock = {
  id: 'lich',
  name: 'Lich',
  size: 'medium',
  ac: 17,
  hp: 135,
  speed: '30 ft.',
  abilities: { str: 11, dex: 16, con: 16, int: 20, wis: 14, cha: 16 },
  legendaryActions: [{ name: 'Cantrip', text: 'The lich casts a cantrip.' }],
  legendaryActionsPerRound: 2,
  lairActions: [{ name: 'Tether', text: 'The lich tethers a creature.' }],
}

function dice(...faces: number[]) {
  return () => {
    const face = faces.shift()
    if (face === undefined) throw new Error('Out of test dice')
    return face
  }
}

function arena(rolls: number[] = []) {
  const session = new Session({ rollD20: dice(...rolls) })
  session.dispatch({ type: 'importImageMap', bytes: fakePng(1000, 1000), name: 'Arena' })
  session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
  const all = session.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 1000, y: 1000 } }] }).createdId!
  session.dispatch({ type: 'setRevealed', areaIds: [all], revealed: true })
  return session
}

function place(session: Session, statBlock: StatBlock, x: number): string {
  return session.dispatch({ type: 'addToken', statBlock, at: { x, y: 150 } }).createdId!
}

const order = (session: Session) => session.dmModel().combat!.combatants.map((c) => c.name)
const active = (session: Session) => session.dmModel().combat!.combatants.filter((c) => c.active).map((c) => c.name)
const combatant = (session: Session, name: string): CombatantView => session.dmModel().combat!.combatants.find((c) => c.name === name)!
const lairOf = (session: Session) => session.dmModel().combat!.combatants.filter((c) => c.kind === 'lair')

describe('reactions', () => {
  it('gives every monster and PC a Reaction used tick, and the Lair none', () => {
    const session = arena([10, 5, 15])
    place(session, knight, 150)
    place(session, goblin, 250)
    place(session, dragon, 450)
    session.dispatch({ type: 'addPc', name: 'Aria' })
    session.dispatch({ type: 'startCombat' })

    expect(combatant(session, 'Knight 1').reactionUsed).toBe(false)
    expect(combatant(session, 'Goblin 1').reactionUsed).toBe(false)
    expect(combatant(session, 'Aria').reactionUsed).toBe(false)
    expect(lairOf(session)[0].reactionUsed).toBeNull()
  })

  it('ticks a reaction, undoably, and clears it at the start of its own turn only', () => {
    const session = arena([10, 5])
    place(session, knight, 150)
    place(session, goblin, 250)
    session.dispatch({ type: 'startCombat' })
    const id = combatant(session, 'Knight 1').id

    session.dispatch({ type: 'setReactionUsed', combatantId: id, used: true })
    expect(combatant(session, 'Knight 1').reactionUsed).toBe(true)
    session.dispatch({ type: 'undo' })
    expect(combatant(session, 'Knight 1').reactionUsed).toBe(false)
    session.dispatch({ type: 'redo' })

    session.dispatch({ type: 'nextTurn' })
    expect(active(session)).toEqual(['Goblin 1'])
    expect(combatant(session, 'Knight 1').reactionUsed).toBe(true)
    session.dispatch({ type: 'nextTurn' })
    expect(active(session)).toEqual(['Knight 1'])
    expect(combatant(session, 'Knight 1').reactionUsed).toBe(false)
  })

  it('lets a monster without reactions and a PC tick a reaction and get it back at the start of their own turn', () => {
    const session = arena([10])
    place(session, goblin, 150)
    session.dispatch({ type: 'addPc', name: 'Aria' })
    session.dispatch({ type: 'startCombat' })
    session.dispatch({ type: 'setInitiative', combatantId: combatant(session, 'Aria').id, initiative: 5 })
    expect(order(session)).toEqual(['Goblin 1', 'Aria'])

    session.dispatch({ type: 'setReactionUsed', combatantId: combatant(session, 'Goblin 1').id, used: true })
    session.dispatch({ type: 'setReactionUsed', combatantId: combatant(session, 'Aria').id, used: true })
    expect(combatant(session, 'Goblin 1').reactionUsed).toBe(true)
    expect(combatant(session, 'Aria').reactionUsed).toBe(true)

    session.dispatch({ type: 'nextTurn' })
    expect(active(session)).toEqual(['Aria'])
    expect(combatant(session, 'Aria').reactionUsed).toBe(false)
    expect(combatant(session, 'Goblin 1').reactionUsed).toBe(true)
    session.dispatch({ type: 'nextTurn' })
    expect(active(session)).toEqual(['Goblin 1'])
    expect(combatant(session, 'Goblin 1').reactionUsed).toBe(false)
  })

  it('refuses a reaction tick for the Lair', () => {
    const session = arena([10])
    place(session, dragon, 150)
    session.dispatch({ type: 'startCombat' })

    expect(() => session.dispatch({ type: 'setReactionUsed', combatantId: lairOf(session)[0].id, used: true })).toThrow()
  })
})

describe('legendary actions', () => {
  it('counts legendary actions used against legendaryActionsPerRound, 3 by default, reset at its turn', () => {
    const session = arena([10, 5, 1])
    place(session, dragon, 250)
    place(session, lich, 550)
    place(session, goblin, 850)
    session.dispatch({ type: 'startCombat' })
    expect(combatant(session, 'Adult Red Dragon 1').legendary).toEqual({ used: 0, perRound: 3 })
    expect(combatant(session, 'Lich 1').legendary).toEqual({ used: 0, perRound: 2 })
    expect(combatant(session, 'Goblin 1').legendary).toBeNull()

    // Lair, Adult Red Dragon 1 (10), Lich 1 (8), Goblin 1 (3).
    session.dispatch({ type: 'nextTurn' })
    const id = combatant(session, 'Adult Red Dragon 1').id
    session.dispatch({ type: 'setLegendaryActionsUsed', combatantId: id, used: 2 })
    expect(combatant(session, 'Adult Red Dragon 1').legendary).toEqual({ used: 2, perRound: 3 })
    expect(() => session.dispatch({ type: 'setLegendaryActionsUsed', combatantId: id, used: 4 })).toThrow()
    expect(() => session.dispatch({ type: 'setLegendaryActionsUsed', combatantId: id, used: -1 })).toThrow()

    session.dispatch({ type: 'undo' })
    expect(combatant(session, 'Adult Red Dragon 1').legendary!.used).toBe(0)
    session.dispatch({ type: 'redo' })

    for (let i = 0; i < 3; i++) session.dispatch({ type: 'nextTurn' })
    expect([session.dmModel().combat!.round, active(session)]).toEqual([2, ['Lair']])
    expect(combatant(session, 'Adult Red Dragon 1').legendary!.used).toBe(2)
    session.dispatch({ type: 'nextTurn' })
    expect(active(session)).toEqual(['Adult Red Dragon 1'])
    expect(combatant(session, 'Adult Red Dragon 1').legendary!.used).toBe(0)
  })
})

describe('the Lair Combatant', () => {
  it('joins at initiative 20, losing ties, when an NPC in the Combat has lair actions', () => {
    const session = arena([20, 2])
    place(session, goblin, 150)
    place(session, dragon, 450)
    session.dispatch({ type: 'addPc', name: 'Aria' })
    session.dispatch({ type: 'startCombat' })
    session.dispatch({ type: 'setInitiative', combatantId: combatant(session, 'Aria').id, initiative: 20 })

    // Goblin 1 rolls 20 + 2 = 22, Adult Red Dragon 1 rolls 2 + 0.
    expect(order(session)).toEqual(['Goblin 1', 'Aria', 'Lair', 'Adult Red Dragon 1'])
    const lair = combatant(session, 'Lair')
    expect(lair).toMatchObject({ kind: 'lair', initiative: 20, tokenId: null, pcId: null, hp: null, health: null })
    expect(lair.lair).toEqual({
      used: false,
      groups: [{ name: 'Adult Red Dragon', tokenId: expect.any(String), actions: dragon.lairActions }],
    })
  })

  it('has no Lair in a Combat without lair actions', () => {
    const session = arena([10])
    place(session, goblin, 150)
    session.dispatch({ type: 'startCombat' })

    expect(lairOf(session)).toEqual([])
  })

  it('adding a second NPC with lair actions extends the same Lair, never a second one', () => {
    const session = arena([5, 7, 3])
    place(session, dragon, 250)
    session.dispatch({ type: 'startCombat' })
    const lairId = combatant(session, 'Lair').id

    const lichToken = place(session, lich, 550)
    session.dispatch({ type: 'addToCombat', tokenIds: [lichToken] })
    const second = place(session, dragon, 850)
    session.dispatch({ type: 'addToCombat', tokenIds: [second] })

    expect(lairOf(session).map((c) => c.id)).toEqual([lairId])
    // One heading per Stat Block, in turn order: Lich 1 rolled 7 + 3, Adult Red Dragon 1 5 + 0.
    expect(combatant(session, 'Lair').lair!.groups.map((g) => [g.name, g.actions.map((a) => a.name)])).toEqual([
      ['Lich', ['Tether']],
      ['Adult Red Dragon', ['Magma Eruption']],
    ])
  })

  it('lists standalone lair actions the DM typed, kept in the Project like PCs', () => {
    const session = arena([10])
    place(session, goblin, 150)
    const id = session.dispatch({ type: 'addLairAction', name: 'Falling Rocks', text: 'Rocks fall from the ceiling.' }).createdId!
    session.dispatch({ type: 'updateLairAction', lairActionId: id, text: 'Rocks fall; DC 15 Dex save.' })
    expect(session.dmModel().lairActions).toEqual([{ id, name: 'Falling Rocks', text: 'Rocks fall; DC 15 Dex save.' }])

    session.dispatch({ type: 'startCombat' })
    expect(combatant(session, 'Lair').lair!.groups).toEqual([{ name: null, tokenId: null, actions: [{ name: 'Falling Rocks', text: 'Rocks fall; DC 15 Dex save.' }] }])

    session.dispatch({ type: 'endCombat' })
    const reopened = Session.load(session.save())
    expect(reopened.dmModel().lairActions).toEqual([{ id, name: 'Falling Rocks', text: 'Rocks fall; DC 15 Dex save.' }])
    expect(() => reopened.dispatch({ type: 'addLairAction', name: ' ', text: 'x' })).toThrow()
  })

  it('Add to Lair copies Lair Actions into the Project, headed by their name, as one undo step (ADR-0031)', () => {
    const session = arena([10])
    place(session, goblin, 150)
    session.dispatch({ type: 'addLairAction', name: 'Fog', text: 'Fog fills the cave.' })
    const crypt = [
      { name: 'Grasping Hands', text: 'Hands burst from the floor.' },
      { name: 'Chill', text: 'Cold.' },
    ]
    session.dispatch({ type: 'addLairActions', heading: 'Haunted Crypt', actions: crypt })
    crypt[0]!.text = 'Changed in the Library afterwards.'
    expect(session.dmModel().lairActions.map((a) => [a.heading ?? null, a.name])).toEqual([
      [null, 'Fog'],
      ['Haunted Crypt', 'Grasping Hands'],
      ['Haunted Crypt', 'Chill'],
    ])

    session.dispatch({ type: 'startCombat' })
    expect(combatant(session, 'Lair').lair!.groups).toEqual([
      { name: null, tokenId: null, actions: [{ name: 'Fog', text: 'Fog fills the cave.' }] },
      { name: 'Haunted Crypt', tokenId: null, actions: [{ name: 'Grasping Hands', text: 'Hands burst from the floor.' }, { name: 'Chill', text: 'Cold.' }] },
    ])

    // In Combat too; one undo takes the whole list back out.
    session.dispatch({ type: 'addLairActions', heading: 'Swamp', actions: [{ name: 'Mire', text: 'Mud.' }] })
    expect(combatant(session, 'Lair').lair!.groups.map((g) => g.name)).toEqual([null, 'Haunted Crypt', 'Swamp'])
    session.dispatch({ type: 'undo' })
    expect(combatant(session, 'Lair').lair!.groups.map((g) => g.name)).toEqual([null, 'Haunted Crypt'])
    expect(Session.load(session.save()).dmModel().lairActions.map((a) => a.heading ?? null)).toEqual([null, 'Haunted Crypt', 'Haunted Crypt'])
  })

  it('Add to Lair brings in the Lair during Combat', () => {
    const session = arena([10])
    place(session, goblin, 150)
    session.dispatch({ type: 'startCombat' })
    session.dispatch({ type: 'addLairActions', heading: 'Adult Red Dragon', actions: [{ name: 'Magma Eruption', text: 'Magma.' }] })
    expect(order(session)).toEqual(['Lair', 'Goblin 1'])
  })

  it('a lair action typed during Combat brings in the Lair; removing the last lair action takes it out', () => {
    const session = arena([10])
    place(session, goblin, 150)
    session.dispatch({ type: 'startCombat' })

    const id = session.dispatch({ type: 'addLairAction', name: 'Fog', text: 'Fog fills the cave.' }).createdId!
    expect(order(session)).toEqual(['Lair', 'Goblin 1'])

    session.dispatch({ type: 'removeLairAction', lairActionId: id })
    expect(order(session)).toEqual(['Goblin 1'])
    session.dispatch({ type: 'undo' })
    expect(order(session)).toEqual(['Lair', 'Goblin 1'])
  })

  it('leaves when the last NPC with lair actions leaves the Combat', () => {
    const session = arena([10, 3])
    place(session, goblin, 150)
    const d = place(session, dragon, 450)
    session.dispatch({ type: 'startCombat' })

    session.dispatch({ type: 'removeToken', tokenId: d })

    expect(order(session)).toEqual(['Goblin 1'])
  })

  it('the DM can take the Lair out and bring it back', () => {
    const session = arena([10, 3])
    place(session, goblin, 150)
    place(session, dragon, 450)
    session.dispatch({ type: 'startCombat' })

    session.dispatch({ type: 'removeCombatant', combatantId: combatant(session, 'Lair').id })
    expect(lairOf(session)).toEqual([])
    session.dispatch({ type: 'addToCombat', lair: true })
    expect(order(session)).toEqual(['Lair', 'Goblin 1', 'Adult Red Dragon 1'])
  })

  it('a Lair the DM took out stays out when another NPC with lair actions joins', () => {
    const session = arena([10, 3, 5])
    place(session, goblin, 150)
    place(session, dragon, 450)
    session.dispatch({ type: 'startCombat' })
    session.dispatch({ type: 'removeCombatant', combatantId: combatant(session, 'Lair').id })

    place(session, dragon, 650)

    expect(lairOf(session)).toEqual([])
  })

  it('has one "used this round" tick, cleared at the start of its turn', () => {
    const session = arena([10, 3])
    place(session, goblin, 150)
    place(session, dragon, 450)
    session.dispatch({ type: 'startCombat' })
    expect(active(session)).toEqual(['Lair'])

    session.dispatch({ type: 'nextTurn' })
    session.dispatch({ type: 'setLairUsed', used: true })
    expect(combatant(session, 'Lair').lair!.used).toBe(true)
    session.dispatch({ type: 'nextTurn' })
    expect(combatant(session, 'Lair').lair!.used).toBe(true)
    session.dispatch({ type: 'nextTurn' })
    expect([session.dmModel().combat!.round, active(session)]).toEqual([2, ['Lair']])
    expect(combatant(session, 'Lair').lair!.used).toBe(false)
  })
})

describe('saving, Revert and older Projects', () => {
  it('reopens with ticks, legendary counts and the Lair as they were', () => {
    const session = arena([10, 3])
    place(session, knight, 150)
    place(session, dragon, 450)
    session.dispatch({ type: 'addLairAction', name: 'Fog', text: 'Fog fills the cave.' })
    session.dispatch({ type: 'startCombat' })
    session.dispatch({ type: 'setReactionUsed', combatantId: combatant(session, 'Knight 1').id, used: true })
    session.dispatch({ type: 'setLegendaryActionsUsed', combatantId: combatant(session, 'Adult Red Dragon 1').id, used: 1 })
    session.dispatch({ type: 'setLairUsed', used: true })
    const before = session.dmModel()

    const reopened = Session.load(session.save())

    expect(reopened.dmModel().combat).toEqual(before.combat)
    expect(reopened.dmModel().lairActions).toEqual(before.lairActions)
  })

  it('Revert leaves the ticks and the lair actions alone', () => {
    const session = arena([10])
    const k = place(session, knight, 150)
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'addLairAction', name: 'Fog', text: 'Fog fills the cave.' })
    session.dispatch({ type: 'startCombat' })
    session.dispatch({ type: 'setReactionUsed', combatantId: combatant(session, 'Knight 1').id, used: true })
    expect(session.dmModel().unsent.count).toBe(0)

    session.dispatch({ type: 'moveToken', tokenId: k, to: { x: 650, y: 650 } })
    session.dispatch({ type: 'revert' })

    expect(combatant(session, 'Knight 1').reactionUsed).toBe(true)
    expect(session.dmModel().lairActions.map((a) => a.name)).toEqual(['Fog'])
    expect(order(session)).toEqual(['Lair', 'Knight 1'])
  })

  it('opens a format 8 Project with no lair actions', () => {
    const session = arena()
    const files = format11Files(session.save())
    const json = JSON.parse(strFromU8(files['project.json']))
    const { combat: _c, pcs: _p, tokenHp: _h, lairActions: _l, ...v8Prep } = json.state.prep
    files['project.json'] = strToU8(JSON.stringify({ ...json, formatVersion: 8, state: { ...json.state, prep: v8Prep } }))

    expect(Session.load(zipSync(files)).dmModel().lairActions).toEqual([])
  })
})

describe('what an opened Project gives the Library (ADR-0036)', () => {
  it('lists each Token Stat Block once with its Token Image, and the lair actions by heading', () => {
    const session = arena()
    const art = fakeWebp(64, 64)
    session.dispatch({ type: 'addToken', statBlock: { ...goblin, image: 'images/goblin.webp' }, tokenImage: art, at: { x: 150, y: 150 } })
    session.dispatch({ type: 'addToken', statBlock: goblin, tokenImage: art, at: { x: 350, y: 150 } })
    session.dispatch({ type: 'addToken', statBlock: dragon, at: { x: 550, y: 550 } })
    session.dispatch({ type: 'addLairAction', name: 'Fog', text: 'Fog fills the cave.' })
    session.dispatch({ type: 'addLairActions', heading: 'Haunted Crypt', actions: [{ name: 'Wail', text: 'A wail.' }] })

    const items = session.libraryItems()

    expect(items.projectName).toBe('Arena')
    expect(items.statBlocks.map((s) => [s.statBlock.name, s.imageId ?? null])).toEqual([
      ['Goblin', expect.stringMatching(/^token-image/)],
      ['Adult Red Dragon', null],
    ])
    expect(items.statBlocks[0]!.statBlock).not.toHaveProperty('image')
    expect(session.tokenImageBytes(items.statBlocks[0]!.imageId!)).toEqual(art)
    expect(items.lairActions).toEqual([
      { name: 'Arena', actions: [{ name: 'Fog', text: 'Fog fills the cave.' }] },
      { name: 'Haunted Crypt', actions: [{ name: 'Wail', text: 'A wail.' }] },
    ])
  })
})

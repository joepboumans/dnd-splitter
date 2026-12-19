import { strFromU8, strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import type { StatBlock } from './library'
import { Session } from './session'
import { fakePng, format11Files } from './testing'
import type { CombatantView } from './types'

const goblin: StatBlock = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } }
const ogre: StatBlock = { id: 'ogre', name: 'Ogre', size: 'large', ac: 11, hp: 59, speed: '40 ft.', abilities: { str: 19, dex: 8, con: 16, int: 5, wis: 7, cha: 7 } }

/** d20 rolls handed out in order; the Session asks for one per roll. */
function dice(...faces: number[]) {
  return () => {
    const face = faces.shift()
    if (face === undefined) throw new Error('Out of test dice')
    return face
  }
}

/** A Session with a Map revealed all over, so every Token is one players can see. */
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

describe('starting and ending Combat', () => {
  it('Start combat adds the selected Tokens, rolling d20 + Dex modifier each, plus the PCs, at Round 1 on the top turn', () => {
    const session = arena([10, 3])
    const g1 = place(session, goblin, 150)
    place(session, goblin, 250)
    const o1 = place(session, ogre, 450)
    session.dispatch({ type: 'addPc', name: 'Aria' })

    session.dispatch({ type: 'startCombat', tokenIds: [g1, o1] })

    const combat = session.dmModel().combat!
    expect(combat.round).toBe(1)
    // Goblin 1 rolls 10 + 2, Ogre 1 rolls 3 - 1; Aria has no initiative yet, so goes last.
    expect(combat.combatants.map((c) => [c.name, c.initiative])).toEqual([
      ['Goblin 1', 12],
      ['Ogre 1', 2],
      ['Aria', null],
    ])
    expect(active(session)).toEqual(['Goblin 1'])
  })

  it("rolls d20 + a Stat Block's own initiative bonus instead of its Dex modifier, and still breaks ties on Dex (ADR-0015)", () => {
    const captain: StatBlock = { ...ogre, id: 'captain', name: 'Captain', abilities: { ...ogre.abilities!, dex: 10 }, initiativeBonus: 5 }
    const session = arena([10, 7])
    const g1 = place(session, goblin, 150)
    const c1 = place(session, captain, 450)

    session.dispatch({ type: 'startCombat', tokenIds: [g1, c1] })

    // Captain rolls 7 + 5 = 12 (not 7 + 0); Goblin 1 rolls 10 + 2 = 12 and wins the tie on its higher Dex.
    expect(session.dmModel().combat!.combatants.map((c) => [c.name, c.initiative])).toEqual([
      ['Goblin 1', 12],
      ['Captain 1', 12],
    ])
  })

  it('Start combat with no Tokens named adds every Token, even ones players cannot see (ADR-0015)', () => {
    const session = arena([5, 5, 5])
    place(session, goblin, 150)
    const hidden = place(session, goblin, 250)
    place(session, ogre, 450)
    session.dispatch({ type: 'updateToken', tokenId: hidden, changes: { hiddenFromPlayers: true } })

    session.dispatch({ type: 'startCombat' })

    expect(order(session)).toEqual(['Goblin 1', 'Goblin 2', 'Ogre 1'])
  })

  it('End combat clears the turn order but keeps HP on the Tokens and the PCs in the Project', () => {
    const session = arena([10])
    const g1 = place(session, goblin, 150)
    session.dispatch({ type: 'addPc', name: 'Aria' })
    session.dispatch({ type: 'startCombat' })
    session.dispatch({ type: 'changeHp', tokenId: g1, delta: -3 })

    session.dispatch({ type: 'endCombat' })

    expect(session.dmModel().combat).toBeNull()
    expect(session.dmModel().tokens[0].hp).toEqual({ current: 4, max: 7, temp: 0 })
    expect(session.dmModel().pcs.map((p) => p.name)).toEqual(['Aria'])
  })

  it('refuses a second Start combat while one is going on', () => {
    const session = arena([10])
    place(session, goblin, 150)
    session.dispatch({ type: 'startCombat' })

    expect(() => session.dispatch({ type: 'startCombat' })).toThrow(/already/)
  })
})

describe('turns', () => {
  it('Next turn walks the order and starts Round 2 at the top; Previous turn walks back', () => {
    const session = arena([15, 5])
    place(session, goblin, 150)
    place(session, ogre, 450)
    session.dispatch({ type: 'startCombat' })

    session.dispatch({ type: 'nextTurn' })
    expect([session.dmModel().combat!.round, active(session)]).toEqual([1, ['Ogre 1']])
    session.dispatch({ type: 'nextTurn' })
    expect([session.dmModel().combat!.round, active(session)]).toEqual([2, ['Goblin 1']])
    session.dispatch({ type: 'previousTurn' })
    expect([session.dmModel().combat!.round, active(session)]).toEqual([1, ['Ogre 1']])
  })

  it('skips a Dead monster, which stays on the Map and in the order', () => {
    const session = arena([15, 10, 5])
    place(session, goblin, 150)
    const g2 = place(session, goblin, 250)
    place(session, ogre, 450)
    session.dispatch({ type: 'startCombat' })
    session.dispatch({ type: 'changeHp', tokenId: g2, delta: -7 })

    session.dispatch({ type: 'nextTurn' })

    expect(active(session)).toEqual(['Ogre 1'])
    expect(combatant(session, 'Goblin 2')).toMatchObject({ dead: true, health: 'Dead' })
    expect(session.dmModel().tokens.map((t) => t.id)).toContain(g2)
  })
})

describe('monster HP', () => {
  it('starts at the Stat Block HP and takes damage, temp HP first, and healing', () => {
    const session = arena([10])
    const o1 = place(session, ogre, 450)
    session.dispatch({ type: 'startCombat' })
    session.dispatch({ type: 'setHp', tokenId: o1, hp: { temp: 5 } })

    session.dispatch({ type: 'changeHp', tokenId: o1, delta: -12 })
    expect(combatant(session, 'Ogre 1')).toMatchObject({ hp: { current: 52, max: 59, temp: 0 }, health: 'Hurt' })

    session.dispatch({ type: 'changeHp', tokenId: o1, delta: -25 })
    expect(combatant(session, 'Ogre 1')).toMatchObject({ hp: { current: 27, max: 59, temp: 0 }, health: 'Bloodied' })

    session.dispatch({ type: 'changeHp', tokenId: o1, delta: 100 })
    expect(combatant(session, 'Ogre 1').hp).toEqual({ current: 59, max: 59, temp: 0 })
  })

  it('lets the DM set current and max HP, keeping current within max', () => {
    const session = arena()
    const o1 = place(session, ogre, 450)

    session.dispatch({ type: 'setHp', tokenId: o1, hp: { max: 40 } })

    expect(session.dmModel().tokens[0].hp).toEqual({ current: 40, max: 40, temp: 0 })
    expect(() => session.dispatch({ type: 'setHp', tokenId: o1, hp: { current: -1 } })).toThrow(/HP/)
  })

  it("can hide a monster Combatant's Health Description, shown by default", () => {
    const session = arena([10])
    place(session, ogre, 450)
    session.dispatch({ type: 'startCombat' })
    const id = combatant(session, 'Ogre 1').id
    expect(combatant(session, 'Ogre 1').healthHidden).toBe(false)

    session.dispatch({ type: 'setHealthHidden', combatantId: id, hidden: true })

    expect(combatant(session, 'Ogre 1').healthHidden).toBe(true)
  })
})

describe('changing the turn order', () => {
  it('a typed PC initiative puts the PC in its place, ahead of a monster on a tie', () => {
    const session = arena([10, 3])
    place(session, goblin, 150)
    place(session, ogre, 450)
    const aria = session.dispatch({ type: 'addPc', name: 'Aria' }).createdId!
    session.dispatch({ type: 'startCombat' })

    session.dispatch({ type: 'setInitiative', combatantId: combatant(session, 'Aria').id, initiative: 12 })

    expect(order(session)).toEqual(['Aria', 'Goblin 1', 'Ogre 1'])
    expect(session.dmModel().pcs).toEqual([{ id: aria, name: 'Aria', colour: null, inCombat: true }])
  })

  it('dragging moves a Combatant and keeps its initiative', () => {
    const session = arena([10, 3])
    place(session, goblin, 150)
    place(session, ogre, 450)
    session.dispatch({ type: 'startCombat' })

    session.dispatch({ type: 'moveCombatant', combatantId: combatant(session, 'Ogre 1').id, toIndex: 0 })

    expect(order(session)).toEqual(['Ogre 1', 'Goblin 1'])
    expect(combatant(session, 'Ogre 1').initiative).toBe(2)
  })

  it('Add to combat rolls for a Token and places it by initiative, any time', () => {
    const session = arena([10, 3, 7])
    place(session, goblin, 150)
    place(session, ogre, 450)
    const late = place(session, goblin, 250)
    session.dispatch({ type: 'startCombat', tokenIds: session.dmModel().tokens.filter((t) => t.id !== late).map((t) => t.id) })

    session.dispatch({ type: 'addToCombat', tokenIds: [late] })

    expect(order(session)).toEqual(['Goblin 1', 'Goblin 2', 'Ogre 1'])
    expect(session.dmModel().tokens.find((t) => t.id === late)!.combatantId).toBe(combatant(session, 'Goblin 2').id)
  })

  it('deleting a Token takes it out of the Combat, passing its turn on', () => {
    const session = arena([10, 3])
    const g1 = place(session, goblin, 150)
    place(session, ogre, 450)
    session.dispatch({ type: 'startCombat' })

    session.dispatch({ type: 'removeToken', tokenId: g1 })

    expect(order(session)).toEqual(['Ogre 1'])
    expect(active(session)).toEqual(['Ogre 1'])
  })
})

describe('the combat tracker shares the one Undo history', () => {
  it('undoes and redoes HP, turn and order changes one at a time', () => {
    const session = arena([10, 3])
    const g1 = place(session, goblin, 150)
    place(session, ogre, 450)
    session.dispatch({ type: 'startCombat' })
    session.dispatch({ type: 'changeHp', tokenId: g1, delta: -4 })
    session.dispatch({ type: 'nextTurn' })
    session.dispatch({ type: 'moveCombatant', combatantId: combatant(session, 'Ogre 1').id, toIndex: 0 })

    session.dispatch({ type: 'undo' })
    expect(order(session)).toEqual(['Goblin 1', 'Ogre 1'])
    session.dispatch({ type: 'undo' })
    expect(active(session)).toEqual(['Goblin 1'])
    session.dispatch({ type: 'undo' })
    expect(combatant(session, 'Goblin 1').hp!.current).toBe(7)
    session.dispatch({ type: 'undo' })
    expect(session.dmModel().combat).toBeNull()

    for (let i = 0; i < 4; i++) session.dispatch({ type: 'redo' })
    expect(combatant(session, 'Goblin 1').hp!.current).toBe(3)
    expect(active(session)).toEqual(['Ogre 1'])
    expect(order(session)).toEqual(['Ogre 1', 'Goblin 1'])
  })
})

describe('saving and reopening a Combat', () => {
  it('reopens on the same Round and turn, with HP, order and PCs', () => {
    const session = arena([10, 3, 8])
    const g1 = place(session, goblin, 150)
    place(session, ogre, 450)
    session.dispatch({ type: 'addPc', name: 'Aria' })
    session.dispatch({ type: 'startCombat' })
    session.dispatch({ type: 'setInitiative', combatantId: combatant(session, 'Aria').id, initiative: 4 })
    session.dispatch({ type: 'changeHp', tokenId: g1, delta: -5 })
    session.dispatch({ type: 'setHealthHidden', combatantId: combatant(session, 'Ogre 1').id, hidden: true })
    for (let i = 0; i < 5; i++) session.dispatch({ type: 'nextTurn' })
    const before = session.dmModel()
    expect([before.combat!.round, active(session)]).toEqual([2, ['Ogre 1']])

    const reopened = Session.load(session.save(), { rollD20: dice(8) })

    expect(reopened.dmModel().combat).toEqual(before.combat)
    expect(reopened.dmModel().pcs).toEqual(before.pcs)
    expect(reopened.dmModel().tokens).toEqual(before.tokens)
    // Ids keep counting on, and Next turn carries on from where it was.
    reopened.dispatch({ type: 'nextTurn' })
    expect([reopened.dmModel().combat!.round, active(reopened)]).toEqual([3, ['Goblin 1']])
    const g2 = place(reopened, goblin, 250)
    reopened.dispatch({ type: 'addToCombat', tokenIds: [g2] })
    expect(new Set(reopened.dmModel().combat!.combatants.map((c) => c.id)).size).toBe(4)
  })

  it('keeps PCs and HP in the Project after End combat', () => {
    const session = arena([10])
    const g1 = place(session, goblin, 150)
    session.dispatch({ type: 'addPc', name: 'Aria' })
    session.dispatch({ type: 'startCombat' })
    session.dispatch({ type: 'changeHp', tokenId: g1, delta: -5 })
    session.dispatch({ type: 'endCombat' })

    const reopened = Session.load(session.save())

    expect(reopened.dmModel().combat).toBeNull()
    expect(reopened.dmModel().pcs.map((p) => p.name)).toEqual(['Aria'])
    expect(reopened.dmModel().tokens[0].hp.current).toBe(2)
  })

  it('opens a format 8 Project with no Combat, PCs or HP changes', () => {
    const session = arena()
    place(session, goblin, 150)
    const files = format11Files(session.save())
    const json = JSON.parse(strFromU8(files['project.json']))
    expect(json.formatVersion).toBeGreaterThanOrEqual(9)
    const { combat: _c, pcs: _p, tokenHp: _h, ...v8Prep } = json.state.prep
    files['project.json'] = strToU8(JSON.stringify({ ...json, formatVersion: 8, state: { ...json.state, prep: v8Prep } }))

    const loaded = Session.load(zipSync(files))

    expect(loaded.dmModel().combat).toBeNull()
    expect(loaded.dmModel().pcs).toEqual([])
    expect(loaded.dmModel().tokens[0].hp).toEqual({ current: 7, max: 7, temp: 0 })
  })
})

describe('the tracker is live', () => {
  it('never makes an Unsent Change, and Revert leaves it alone', () => {
    const session = arena([10, 3])
    const g1 = place(session, goblin, 150)
    place(session, ogre, 450)
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'startCombat' })
    session.dispatch({ type: 'changeHp', tokenId: g1, delta: -4 })
    session.dispatch({ type: 'nextTurn' })
    expect(session.dmModel().unsent.count).toBe(0)

    session.dispatch({ type: 'moveToken', tokenId: g1, to: { x: 650, y: 650 } })
    session.dispatch({ type: 'revert' })

    expect(active(session)).toEqual(['Ogre 1'])
    expect(combatant(session, 'Goblin 1').hp!.current).toBe(3)
  })

  it('Revert takes out a Combatant whose Token players have not been Sent', () => {
    const session = arena([10, 3])
    place(session, goblin, 150)
    session.dispatch({ type: 'send' })
    place(session, ogre, 450)
    session.dispatch({ type: 'startCombat' })

    session.dispatch({ type: 'revert' })

    expect(order(session)).toEqual(['Goblin 1'])
  })
})

describe('adding a PC during Combat (#271)', () => {
  /** Goblin 1 at 12, Ogre 1 at 2, with Ogre 1's turn up in Round 1. */
  function midRound() {
    const session = arena([10, 3])
    place(session, goblin, 150)
    place(session, ogre, 450)
    session.dispatch({ type: 'startCombat' })
    session.dispatch({ type: 'nextTurn' })
    return session
  }

  it('Add PC with an initiative places the PC by it and keeps the current turn; one undo takes it out', () => {
    const session = midRound()

    session.dispatch({ type: 'addPc', name: 'Aria', initiative: 8 })

    expect(session.dmModel().combat!.combatants.map((c) => [c.name, c.initiative])).toEqual([
      ['Goblin 1', 12],
      ['Aria', 8],
      ['Ogre 1', 2],
    ])
    expect(active(session)).toEqual(['Ogre 1'])
    session.dispatch({ type: 'undo' })
    expect(order(session)).toEqual(['Goblin 1', 'Ogre 1'])
    expect(session.dmModel().pcs).toEqual([])
  })

  it('Add PC with no initiative joins last with none', () => {
    const session = midRound()

    session.dispatch({ type: 'addPc', name: 'Aria' })

    expect(combatant(session, 'Aria').initiative).toBeNull()
    expect(order(session)).toEqual(['Goblin 1', 'Ogre 1', 'Aria'])
  })

  it('a PC added above the current turn has its first turn next Round', () => {
    const session = midRound()
    session.dispatch({ type: 'addPc', name: 'Aria', initiative: 20 })

    session.dispatch({ type: 'nextTurn' })

    expect([session.dmModel().combat!.round, active(session)]).toEqual([2, ['Aria']])
  })

  it('refuses an initiative that is not a whole number', () => {
    const session = midRound()
    expect(() => session.dispatch({ type: 'addPc', name: 'Aria', initiative: 1.5 })).toThrow(/whole number/)
  })
})

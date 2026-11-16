import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import type { StatBlock } from './library'
import { Session } from './session'
import { fakePng, format11Files } from './testing'

// Dex 14 (+2), Dex 15 (+2) with an initiative bonus of +5, Dex 8 (-1).
const goblin: StatBlock = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } }
const wolf: StatBlock = { id: 'wolf', name: 'Wolf', size: 'medium', ac: 13, hp: 11, speed: '40 ft.', abilities: { str: 12, dex: 15, con: 12, int: 3, wis: 12, cha: 6 }, initiativeBonus: 5 }
const ogre: StatBlock = { id: 'ogre', name: 'Ogre', size: 'large', ac: 11, hp: 59, speed: '40 ft.', abilities: { str: 19, dex: 8, con: 16, int: 5, wis: 7, cha: 7 } }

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

const combat = (session: Session) => session.dmModel().combat!
const order = (session: Session) => combat(session).combatants.map((c) => c.name)
const initiatives = (session: Session) => combat(session).combatants.map((c) => [c.name, c.initiative])
const id = (session: Session, name: string) => combat(session).combatants.find((c) => c.name === name)!.id
const active = (session: Session) => combat(session).combatants.find((c) => c.active)?.name ?? null
const groups = (session: Session) => combat(session).groups.map((g) => ({ name: g.name, members: g.memberIds.map((m) => combat(session).combatants.find((c) => c.id === m)!.name) }))

/** Goblin 1, Ogre 1, Wolf 1, Goblin 2 and Aria; the first d20s are 13, 11 and 0, then `extraRolls`. */
function fight(extraRolls: number[] = []) {
  const session = arena([13, 11, 0, ...extraRolls])
  place(session, goblin, 150)
  place(session, ogre, 350)
  place(session, wolf, 550)
  place(session, goblin, 750)
  session.dispatch({ type: 'addPc', name: 'Aria' })
  return session
}

/** Combat with Goblin 1 (13 + 2 = 15), Ogre 1 (11 - 1 = 10), Wolf 1 (0 + 5 = 5), Goblin 2 (0 + 2 = 2) and Aria (none yet). */
function startFight(extraRolls: number[] = []) {
  const session = fight([0, ...extraRolls])
  session.dispatch({ type: 'startCombat' })
  return session
}

describe('making a Group (ADR-0015)', () => {
  it('rolls once for the Group: d20 + the average of its members’ modifiers, rounded up, and puts the members together by it', () => {
    const session = startFight([7])
    expect(order(session)).toEqual(['Goblin 1', 'Ogre 1', 'Wolf 1', 'Goblin 2', 'Aria'])

    session.dispatch({ type: 'groupCombatants', combatantIds: [id(session, 'Goblin 2'), id(session, 'Wolf 1'), id(session, 'Goblin 1')] })

    // (2 + 5 + 2) / 3 = 3, so 7 + 3 = 10: a tie with the Ogre, which its first member wins on Dex. Members keep their order.
    expect(initiatives(session)).toEqual([
      ['Goblin 1', 10],
      ['Wolf 1', 10],
      ['Goblin 2', 10],
      ['Ogre 1', 10],
      ['Aria', null],
    ])
    expect(groups(session)).toEqual([{ name: 'Goblins & Wolf', members: ['Goblin 1', 'Wolf 1', 'Goblin 2'] }])
    expect(combat(session).combatants.map((c) => c.groupId !== null)).toEqual([true, true, true, false, false])
  })

  it('takes monsters only, two or more', () => {
    const session = startFight()
    expect(() => session.dispatch({ type: 'groupCombatants', combatantIds: [id(session, 'Goblin 1')] })).toThrow(/two or more/)
    expect(() => session.dispatch({ type: 'groupCombatants', combatantIds: [id(session, 'Goblin 1'), id(session, 'Aria')] })).toThrow(/monsters/)
  })

  it('is undone in one step', () => {
    const session = startFight([7])
    session.dispatch({ type: 'groupCombatants', combatantIds: [id(session, 'Goblin 1'), id(session, 'Goblin 2')] })
    session.dispatch({ type: 'undo' })
    expect(combat(session).groups).toEqual([])
    expect(order(session)).toEqual(['Goblin 1', 'Ogre 1', 'Wolf 1', 'Goblin 2', 'Aria'])
  })

  it('can be renamed; an empty name goes back to the default', () => {
    const session = startFight([7])
    session.dispatch({ type: 'groupCombatants', combatantIds: [id(session, 'Goblin 1'), id(session, 'Goblin 2')] })
    const groupId = combat(session).groups[0].id
    session.dispatch({ type: 'renameGroup', groupId, name: ' Ambushers ' })
    expect(combat(session).groups[0]).toMatchObject({ name: 'Ambushers', defaultName: 'Goblins' })
    session.dispatch({ type: 'renameGroup', groupId, name: '' })
    expect(combat(session).groups[0].name).toBe('Goblins')
  })

  it('has one editable initiative, which moves the whole Group', () => {
    const session = startFight([7])
    session.dispatch({ type: 'groupCombatants', combatantIds: [id(session, 'Goblin 1'), id(session, 'Goblin 2')] })
    session.dispatch({ type: 'setInitiative', combatantId: id(session, 'Goblin 2'), initiative: 1 })
    expect(initiatives(session)).toEqual([
      ['Ogre 1', 10],
      ['Wolf 1', 5],
      ['Goblin 1', 1],
      ['Goblin 2', 1],
      ['Aria', null],
    ])
    expect(combat(session).groups[0].initiative).toBe(1)
  })

  it('can start with Combat: each Group given rolls once', () => {
    const session = fight()
    const [, , w1, g2] = session.dmModel().tokens.map((t) => t.id)
    session.dispatch({ type: 'startCombat', groups: [{ tokenIds: [w1, g2] }] })
    // Goblin 1 13 + 2, Ogre 1 11 - 1; Wolf 1 and Goblin 2 one d20: 0 + (5 + 2) / 2 rounded up = 4.
    expect(initiatives(session)).toEqual([
      ['Goblin 1', 15],
      ['Ogre 1', 10],
      ['Wolf 1', 4],
      ['Goblin 2', 4],
      ['Aria', null],
    ])
    expect(groups(session)).toEqual([{ name: 'Wolf & Goblin', members: ['Wolf 1', 'Goblin 2'] }])
  })
})

/** startFight with Goblin 1, Wolf 1 and Goblin 2 grouped on a d20 of 7: Goblin 1, Wolf 1, Goblin 2 (10), Ogre 1 (10), Aria. */
function groupedFight() {
  const session = startFight([7])
  session.dispatch({ type: 'groupCombatants', combatantIds: [id(session, 'Goblin 1'), id(session, 'Wolf 1'), id(session, 'Goblin 2')] })
  return session
}

const tokenOf = (session: Session, name: string) => combat(session).combatants.find((c) => c.name === name)!.tokenId!

describe("a Group's turns (ADR-0015)", () => {
  it('gives each member its own turn: Next walks through the living members, then on; Previous walks back', () => {
    const session = groupedFight()
    session.dispatch({ type: 'changeHp', tokenId: tokenOf(session, 'Wolf 1'), delta: -99 })
    expect(active(session)).toBe('Goblin 1')
    expect(combat(session).groups[0].active).toBe(true)
    session.dispatch({ type: 'nextTurn' })
    expect(active(session)).toBe('Goblin 2') // Wolf 1 is Dead
    expect(combat(session).groups[0].active).toBe(true)
    session.dispatch({ type: 'nextTurn' })
    expect(active(session)).toBe('Ogre 1')
    expect(combat(session).groups[0].active).toBe(false)
    session.dispatch({ type: 'previousTurn' })
    expect(active(session)).toBe('Goblin 2')
    session.dispatch({ type: 'previousTurn' })
    expect(active(session)).toBe('Goblin 1')
  })

  it('starts on the first living member when the Group’s turn comes', () => {
    const session = groupedFight()
    session.dispatch({ type: 'changeHp', tokenId: tokenOf(session, 'Goblin 1'), delta: -99 })
    // Wolf 1, Goblin 2, Ogre 1, Aria, then Round 2.
    for (let i = 0; i < 5; i++) session.dispatch({ type: 'nextTurn' })
    expect(combat(session).round).toBe(2)
    expect(active(session)).toBe('Wolf 1')
  })

  it('ends a Condition at the end of one member’s turn, not the Group’s', () => {
    const session = groupedFight()
    session.dispatch({ type: 'addCondition', combatantId: id(session, 'Goblin 2'), condition: 'poisoned', ends: { combatantId: id(session, 'Goblin 1'), at: 'end', rounds: 1 } })
    const conditions = () => combat(session).combatants.find((c) => c.name === 'Goblin 2')!.conditions.length
    for (let i = 0; i < 4; i++) session.dispatch({ type: 'nextTurn' })
    session.dispatch({ type: 'nextTurn' })
    expect([combat(session).round, active(session)]).toEqual([2, 'Goblin 1'])
    expect(conditions()).toBe(1)
    session.dispatch({ type: 'nextTurn' })
    expect(active(session)).toBe('Wolf 1')
    expect(conditions()).toBe(0)
  })
})

describe("a Group's members (ADR-0015)", () => {
  it('joining takes the Group’s initiative and goes after its last member', () => {
    const session = startFight([7])
    session.dispatch({ type: 'groupCombatants', combatantIds: [id(session, 'Goblin 1'), id(session, 'Goblin 2')] })
    session.dispatch({ type: 'joinGroup', groupId: combat(session).groups[0].id, combatantId: id(session, 'Ogre 1') })
    expect(initiatives(session)).toEqual([
      ['Goblin 1', 9],
      ['Goblin 2', 9],
      ['Ogre 1', 9],
      ['Wolf 1', 5],
      ['Aria', null],
    ])
    expect(groups(session)).toEqual([{ name: 'Goblins & Ogre', members: ['Goblin 1', 'Goblin 2', 'Ogre 1'] }])
  })

  it('leaving puts the monster right after the Group, keeping its initiative', () => {
    const session = groupedFight()
    session.dispatch({ type: 'leaveGroup', combatantId: id(session, 'Goblin 1') })
    expect(order(session)).toEqual(['Wolf 1', 'Goblin 2', 'Goblin 1', 'Ogre 1', 'Aria'])
    expect(combat(session).combatants.find((c) => c.name === 'Goblin 1')).toMatchObject({ initiative: 10, groupId: null })
    expect(groups(session)).toEqual([{ name: 'Wolf & Goblin', members: ['Wolf 1', 'Goblin 2'] }])
  })

  it('a Group left with one member ends', () => {
    const session = groupedFight()
    session.dispatch({ type: 'leaveGroup', combatantId: id(session, 'Goblin 1') })
    session.dispatch({ type: 'removeCombatant', combatantId: id(session, 'Wolf 1') })
    expect(combat(session).groups).toEqual([])
    expect(combat(session).combatants.every((c) => c.groupId === null)).toBe(true)
  })

  it('dragging a member out of its Group (ADR-0018) takes it out where it was dropped, keeping its initiative', () => {
    const session = groupedFight()
    session.dispatch({ type: 'moveCombatant', combatantId: id(session, 'Goblin 1'), toIndex: 4, groupId: null })
    expect(order(session)).toEqual(['Wolf 1', 'Goblin 2', 'Ogre 1', 'Aria', 'Goblin 1'])
    expect(groups(session)[0].members).toEqual(['Wolf 1', 'Goblin 2'])
    expect(combat(session).combatants.find((c) => c.name === 'Goblin 1')).toMatchObject({ initiative: 10, groupId: null })
  })

  it('a monster dragged into a Group joins it there, taking its initiative', () => {
    const session = groupedFight()
    session.dispatch({ type: 'setInitiative', combatantId: id(session, 'Ogre 1'), initiative: 3 })
    session.dispatch({ type: 'moveCombatant', combatantId: id(session, 'Ogre 1'), toIndex: 1, groupId: combat(session).groups[0].id })
    expect(groups(session)[0].members).toEqual(['Goblin 1', 'Ogre 1', 'Wolf 1', 'Goblin 2'])
    expect(combat(session).combatants.find((c) => c.name === 'Ogre 1')!.initiative).toBe(10)
  })

  it('a drop that would split a Group, or put a PC in one, is refused', () => {
    const session = groupedFight()
    expect(() => session.dispatch({ type: 'moveCombatant', combatantId: id(session, 'Aria'), toIndex: 1 })).toThrow(/together/)
    expect(() => session.dispatch({ type: 'moveCombatant', combatantId: id(session, 'Aria'), toIndex: 1, groupId: combat(session).groups[0].id })).toThrow(/monsters/)
    expect(order(session)).toEqual(['Goblin 1', 'Wolf 1', 'Goblin 2', 'Ogre 1', 'Aria'])
  })

  it('reordering members within the Group keeps them in it', () => {
    const session = groupedFight()
    session.dispatch({ type: 'moveCombatant', combatantId: id(session, 'Goblin 2'), toIndex: 0 })
    expect(groups(session)[0].members).toEqual(['Goblin 2', 'Goblin 1', 'Wolf 1'])
  })

  it('a whole Group moves as one block, keeping its order, initiative and the active turn (ADR-0018)', () => {
    const session = groupedFight()
    session.dispatch({ type: 'nextTurn' })
    expect(active(session)).toBe('Wolf 1')
    session.dispatch({ type: 'moveGroup', groupId: combat(session).groups[0].id, toIndex: 2 })
    expect(order(session)).toEqual(['Ogre 1', 'Aria', 'Goblin 1', 'Wolf 1', 'Goblin 2'])
    expect(active(session)).toBe('Wolf 1')
    expect(initiatives(session).slice(2)).toEqual([
      ['Goblin 1', 10],
      ['Wolf 1', 10],
      ['Goblin 2', 10],
    ])
    session.dispatch({ type: 'undo' })
    expect(order(session)).toEqual(['Goblin 1', 'Wolf 1', 'Goblin 2', 'Ogre 1', 'Aria'])
  })

  it('Ungroup splits it; members keep their initiative and places', () => {
    const session = groupedFight()
    session.dispatch({ type: 'ungroup', groupId: combat(session).groups[0].id })
    expect(combat(session).groups).toEqual([])
    expect(initiatives(session)).toEqual([
      ['Goblin 1', 10],
      ['Wolf 1', 10],
      ['Goblin 2', 10],
      ['Ogre 1', 10],
      ['Aria', null],
    ])
  })

  it('deleting a member’s Token takes it out of the Group', () => {
    const session = groupedFight()
    session.dispatch({ type: 'removeToken', tokenId: tokenOf(session, 'Wolf 1') })
    expect(groups(session)).toEqual([{ name: 'Goblins', members: ['Goblin 1', 'Goblin 2'] }])
  })
})

describe('Groups and the Project (ADR-0015)', () => {
  it('dissolve at End combat', () => {
    const session = groupedFight()
    session.dispatch({ type: 'endCombat' })
    expect(session.dmModel().combat).toBeNull()
    session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 950, y: 950 } })
    expect(JSON.stringify(session.dmModel())).not.toContain('group-')
  })

  it('are saved with the Project', () => {
    const session = groupedFight()
    session.dispatch({ type: 'renameGroup', groupId: combat(session).groups[0].id, name: 'Pack' })
    const loaded = Session.load(session.save())
    expect(loaded.dmModel().combat!.groups.map((g) => [g.name, g.memberIds.length])).toEqual([['Pack', 3]])
  })
})

describe('opening a Project from before Groups (format 10)', () => {
  /** A saved Combat of Goblin 1 and 2 (12) then Ogre 1 (2), as format 10 stored it, with `grouped` set as given. */
  function format10(grouped: boolean) {
    const session = arena([10, 10, 3])
    place(session, goblin, 150)
    place(session, goblin, 250)
    place(session, ogre, 450)
    session.dispatch({ type: 'startCombat' })
    const files = format11Files(session.save())
    const json = JSON.parse(strFromU8(files['project.json']))
    expect(json.formatVersion).toBe(11)
    json.state.prep.combat.grouped = grouped
    files['project.json'] = strToU8(JSON.stringify({ ...json, formatVersion: 10 }))
    return Session.load(zipSync(files))
  }

  it('turns a "group by Stat Block" Combat’s runs of one Stat Block into Groups', () => {
    const loaded = format10(true)
    expect(groups(loaded)).toEqual([{ name: 'Goblins', members: ['Goblin 1', 'Goblin 2'] }])
    expect(JSON.parse(strFromU8(unzipSync(loaded.save())['project.json'])).state.prep.combat.grouped).toBeUndefined()
    // New ids do not clash with the Group's.
    const pc = loaded.dispatch({ type: 'addPc', name: 'Aria' }).createdId!
    expect(loaded.dmModel().combat!.groups.map((g) => g.id)).not.toContain(pc)
  })

  it('makes no Groups in an ungrouped Combat', () => {
    expect(format10(false).dmModel().combat!.groups).toEqual([])
  })
})

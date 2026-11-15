// The Start combat screen's command (ADR-0015): who takes part, initiatives set up front, the Lair, and Tokens placed
// during Combat joining by themselves with a "new" mark.
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import type { StatBlock } from './library'
import { Session } from './session'
import { fakePng } from './testing'

const goblin: StatBlock = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } }
const ogre: StatBlock = { id: 'ogre', name: 'Ogre', size: 'large', ac: 11, hp: 59, speed: '40 ft.', abilities: { str: 19, dex: 8, con: 16, int: 5, wis: 7, cha: 7 } }
const dragon: StatBlock = { ...ogre, id: 'dragon', name: 'Dragon', lairActions: [{ name: 'Tremor', text: 'The ground shakes.' }] }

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
  return session
}

const place = (session: Session, statBlock: StatBlock, x: number) => session.dispatch({ type: 'addToken', statBlock, at: { x, y: 150 } }).createdId!
const pc = (session: Session, name: string) => {
  session.dispatch({ type: 'addPc', name })
  return session.dmModel().pcs.find((p) => p.name === name)!.id
}
const initiatives = (session: Session) => session.dmModel().combat!.combatants.map((c) => [c.name, c.initiative])
const view = (session: Session, name: string) => session.dmModel().combat!.combatants.find((c) => c.name === name)!

describe('Start combat with the set-up from the Start combat screen', () => {
  it('uses the initiatives given for monsters and PCs instead of rolling', () => {
    const session = arena([])
    const g1 = place(session, goblin, 150)
    const o1 = place(session, ogre, 450)
    const aria = pc(session, 'Aria')

    session.dispatch({ type: 'startCombat', tokenIds: [g1, o1], initiatives: { [g1]: 4, [o1]: 17, [aria]: 12 } })

    expect(initiatives(session)).toEqual([
      ['Ogre 1', 17],
      ['Aria', 12],
      ['Goblin 1', 4],
    ])
  })

  it("uses a Group's given initiative for all its members", () => {
    const session = arena([])
    const g1 = place(session, goblin, 150)
    const g2 = place(session, goblin, 250)
    const o1 = place(session, ogre, 450)

    session.dispatch({ type: 'startCombat', tokenIds: [o1], groups: [{ tokenIds: [g1, g2], initiative: 9 }], initiatives: { [o1]: 3 } })

    expect(initiatives(session)).toEqual([
      ['Goblin 1', 9],
      ['Goblin 2', 9],
      ['Ogre 1', 3],
    ])
  })

  it('takes only the PCs named, when PCs are named; the others stay out of the Combat', () => {
    const session = arena([10])
    const g1 = place(session, goblin, 150)
    pc(session, 'Aria')
    const bram = pc(session, 'Bram')

    session.dispatch({ type: 'startCombat', tokenIds: [g1], pcIds: [bram] })

    expect(initiatives(session)).toEqual([
      ['Goblin 1', 12],
      ['Bram', null],
    ])
    expect(session.dmModel().pcs.map((p) => [p.name, p.inCombat])).toEqual([
      ['Aria', false],
      ['Bram', true],
    ])
  })

  it('leaves the Lair out when told to, though a Token brings lair actions', () => {
    const session = arena([10])
    const d1 = place(session, dragon, 150)

    session.dispatch({ type: 'startCombat', tokenIds: [d1], lair: false })

    expect(initiatives(session)).toEqual([['Dragon 1', 9]])
  })

  it('keeps a Lair left out at Begin out when Tokens with lair actions join later, until the DM brings it in', () => {
    const session = arena([10, 4, 6])
    const d1 = place(session, dragon, 150)
    const d2 = place(session, dragon, 350)
    session.dispatch({ type: 'startCombat', tokenIds: [d1], lair: false })

    session.dispatch({ type: 'addToCombat', tokenIds: [d2] })
    place(session, dragon, 550)
    session.dispatch({ type: 'addLairAction', name: 'Fog', text: 'Fog fills the cave.' })
    expect(initiatives(session).map(([name]) => name)).not.toContain('Lair')

    session.dispatch({ type: 'addToCombat', lair: true })
    expect(initiatives(session)[0]).toEqual(['Lair', 20])
  })

  it('brings in the Lair by default when a Token brings lair actions', () => {
    const session = arena([10])
    place(session, dragon, 150)

    session.dispatch({ type: 'startCombat' })

    expect(initiatives(session)).toEqual([
      ['Lair', 20],
      ['Dragon 1', 9],
    ])
  })
})

describe('Begin keeps the order the DM dragged on the Start combat screen (ADR-0016)', () => {
  it('starts the turn order as given, the Lair and a Group included, keeping every initiative', () => {
    const session = arena([])
    const d1 = place(session, dragon, 150)
    const g1 = place(session, goblin, 250)
    const g2 = place(session, goblin, 350)
    const aria = pc(session, 'Aria')
    const bram = pc(session, 'Bram')

    session.dispatch({
      type: 'startCombat',
      tokenIds: [d1],
      pcIds: [aria, bram],
      groups: [{ tokenIds: [g1, g2], initiative: 15 }],
      initiatives: { [d1]: 18, [aria]: 3 },
      order: [aria, g1, g2, 'lair', d1, bram],
    })

    expect(initiatives(session)).toEqual([
      ['Aria', 3],
      ['Goblin 1', 15],
      ['Goblin 2', 15],
      ['Lair', 20],
      ['Dragon 1', 18],
      ['Bram', null],
    ])
    expect(session.dmModel().combat!.combatants.find((c) => c.active)?.name).toBe('Aria')
  })

  it('places anyone the order leaves out by initiative', () => {
    const session = arena([])
    const d1 = place(session, dragon, 150)
    const o1 = place(session, ogre, 450)

    session.dispatch({ type: 'startCombat', tokenIds: [d1, o1], initiatives: { [d1]: 5, [o1]: 25 }, order: [d1, o1] })

    expect(initiatives(session)).toEqual([
      ['Dragon 1', 5],
      ['Ogre 1', 25],
      ['Lair', 20],
    ])
  })
})

describe('Tokens placed during Combat (ADR-0015)', () => {
  it('join at once with a rolled initiative and a "new" mark', () => {
    const session = arena([10, 5])
    place(session, goblin, 150)
    session.dispatch({ type: 'startCombat' })

    place(session, ogre, 450)

    expect(initiatives(session)).toEqual([
      ['Goblin 1', 12],
      ['Ogre 1', 4],
    ])
    expect(view(session, 'Ogre 1').isNew).toBe(true)
    expect(view(session, 'Goblin 1').isNew).toBe(false)
  })

  it('Undo takes the Token and its joining back together', () => {
    const session = arena([10, 5])
    place(session, goblin, 150)
    session.dispatch({ type: 'startCombat' })
    place(session, ogre, 450)

    session.dispatch({ type: 'undo' })

    expect(initiatives(session)).toEqual([['Goblin 1', 12]])
    expect(session.dmModel().tokens).toHaveLength(1)
  })

  it('outside Combat, a placed Token joins nothing', () => {
    const session = arena([])
    place(session, goblin, 150)
    expect(session.dmModel().combat).toBeNull()
  })

  it.each([
    ['setting its initiative', (s: Session, id: string) => s.dispatch({ type: 'setInitiative', combatantId: id, initiative: 15 })],
    ['dragging it in the turn order', (s: Session, id: string) => s.dispatch({ type: 'moveCombatant', combatantId: id, toIndex: 0 })],
    ['damaging it', (s: Session, _id: string, tokenId: string) => s.dispatch({ type: 'changeHp', tokenId, delta: -3 })],
    ['giving it a Condition', (s: Session, id: string) => s.dispatch({ type: 'addCondition', combatantId: id, condition: 'prone' })],
    ['renaming its Token', (s: Session, _id: string, tokenId: string) => s.dispatch({ type: 'updateToken', tokenId, changes: { name: 'Big Ogre' } })],
  ])('lose the "new" mark once the DM changes them: %s', (_what, change) => {
    const session = arena([10, 5])
    place(session, goblin, 150)
    session.dispatch({ type: 'startCombat' })
    const o1 = place(session, ogre, 450)
    const id = view(session, 'Ogre 1').id

    change(session, id, o1)

    expect(session.dmModel().combat!.combatants.find((c) => c.id === id)!.isNew).toBe(false)
  })

  it('keep the "new" mark when only moved on the Map, and Undo of a change brings the mark back', () => {
    const session = arena([10, 5])
    place(session, goblin, 150)
    session.dispatch({ type: 'startCombat' })
    const o1 = place(session, ogre, 450)
    session.dispatch({ type: 'moveToken', tokenId: o1, to: { x: 650, y: 150 } })
    expect(view(session, 'Ogre 1').isNew).toBe(true)

    session.dispatch({ type: 'setInitiative', combatantId: view(session, 'Ogre 1').id, initiative: 15 })
    session.dispatch({ type: 'undo' })

    expect(view(session, 'Ogre 1').isNew).toBe(true)
  })

  /**
   * Ogre 1 and Ogre 2 in a Group, Ogre 1 with a Prone Condition, both still marked new. Set up through a saved Project,
   * since the DM's own grouping and Conditions clear the mark.
   */
  function newGroupedOgres() {
    const session = arena([10, 5, 6, 7])
    place(session, goblin, 150)
    session.dispatch({ type: 'startCombat' })
    place(session, ogre, 450)
    place(session, ogre, 650)
    session.dispatch({ type: 'groupCombatants', combatantIds: [view(session, 'Ogre 1').id, view(session, 'Ogre 2').id] })
    session.dispatch({ type: 'addCondition', combatantId: view(session, 'Ogre 1').id, condition: 'prone' })
    const files = unzipSync(session.save())
    const json = JSON.parse(strFromU8(files['project.json']))
    for (const c of json.state.prep.combat.combatants) if (c.groupId) c.isNew = true
    files['project.json'] = strToU8(JSON.stringify(json))
    const loaded = Session.load(zipSync(files))
    expect([view(loaded, 'Ogre 1').isNew, view(loaded, 'Ogre 2').isNew]).toEqual([true, true])
    return loaded
  }
  const conditionId = (session: Session) => view(session, 'Ogre 1').conditions[0].id
  const groupId = (session: Session) => session.dmModel().combat!.groups[0].id

  it.each([
    ['taking a Condition off', (s: Session) => s.dispatch({ type: 'removeCondition', conditionId: conditionId(s) }), ['Ogre 1']],
    ['giving a Condition a duration', (s: Session) => s.dispatch({ type: 'setConditionDuration', conditionId: conditionId(s), ends: { combatantId: view(s, 'Goblin 1').id, at: 'end', rounds: 1 } }), ['Ogre 1']],
    ['ungrouping its Group', (s: Session) => s.dispatch({ type: 'ungroup', groupId: groupId(s) }), ['Ogre 1', 'Ogre 2']],
    ['renaming its Group', (s: Session) => s.dispatch({ type: 'renameGroup', groupId: groupId(s), name: 'Brutes' }), ['Ogre 1', 'Ogre 2']],
    ['setting its Group’s initiative', (s: Session) => s.dispatch({ type: 'setInitiative', combatantId: view(s, 'Ogre 1').id, initiative: 18 }), ['Ogre 1', 'Ogre 2']],
  ])('lose the "new" mark once the DM changes them: %s', (_what, change, cleared) => {
    const session = newGroupedOgres()
    change(session)
    expect(['Ogre 1', 'Ogre 2'].filter((name) => !view(session, name).isNew)).toEqual(cleared)
  })
})

// The Start combat screen's command (ADR-0015): who takes part, initiatives set up front, the Lair, and Tokens placed
// during Combat joining by themselves with a "new" mark.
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
})

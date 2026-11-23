import { describe, expect, it } from 'vitest'
import type { StatBlock } from './library'
import { Session } from './session'
import { fakePng } from './testing'

const goblin: StatBlock = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.' }
const wolf: StatBlock = { id: 'wolf', name: 'Wolf', size: 'medium', ac: 13, hp: 11, speed: '40 ft.' }

/** A Square centre on the 100 px Grid, by column and row. */
const sq = (col: number, row: number) => ({ x: col * 100 + 50, y: row * 100 + 50 })

/** A Goblin (initiative 20, goes first) and a Wolf (10) in Combat on a 100 px Grid; the Goblin's turn. */
function inCombat() {
  const session = new Session()
  session.dispatch({ type: 'importImageMap', bytes: fakePng(2000, 2000), name: 'Crypt' })
  session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
  const g = session.dispatch({ type: 'addToken', statBlock: goblin, at: sq(1, 1) }).createdId!
  const w = session.dispatch({ type: 'addToken', statBlock: wolf, at: sq(8, 8) }).createdId!
  session.dispatch({ type: 'startCombat', tokenIds: [g, w], pcIds: [], initiatives: { [g]: 20, [w]: 10 } })
  return { session, g, w }
}

const movedFeet = (session: Session, tokenId: string) => session.dmModel().tokens.find((t) => t.id === tokenId)!.moved?.feet

describe('movement this turn', () => {
  it('counts a Path on the monster\'s own turn, and not on another Combatant\'s', () => {
    const { session, g, w } = inCombat()

    session.dispatch({ type: 'moveTokenAlongPath', tokenId: g, waypoints: [sq(3, 1), sq(4, 2)] })
    session.dispatch({ type: 'moveTokenAlongPath', tokenId: w, waypoints: [sq(8, 6)] })

    expect(movedFeet(session, g)).toBe(15)
    expect(movedFeet(session, w)).toBe(0)
  })

  it('tells the DM Screen whether it is the monster\'s own turn, so a move now would count', () => {
    const { session, g, w } = inCombat()
    const ownTurn = (tokenId: string) => session.dmModel().tokens.find((t) => t.id === tokenId)!.moved?.ownTurn

    expect([ownTurn(g), ownTurn(w)]).toEqual([true, false])
    session.dispatch({ type: 'nextTurn' })
    expect([ownTurn(g), ownTurn(w)]).toEqual([false, true])
  })

  it('counts a drag as the shortest Square route from start to end', () => {
    const { session, g } = inCombat()

    // Two diagonals (5 + 10) and one straight Square.
    session.dispatch({ type: 'moveToken', tokenId: g, to: sq(4, 3) })

    expect(movedFeet(session, g)).toBe(20)
  })

  it('counts each arrow-key step', () => {
    const { session, g } = inCombat()

    session.dispatch({ type: 'nudge', tokenIds: [g], by: { col: 1, row: 0 } })
    session.dispatch({ type: 'nudge', tokenIds: [g], by: { col: 0, row: 1 } })

    expect(movedFeet(session, g)).toBe(10)
  })

  it('carries the diagonal parity on across the turn\'s moves', () => {
    const { session, g } = inCombat()

    session.dispatch({ type: 'moveTokenAlongPath', tokenId: g, waypoints: [sq(2, 2)] })
    session.dispatch({ type: 'moveToken', tokenId: g, to: sq(3, 3) })

    expect(movedFeet(session, g)).toBe(15)
  })

  it('measures an Off-Grid drag in Squares, rounded to 5 ft', () => {
    const { session, g } = inCombat()

    session.dispatch({ type: 'moveToken', tokenId: g, to: { x: 150 + 340, y: 150 }, offGrid: true })

    expect(movedFeet(session, g)).toBe(15)
  })

  it('resets to 0 when its turn starts, and Previous turn brings back the count it had', () => {
    const { session, g } = inCombat()
    session.dispatch({ type: 'moveTokenAlongPath', tokenId: g, waypoints: [sq(4, 1)] })

    session.dispatch({ type: 'nextTurn' })
    expect(movedFeet(session, g)).toBe(15)
    session.dispatch({ type: 'nextTurn' })
    expect(movedFeet(session, g)).toBe(0)

    session.dispatch({ type: 'previousTurn' })
    expect(movedFeet(session, g)).toBe(15)
  })

  it('undo takes a move off the count', () => {
    const { session, g } = inCombat()
    session.dispatch({ type: 'moveTokenAlongPath', tokenId: g, waypoints: [sq(4, 1)] })
    session.dispatch({ type: 'nudge', tokenIds: [g], by: { col: 1, row: 0 } })

    session.dispatch({ type: 'undo' })

    expect(movedFeet(session, g)).toBe(15)
  })

  it('counts Group members separately all through the Group\'s turn', () => {
    const session = new Session()
    session.dispatch({ type: 'importImageMap', bytes: fakePng(2000, 2000), name: 'Crypt' })
    session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
    const a = session.dispatch({ type: 'addToken', statBlock: goblin, at: sq(1, 1) }).createdId!
    const b = session.dispatch({ type: 'addToken', statBlock: goblin, at: sq(1, 5) }).createdId!
    const w = session.dispatch({ type: 'addToken', statBlock: wolf, at: sq(8, 8) }).createdId!
    session.dispatch({ type: 'startCombat', tokenIds: [w], pcIds: [], initiatives: { [w]: 1 }, groups: [{ tokenIds: [a, b], initiative: 20 }] })

    session.dispatch({ type: 'moveTokenAlongPath', tokenId: a, waypoints: [sq(3, 1)] })
    session.dispatch({ type: 'moveTokenAlongPath', tokenId: b, waypoints: [sq(1, 4)] })
    expect([movedFeet(session, a), movedFeet(session, b)]).toEqual([10, 5])

    // The second member's turn is still the Group's: its count carries on.
    session.dispatch({ type: 'nextTurn' })
    session.dispatch({ type: 'moveTokenAlongPath', tokenId: b, waypoints: [sq(1, 3)] })
    expect([movedFeet(session, a), movedFeet(session, b)]).toEqual([10, 10])

    // The Group's next turn starts both afresh.
    session.dispatch({ type: 'nextTurn' })
    session.dispatch({ type: 'nextTurn' })
    expect([movedFeet(session, a), movedFeet(session, b)]).toEqual([0, 0])
  })

  it('is only for monsters in Combat, and never reaches players', () => {
    const { session, g } = inCombat()
    session.dispatch({ type: 'moveTokenAlongPath', tokenId: g, waypoints: [sq(4, 1)] })
    session.dispatch({ type: 'send' })

    expect(JSON.stringify(session.playerModel())).not.toContain('moved')
    session.dispatch({ type: 'endCombat' })
    expect(movedFeet(session, g)).toBeUndefined()
  })
})

import { describe, expect, it } from 'vitest'
import { nextTurn, previousTurn, type Combat, type Combatant } from './combat'
import { boundaryAfter, isDue, turnsLeft, type TurnBoundary } from './turnExpiry'

const monster = (id: string, initiative: number, statBlockId = id): Combatant => ({ id, kind: 'monster', tokenId: `t-${id}`, statBlockId, initiative, dexMod: 0 })

/** A, B, C, D in that order, Round 1, on A's turn. */
function fight(): Combat {
  return { round: 1, activeId: 'a', combatants: [monster('a', 20), monster('b', 15), monster('c', 10), monster('d', 5)] }
}

const alive = () => false

/** Steps Next turn until `boundary` is due; returns the Round and active Combatant then. */
function whenDue(combat: Combat, boundary: TurnBoundary) {
  for (let i = 0; i < 100 && !isDue(combat, boundary); i++) Object.assign(combat, nextTurn(combat, alive))
  return `${combat.round}:${combat.activeId}`
}

describe('turn-boundary expiry', () => {
  it('ends at the start of a later Combatant’s next turn: when that turn starts', () => {
    const combat = fight()
    expect(whenDue(combat, boundaryAfter(combat, 'c', 'start', 1))).toBe('1:c')
  })

  it('ends at the end of a later Combatant’s next turn: when the turn after it starts', () => {
    const combat = fight()
    expect(whenDue(combat, boundaryAfter(combat, 'c', 'end', 1))).toBe('1:d')
  })

  it('ends at the start of an earlier Combatant’s turn in the next Round', () => {
    const combat = fight()
    Object.assign(combat, { activeId: 'c' })
    expect(whenDue(combat, boundaryAfter(combat, 'b', 'start', 1))).toBe('2:b')
  })

  it('ends at the end of an earlier Combatant’s turn in the next Round', () => {
    const combat = fight()
    Object.assign(combat, { activeId: 'c' })
    expect(whenDue(combat, boundaryAfter(combat, 'b', 'end', 1))).toBe('2:c')
  })

  it('on the active Combatant’s own turn, counts from its next turn, not the one being taken', () => {
    const start = fight()
    expect(whenDue(start, boundaryAfter(start, 'a', 'start', 1))).toBe('2:a')
    const end = fight()
    expect(whenDue(end, boundaryAfter(end, 'a', 'end', 1))).toBe('2:b')
  })

  it('the end of the last Combatant’s turn comes when the next Round starts', () => {
    const combat = fight()
    expect(whenDue(combat, boundaryAfter(combat, 'd', 'end', 1))).toBe('2:a')
  })

  it('lasts N Rounds', () => {
    const combat = fight()
    expect(whenDue(combat, boundaryAfter(combat, 'c', 'start', 3))).toBe('3:c')
  })

  it('is not due again once Previous turn steps back before it', () => {
    const combat = fight()
    const boundary = boundaryAfter(combat, 'c', 'start', 1)
    whenDue(combat, boundary)
    Object.assign(combat, previousTurn(combat, alive))
    expect(isDue(combat, boundary)).toBe(false)
  })

  it('follows the Combatant when the turn order is reordered', () => {
    const combat = fight()
    const boundary = boundaryAfter(combat, 'c', 'start', 1)
    // C is dragged to just after A: its turn now comes next.
    combat.combatants = [combat.combatants[0], combat.combatants[2], combat.combatants[1], combat.combatants[3]]
    expect(whenDue(combat, boundary)).toBe('1:c')
  })

  it('is due at once when reordering moved that turn into the past', () => {
    const combat = fight()
    Object.assign(combat, nextTurn(combat, alive)) // B's turn
    const boundary = boundaryAfter(combat, 'c', 'start', 1)
    // C is dragged to the top: its Round 1 turn is behind the active one, so the next step ends it.
    combat.combatants = [combat.combatants[2], combat.combatants[0], combat.combatants[1], combat.combatants[3]]
    expect(isDue(combat, boundary)).toBe(true)
  })

  it('is crossed when the Combatant’s turn is skipped because it is Dead', () => {
    const combat = fight()
    const boundary = boundaryAfter(combat, 'c', 'end', 1)
    Object.assign(combat, nextTurn(combat, (c) => c.id === 'c' || c.id === 'b')) // straight to D
    expect(combat.activeId).toBe('d')
    expect(isDue(combat, boundary)).toBe(true)
  })

  it('counts each Group member’s turn on its own (ADR-0015)', () => {
    const member = (id: string): Combatant => ({ id, kind: 'monster', tokenId: `t-${id}`, statBlockId: 'gob', initiative: 15, dexMod: 0, groupId: 'G' })
    const combat: Combat = { round: 1, activeId: 'a', combatants: [monster('a', 20), member('g1'), member('g2'), monster('d', 5)] }
    expect(whenDue(combat, boundaryAfter(combat, 'g2', 'start', 1))).toBe('1:g2')
    const end: Combat = { ...combat, round: 1, activeId: 'a' }
    expect(whenDue(end, boundaryAfter(end, 'g1', 'end', 1))).toBe('1:g2')
  })

  it('never comes once its Combatant has left the turn order', () => {
    const combat = fight()
    const boundary = boundaryAfter(combat, 'c', 'start', 1)
    combat.combatants = combat.combatants.filter((c) => c.id !== 'c')
    for (let i = 0; i < 12; i++) Object.assign(combat, nextTurn(combat, alive))
    expect(combat.round).toBe(5)
    expect(isDue(combat, boundary)).toBe(false)
  })
})

describe('turns left', () => {
  const next = (combat: Combat) => Object.assign(combat, nextTurn(combat, alive))

  it('counts the ending edge still to come at the end of a later Combatant’s turn, dropping as that turn ends', () => {
    const combat = fight()
    // Petrified, ends at the end of C's turn, 5 Rounds on.
    const boundary = boundaryAfter(combat, 'c', 'end', 5)
    expect(turnsLeft(combat, boundary)).toBe(5)
    next(combat) // B
    expect(turnsLeft(combat, boundary)).toBe(5)
    next(combat) // C: its turn has started, not ended
    expect(turnsLeft(combat, boundary)).toBe(5)
    next(combat) // D: C's turn has ended
    expect(turnsLeft(combat, boundary)).toBe(4)
  })

  it('counts the start of an earlier Combatant’s turn, dropping as it starts, across Round changes', () => {
    const combat = fight()
    Object.assign(combat, { activeId: 'c' })
    const boundary = boundaryAfter(combat, 'b', 'start', 2) // B's turn in Round 3
    expect(turnsLeft(combat, boundary)).toBe(2)
    next(combat) // D
    next(combat) // Round 2, A
    expect(turnsLeft(combat, boundary)).toBe(2)
    next(combat) // Round 2, B: that start has come
    expect(turnsLeft(combat, boundary)).toBe(1)
  })

  it('at (1), the next ending edge makes it due', () => {
    const combat = fight()
    const boundary = boundaryAfter(combat, 'b', 'end', 1)
    expect(turnsLeft(combat, boundary)).toBe(1)
    next(combat) // B
    expect(turnsLeft(combat, boundary)).toBe(1)
    expect(isDue(combat, boundary)).toBe(false)
    next(combat) // C: B's turn has ended
    expect(isDue(combat, boundary)).toBe(true)
  })

  it('on the ending Combatant’s own turn, reads the Rounds chosen: the end of the turn being taken does not count', () => {
    const combat = fight()
    // Petrified, ends at the end of A's turn, 5 Rounds on, set during A's turn.
    const petrified = boundaryAfter(combat, 'a', 'end', 5)
    expect(turnsLeft(combat, petrified)).toBe(5)
    next(combat) // B: the turn it was set in has ended
    expect(turnsLeft(combat, petrified)).toBe(5)
    for (let i = 0; i < 4; i++) next(combat) // Round 2, B: A's next turn has ended
    expect(turnsLeft(combat, petrified)).toBe(4)

    const end = boundaryAfter(fight(), 'a', 'end', 1) // until the end of A's next turn
    const fresh = fight()
    expect(turnsLeft(fresh, end)).toBe(1)
    for (let i = 0; i < 4; i++) next(fresh) // Round 2, A: still (1)
    expect(turnsLeft(fresh, end)).toBe(1)
    expect(isDue(fresh, end)).toBe(false)
    next(fresh) // the next edge removes it
    expect(isDue(fresh, end)).toBe(true)

    next(combat)
    const start = boundaryAfter(combat, 'c', 'start', 1) // on C's turn: the start of its next one
    expect(turnsLeft(combat, start)).toBe(1)
  })

  it('goes back up with Previous turn', () => {
    const combat = fight()
    const boundary = boundaryAfter(combat, 'a', 'start', 3) // A's turn in Round 4
    for (let i = 0; i < 4; i++) next(combat) // Round 2, A
    expect(turnsLeft(combat, boundary)).toBe(2)
    Object.assign(combat, previousTurn(combat, alive)) // Round 1, D
    expect(turnsLeft(combat, boundary)).toBe(3)
  })

  it('has no count once the ending Combatant has left the turn order', () => {
    const combat = fight()
    const boundary = boundaryAfter(combat, 'c', 'start', 2)
    combat.combatants = combat.combatants.filter((c) => c.id !== 'c')
    expect(turnsLeft(combat, boundary)).toBeNull()
  })
})

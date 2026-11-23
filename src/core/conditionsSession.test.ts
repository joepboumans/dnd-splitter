import { describe, expect, it } from 'vitest'
import type { StatBlock } from './library'
import { Session } from './session'
import { fakePng } from './testing'

const goblin: StatBlock = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } }

/**
 * A Session in Combat, all revealed, with Goblins 1-3 (rolling 15, 10, 5 + 2) and the PC Aria on 1: turn order
 * Goblin 1, Goblin 2, Goblin 3, Aria. Round 1, Goblin 1's turn.
 */
function fight() {
  const rolls = [15, 10, 5]
  const session = new Session({ rollD20: () => rolls.shift()! })
  session.dispatch({ type: 'importImageMap', bytes: fakePng(1000, 1000), name: 'Arena' })
  session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
  const all = session.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 1000, y: 1000 } }] }).createdId!
  session.dispatch({ type: 'setRevealed', areaIds: [all], revealed: true })
  for (const x of [150, 350, 550]) session.dispatch({ type: 'addToken', statBlock: goblin, at: { x, y: 150 } })
  session.dispatch({ type: 'addPc', name: 'Aria' })
  session.dispatch({ type: 'startCombat' })
  const id = (name: string) => session.dmModel().combat!.combatants.find((c) => c.name === name)!.id
  session.dispatch({ type: 'setInitiative', combatantId: id('Aria'), initiative: 1 })
  return { session, id }
}

const conditionsOf = (session: Session, name: string) =>
  session
    .dmModel()
    .combat!.combatants.find((c) => c.name === name)!
    .conditions.map((c) => c.label)
const notice = (session: Session) => session.dmModel().combat!.ended.map((e) => (e.kind === 'condition' ? `${e.label} on ${e.combatantName}` : e.label))
const activeName = (session: Session) => session.dmModel().combat!.combatants.find((c) => c.active)!.name

describe('Conditions on Combatants', () => {
  it('toggles the 5e conditions and free-text tags per Combatant', () => {
    const { session, id } = fight()
    const poisoned = session.dispatch({ type: 'addCondition', combatantId: id('Goblin 2'), condition: 'poisoned' }).createdId!
    session.dispatch({ type: 'addCondition', combatantId: id('Goblin 2'), tag: ' Hexed ' })
    session.dispatch({ type: 'addCondition', combatantId: id('Aria'), condition: 'prone' })
    expect(conditionsOf(session, 'Goblin 2')).toEqual(['Poisoned', 'Hexed'])
    expect(conditionsOf(session, 'Aria')).toEqual(['Prone'])

    session.dispatch({ type: 'removeCondition', conditionId: poisoned })
    expect(conditionsOf(session, 'Goblin 2')).toEqual(['Hexed'])
  })

  it('refuses a 5e condition the Combatant already has, an unknown one, or an empty tag', () => {
    const { session, id } = fight()
    session.dispatch({ type: 'addCondition', combatantId: id('Goblin 1'), condition: 'stunned' })
    expect(() => session.dispatch({ type: 'addCondition', combatantId: id('Goblin 1'), condition: 'stunned' })).toThrow()
    expect(() => session.dispatch({ type: 'addCondition', combatantId: id('Goblin 1'), condition: 'sleepy' as never })).toThrow()
    expect(() => session.dispatch({ type: 'addCondition', combatantId: id('Goblin 1'), tag: '  ' })).toThrow()
  })
})

describe('Condition durations', () => {
  it('ends at the start of another Combatant’s turn, removed with a notice naming what ended', () => {
    const { session, id } = fight()
    session.dispatch({ type: 'addCondition', combatantId: id('Goblin 1'), condition: 'frightened', ends: { combatantId: id('Goblin 3'), at: 'start', rounds: 1 } })

    session.dispatch({ type: 'nextTurn' })
    expect(conditionsOf(session, 'Goblin 1')).toEqual(['Frightened'])
    expect(notice(session)).toEqual([])

    session.dispatch({ type: 'nextTurn' })
    expect(activeName(session)).toBe('Goblin 3')
    expect(conditionsOf(session, 'Goblin 1')).toEqual([])
    expect(notice(session)).toEqual(['Frightened on Goblin 1'])

    // The notice stays until the turn moves on again.
    session.dispatch({ type: 'nextTurn' })
    expect(notice(session)).toEqual([])
  })

  it('ends at the end of another Combatant’s turn: when the turn after it starts', () => {
    const { session, id } = fight()
    session.dispatch({ type: 'addCondition', combatantId: id('Aria'), tag: 'Blessed', ends: { combatantId: id('Goblin 2'), at: 'end', rounds: 1 } })

    session.dispatch({ type: 'nextTurn' })
    expect(conditionsOf(session, 'Aria')).toEqual(['Blessed'])
    session.dispatch({ type: 'nextTurn' })
    expect(conditionsOf(session, 'Aria')).toEqual([])
    expect(notice(session)).toEqual(['Blessed on Aria'])
  })

  it('lasts across Rounds: N Rounds from the chosen Combatant’s next turn', () => {
    const { session, id } = fight()
    session.dispatch({ type: 'nextTurn' }) // Goblin 2
    session.dispatch({ type: 'addCondition', combatantId: id('Goblin 3'), condition: 'restrained', ends: { combatantId: id('Goblin 1'), at: 'start', rounds: 2 } })

    // Goblin 1's next turn is in Round 2, so two Rounds end at the start of its turn in Round 3.
    for (let i = 0; i < 6; i++) session.dispatch({ type: 'nextTurn' })
    expect(session.dmModel().combat!.round).toBe(2)
    expect(conditionsOf(session, 'Goblin 3')).toEqual(['Restrained'])
    session.dispatch({ type: 'nextTurn' })
    expect(session.dmModel().combat!.round).toBe(3)
    expect(activeName(session)).toBe('Goblin 1')
    expect(conditionsOf(session, 'Goblin 3')).toEqual([])
    expect(notice(session)).toEqual(['Restrained on Goblin 3'])
  })

  it('still ends at the chosen Combatant’s turn after the turn order is reordered', () => {
    const { session, id } = fight()
    session.dispatch({ type: 'addCondition', combatantId: id('Goblin 1'), condition: 'blinded', ends: { combatantId: id('Aria'), at: 'start', rounds: 1 } })
    session.dispatch({ type: 'moveCombatant', combatantId: id('Aria'), toIndex: 1 })

    session.dispatch({ type: 'nextTurn' })
    expect(activeName(session)).toBe('Aria')
    expect(conditionsOf(session, 'Goblin 1')).toEqual([])
  })

  it('Previous turn brings back a Condition that just expired, and Next turn ends it again', () => {
    const { session, id } = fight()
    session.dispatch({ type: 'addCondition', combatantId: id('Goblin 1'), condition: 'stunned', ends: { combatantId: id('Goblin 2'), at: 'start', rounds: 1 } })
    session.dispatch({ type: 'nextTurn' })
    expect(conditionsOf(session, 'Goblin 1')).toEqual([])

    session.dispatch({ type: 'previousTurn' })
    expect(conditionsOf(session, 'Goblin 1')).toEqual(['Stunned'])
    expect(notice(session)).toEqual([])

    session.dispatch({ type: 'nextTurn' })
    expect(conditionsOf(session, 'Goblin 1')).toEqual([])
  })

  it('can take a duration off, or put one on, later', () => {
    const { session, id } = fight()
    const c = session.dispatch({ type: 'addCondition', combatantId: id('Goblin 1'), condition: 'prone', ends: { combatantId: id('Goblin 2'), at: 'start', rounds: 1 } }).createdId!
    session.dispatch({ type: 'setConditionDuration', conditionId: c, ends: null })
    session.dispatch({ type: 'nextTurn' })
    expect(conditionsOf(session, 'Goblin 1')).toEqual(['Prone'])

    session.dispatch({ type: 'setConditionDuration', conditionId: c, ends: { combatantId: id('Goblin 3'), at: 'start', rounds: 1 } })
    session.dispatch({ type: 'nextTurn' })
    expect(conditionsOf(session, 'Goblin 1')).toEqual([])
  })

  it('shows the DM when a duration ends', () => {
    const { session, id } = fight()
    session.dispatch({ type: 'addCondition', combatantId: id('Goblin 1'), condition: 'charmed', ends: { combatantId: id('Aria'), at: 'end', rounds: 1 } })
    const condition = session.dmModel().combat!.combatants[0].conditions[0]
    expect(condition.ends).toEqual({ combatantId: id('Aria'), combatantName: 'Aria', at: 'end', round: 1 })
  })

  it('a Combatant leaving the Combat takes its Conditions, and durations tied to it are dropped', () => {
    const { session, id } = fight()
    session.dispatch({ type: 'addCondition', combatantId: id('Goblin 2'), condition: 'prone' })
    session.dispatch({ type: 'addCondition', combatantId: id('Goblin 1'), condition: 'grappled', ends: { combatantId: id('Goblin 2'), at: 'end', rounds: 1 } })
    session.dispatch({ type: 'removeCombatant', combatantId: id('Goblin 2') })

    const g1 = session.dmModel().combat!.combatants[0].conditions
    expect(g1.map((c) => [c.label, c.ends])).toEqual([['Grappled', null]])
  })
})

describe('Conditions and the rest of the tracker', () => {
  it('all clear on End combat', () => {
    const { session, id } = fight()
    session.dispatch({ type: 'addCondition', combatantId: id('Goblin 1'), condition: 'prone' })
    session.dispatch({ type: 'endCombat' })
    session.dispatch({ type: 'startCombat' })
    expect(conditionsOf(session, 'Goblin 1')).toEqual([])
  })

  it('are undoable, including an expiry', () => {
    const { session, id } = fight()
    session.dispatch({ type: 'addCondition', combatantId: id('Goblin 1'), condition: 'deafened', ends: { combatantId: id('Goblin 2'), at: 'start', rounds: 1 } })
    session.dispatch({ type: 'nextTurn' })
    session.dispatch({ type: 'undo' })
    expect(conditionsOf(session, 'Goblin 1')).toEqual(['Deafened'])
    session.dispatch({ type: 'undo' })
    expect(conditionsOf(session, 'Goblin 1')).toEqual([])
    session.dispatch({ type: 'redo' })
    expect(conditionsOf(session, 'Goblin 1')).toEqual(['Deafened'])
  })

  it('are saved in the Project with the Combat', () => {
    const { session, id } = fight()
    session.dispatch({ type: 'addCondition', combatantId: id('Goblin 1'), condition: 'invisible', ends: { combatantId: id('Goblin 2'), at: 'start', rounds: 1 } })
    const reopened = Session.load(session.save())
    expect(conditionsOf(reopened, 'Goblin 1')).toEqual(['Invisible'])
    reopened.dispatch({ type: 'nextTurn' })
    expect(conditionsOf(reopened, 'Goblin 1')).toEqual([])
  })
})

describe('turns left', () => {
  const chips = (session: Session, name: string) =>
    session
      .dmModel()
      .combat!.combatants.find((c) => c.name === name)!
      .conditions.map((c) => [c.label, c.turnsLeft])

  it('counts down each Condition with a duration as its ending turn edge passes; none without one', () => {
    const { session, id } = fight()
    session.dispatch({ type: 'addCondition', combatantId: id('Aria'), condition: 'petrified', ends: { combatantId: id('Goblin 2'), at: 'end', rounds: 2 } })
    session.dispatch({ type: 'addCondition', combatantId: id('Aria'), tag: 'Hexed', ends: { combatantId: id('Goblin 2'), at: 'start', rounds: 1 } })
    session.dispatch({ type: 'addCondition', combatantId: id('Aria'), condition: 'prone' })
    expect(chips(session, 'Aria')).toEqual([['Petrified', 2], ['Hexed', 1], ['Prone', null]])

    session.dispatch({ type: 'nextTurn' }) // Goblin 2: Hexed ends
    session.dispatch({ type: 'nextTurn' }) // Goblin 3: Goblin 2's turn has ended
    expect(chips(session, 'Aria')).toEqual([['Petrified', 1], ['Prone', null]])

    session.dispatch({ type: 'previousTurn' }) // Goblin 2 again: Hexed stays ended, at its start
    expect(chips(session, 'Aria')).toEqual([['Petrified', 2], ['Prone', null]])
    session.dispatch({ type: 'previousTurn' }) // Goblin 1
    expect(chips(session, 'Aria')).toEqual([['Petrified', 2], ['Prone', null], ['Hexed', 1]])
  })

  it('has no count once the ending Combatant leaves Combat', () => {
    const { session, id } = fight()
    session.dispatch({ type: 'addCondition', combatantId: id('Aria'), condition: 'stunned', ends: { combatantId: id('Goblin 3'), at: 'start', rounds: 1 } })
    session.dispatch({ type: 'removeCombatant', combatantId: id('Goblin 3') })
    expect(chips(session, 'Aria')).toEqual([['Stunned', null]])
  })
})

describe('what players see', () => {
  it('only the 5e conditions, by Combatant, for Combatants players were Sent; never free-text tags', () => {
    const { session, id } = fight()
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 750, y: 150 } })
    session.dispatch({ type: 'addToCombat', tokenIds: [session.dmModel().tokens.at(-1)!.id] })
    session.dispatch({ type: 'addCondition', combatantId: id('Goblin 1'), condition: 'poisoned' })
    session.dispatch({ type: 'addCondition', combatantId: id('Goblin 1'), tag: 'Marked by the Ranger' })
    session.dispatch({ type: 'addCondition', combatantId: id('Goblin 1'), condition: 'prone' })
    session.dispatch({ type: 'addCondition', combatantId: id('Aria'), condition: 'blinded', ends: { combatantId: id('Aria'), at: 'start', rounds: 3 } })
    session.dispatch({ type: 'addCondition', combatantId: id('Goblin 4'), condition: 'stunned' })

    // Live, without another Send (ADR-0013); Goblin 4's Token has not been Sent yet. Each carries its turns left.
    expect(session.playerModel()!.combatConditions).toEqual({
      [id('Goblin 1')]: [
        { condition: 'poisoned', turnsLeft: null },
        { condition: 'prone', turnsLeft: null },
      ],
      [id('Aria')]: [{ condition: 'blinded', turnsLeft: 3 }],
    })

    session.dispatch({ type: 'endCombat' })
    expect(session.playerModel()!.combatConditions).toEqual({})
  })
})

import { describe, expect, it } from 'vitest'
import type { StatBlock } from './library'
import { Session } from './session'
import { fakePng } from './testing'

const goblin: StatBlock = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 30, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } }

/**
 * A Session in Combat, all revealed, with Goblins 1-3 (rolling 15, 10, 5 + 2; 30 HP each) and the PC Aria on 1: turn
 * order Goblin 1, Goblin 2, Goblin 3, Aria. Round 1, Goblin 1's turn.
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
  const combatant = (name: string) => session.dmModel().combat!.combatants.find((c) => c.name === name)!
  const id = (name: string) => combatant(name).id
  const tokenId = (name: string) => combatant(name).tokenId!
  session.dispatch({ type: 'setInitiative', combatantId: id('Aria'), initiative: 1 })
  return { session, id, tokenId, combatant }
}

const concentrating = (session: Session, name: string) => {
  const c = session.dmModel().combat!.combatants.find((x) => x.name === name)!.concentrating
  return c && { spell: c.spell, turnsLeft: c.turnsLeft }
}
const notices = (session: Session) =>
  session.dmModel().combat!.concentrationNotices.map((n) => (n.kind === 'save' ? `${n.combatantName}: DC ${n.dc}` : `${n.combatantName} ${n.spell ?? '-'}: ${n.markers.map((m) => m.label).join(', ')}`))
/** An Effect Marker cast by `casterTokenId`'s Combatant, lasting 10 Rounds. */
const cast = (session: Session, label: string, casterTokenId: string) =>
  session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 500, y: 500 }, sizeFt: 10, label, duration: { rounds: 10, tokenId: casterTokenId } } }).createdId!
const ended = (session: Session) => session.dmModel().combat!.ended.map((e) => (e.kind === 'effectMarker' ? e.label : `${e.label} on ${e.combatantName}`))

describe('the Concentrating mark', () => {
  it('is set on a monster or a PC, with an optional spell name and duration', () => {
    const { session, id } = fight()
    session.dispatch({ type: 'setConcentration', combatantId: id('Goblin 1'), spell: ' Hold Person ', ends: { combatantId: id('Goblin 1'), at: 'start', rounds: 10 } })
    session.dispatch({ type: 'setConcentration', combatantId: id('Aria') })
    expect(concentrating(session, 'Goblin 1')).toEqual({ spell: 'Hold Person', turnsLeft: 10 })
    expect(concentrating(session, 'Aria')).toEqual({ spell: null, turnsLeft: null })
    expect(concentrating(session, 'Goblin 2')).toBeNull()
  })

  it('replacing it ends the old one, offering the Effect Markers its Token cast for removal', () => {
    const { session, id, tokenId } = fight()
    cast(session, 'Hold Person', tokenId('Goblin 1'))
    cast(session, 'Web', tokenId('Goblin 2'))
    session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 500, y: 500 }, sizeFt: 10, label: 'Fog' } })
    session.dispatch({ type: 'setConcentration', combatantId: id('Goblin 1'), spell: 'Hold Person' })
    expect(notices(session)).toEqual([])

    session.dispatch({ type: 'setConcentration', combatantId: id('Goblin 1'), spell: 'Bane' })
    expect(concentrating(session, 'Goblin 1')).toEqual({ spell: 'Bane', turnsLeft: null })
    expect(notices(session)).toEqual(['Goblin 1 Hold Person: Hold Person'])
    // Nothing is removed by itself.
    expect(session.dmModel().effectMarkers.map((m) => m.label)).toEqual(['Hold Person', 'Web', 'Fog'])
  })

  it('runs out like a Condition: listed in the ended notice, ending the mark; Previous turn brings it back', () => {
    const { session, id, tokenId } = fight()
    cast(session, 'Hold Person', tokenId('Goblin 1'))
    session.dispatch({ type: 'setConcentration', combatantId: id('Goblin 1'), spell: 'Hold Person', ends: { combatantId: id('Goblin 3'), at: 'start', rounds: 1 } })
    session.dispatch({ type: 'nextTurn' })
    expect(concentrating(session, 'Goblin 1')).toEqual({ spell: 'Hold Person', turnsLeft: 1 })

    session.dispatch({ type: 'nextTurn' }) // Goblin 3
    expect(concentrating(session, 'Goblin 1')).toBeNull()
    expect(ended(session)).toEqual(['Concentrating: Hold Person on Goblin 1'])
    expect(notices(session)).toEqual(['Goblin 1 Hold Person: Hold Person'])

    session.dispatch({ type: 'previousTurn' })
    expect(concentrating(session, 'Goblin 1')).toEqual({ spell: 'Hold Person', turnsLeft: 1 })
    expect(ended(session)).toEqual([])
    // The removal offer it raised goes with it, and running out again raises just one.
    expect(notices(session)).toEqual([])
    session.dispatch({ type: 'nextTurn' })
    expect(notices(session)).toEqual(['Goblin 1 Hold Person: Hold Person'])
  })

  it('can take a duration off, or put one on, later; the DM can clear it', () => {
    const { session, id } = fight()
    session.dispatch({ type: 'setConcentration', combatantId: id('Aria'), ends: { combatantId: id('Goblin 2'), at: 'start', rounds: 1 } })
    session.dispatch({ type: 'setConcentrationDuration', combatantId: id('Aria'), ends: null })
    session.dispatch({ type: 'nextTurn' })
    expect(concentrating(session, 'Aria')).toEqual({ spell: null, turnsLeft: null })
    session.dispatch({ type: 'setConcentrationDuration', combatantId: id('Aria'), ends: { combatantId: id('Goblin 3'), at: 'start', rounds: 2 } })
    expect(concentrating(session, 'Aria')).toEqual({ spell: null, turnsLeft: 2 })

    session.dispatch({ type: 'clearConcentration', combatantId: id('Aria') })
    expect(concentrating(session, 'Aria')).toBeNull()
    expect(() => session.dispatch({ type: 'clearConcentration', combatantId: id('Aria') })).toThrow()
  })
})

describe('the Concentration save reminder', () => {
  it('each damaging change to a Concentrating monster that leaves it standing adds a notice with the DC', () => {
    const { session, id, tokenId } = fight()
    session.dispatch({ type: 'setConcentration', combatantId: id('Goblin 1'), spell: 'Hold Person' })
    session.dispatch({ type: 'changeHp', tokenId: tokenId('Goblin 1'), delta: -5 })
    session.dispatch({ type: 'changeHp', tokenId: tokenId('Goblin 1'), delta: 3 })
    session.dispatch({ type: 'changeHp', tokenId: tokenId('Goblin 2'), delta: -5 })
    session.dispatch({ type: 'changeHp', tokenId: tokenId('Goblin 1'), delta: -24 })
    expect(notices(session)).toEqual(['Goblin 1: DC 10', 'Goblin 1: DC 12'])
  })

  it('Kept dismisses the notice; Lost ends the mark and offers the Effect Markers it cast', () => {
    const { session, id, tokenId } = fight()
    cast(session, 'Hold Person', tokenId('Goblin 1'))
    session.dispatch({ type: 'setConcentration', combatantId: id('Goblin 1'), spell: 'Hold Person' })
    session.dispatch({ type: 'changeHp', tokenId: tokenId('Goblin 1'), delta: -2 })
    session.dispatch({ type: 'changeHp', tokenId: tokenId('Goblin 1'), delta: -2 })
    const [first, second] = session.dmModel().combat!.concentrationNotices.map((n) => n.id)

    session.dispatch({ type: 'dismissConcentrationNotice', noticeId: first })
    expect(notices(session)).toEqual(['Goblin 1: DC 10'])
    expect(concentrating(session, 'Goblin 1')).not.toBeNull()

    session.dispatch({ type: 'loseConcentration', noticeId: second })
    expect(concentrating(session, 'Goblin 1')).toBeNull()
    expect(notices(session)).toEqual(['Goblin 1 Hold Person: Hold Person'])

    // Removing the offered Effect Marker takes the offer away.
    const marker = session.dmModel().combat!.concentrationNotices[0]
    session.dispatch({ type: 'removeEffectMarker', markerId: marker.kind === 'markers' ? marker.markers[0].id : '' })
    expect(notices(session)).toEqual([])
  })

  it('reaching 0 HP ends the mark with no save notice', () => {
    const { session, id, tokenId } = fight()
    cast(session, 'Hold Person', tokenId('Goblin 1'))
    session.dispatch({ type: 'setConcentration', combatantId: id('Goblin 1'), spell: 'Hold Person' })
    session.dispatch({ type: 'changeHp', tokenId: tokenId('Goblin 1'), delta: -4 })
    session.dispatch({ type: 'changeHp', tokenId: tokenId('Goblin 1'), delta: -40 })
    expect(concentrating(session, 'Goblin 1')).toBeNull()
    expect(notices(session)).toEqual(['Goblin 1 Hold Person: Hold Person'])
  })

  it('never comes for a PC, who has no HP', () => {
    const { session, id } = fight()
    session.dispatch({ type: 'setConcentration', combatantId: id('Aria') })
    expect(session.dmModel().combat!.combatants.find((c) => c.name === 'Aria')!.hp).toBeNull()
    expect(notices(session)).toEqual([])
  })

  it('is undoable with the damage', () => {
    const { session, id, tokenId } = fight()
    session.dispatch({ type: 'setConcentration', combatantId: id('Goblin 1') })
    session.dispatch({ type: 'changeHp', tokenId: tokenId('Goblin 1'), delta: -40 })
    session.dispatch({ type: 'undo' })
    expect(concentrating(session, 'Goblin 1')).toEqual({ spell: null, turnsLeft: null })
    session.dispatch({ type: 'undo' })
    expect(concentrating(session, 'Goblin 1')).toBeNull()
  })
})

describe('Concentrating and the rest of the tracker', () => {
  it('a Combatant leaving the Combat takes its mark and notices; durations tied to it are dropped', () => {
    const { session, id, tokenId } = fight()
    session.dispatch({ type: 'setConcentration', combatantId: id('Goblin 1') })
    session.dispatch({ type: 'changeHp', tokenId: tokenId('Goblin 1'), delta: -3 })
    session.dispatch({ type: 'setConcentration', combatantId: id('Aria'), spell: 'Bless', ends: { combatantId: id('Goblin 1'), at: 'start', rounds: 2 } })
    session.dispatch({ type: 'removeCombatant', combatantId: id('Goblin 1') })
    expect(notices(session)).toEqual([])
    expect(concentrating(session, 'Aria')).toEqual({ spell: 'Bless', turnsLeft: null })
    expect(session.dmModel().combat!.combatants.find((c) => c.name === 'Aria')!.concentrating!.ends).toBeNull()
  })

  it('is saved in the Project with the Combat', () => {
    const { session, id, tokenId } = fight()
    cast(session, 'Hold Person', tokenId('Goblin 1'))
    session.dispatch({ type: 'setConcentration', combatantId: id('Goblin 1'), spell: 'Hold Person', ends: { combatantId: id('Goblin 2'), at: 'start', rounds: 1 } })
    session.dispatch({ type: 'changeHp', tokenId: tokenId('Goblin 1'), delta: -3 })
    const reopened = Session.load(session.save())
    expect(concentrating(reopened, 'Goblin 1')).toEqual({ spell: 'Hold Person', turnsLeft: 1 })
    expect(notices(reopened)).toEqual(['Goblin 1: DC 10'])
    reopened.dispatch({ type: 'nextTurn' })
    expect(notices(reopened)).toEqual(['Goblin 1 Hold Person: Hold Person'])
  })
})

describe('what players see', () => {
  it('a concentration symbol on the Turn Order Strip and the Token, live, with no spell name or duration', () => {
    const { session, id, tokenId } = fight()
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'setConcentration', combatantId: id('Goblin 1'), spell: 'Hold Person', ends: { combatantId: id('Goblin 2'), at: 'start', rounds: 3 } })
    session.dispatch({ type: 'setConcentration', combatantId: id('Aria'), spell: 'Bless' })

    const player = session.playerModel()!
    const card = (name: string) => player.combat!.combatants.find((c) => c.id === id(name))!
    expect(card('Goblin 1').concentrating).toBe(true)
    expect(card('Aria').concentrating).toBe(true)
    expect(card('Goblin 2').concentrating).toBeUndefined()
    expect(player.tokens.find((t) => t.id === tokenId('Goblin 1'))!.marks).toEqual({ active: true, health: null, concentrating: true })
    expect(player.tokens.find((t) => t.id === tokenId('Goblin 2'))!.marks).toEqual({ active: false, health: null })
    expect(JSON.stringify(player)).not.toMatch(/Hold Person|Bless/)
  })

  it('never for a monster whose Token players cannot see', () => {
    const { session, id, tokenId } = fight()
    session.dispatch({ type: 'updateToken', tokenId: tokenId('Goblin 3'), changes: { hiddenFromPlayers: true } })
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'setConcentration', combatantId: id('Goblin 3') })
    const player = session.playerModel()!
    expect(player.combat!.combatants.map((c) => c.id)).not.toContain(id('Goblin 3'))
    expect(player.tokens.map((t) => t.id)).not.toContain(tokenId('Goblin 3'))
  })
})

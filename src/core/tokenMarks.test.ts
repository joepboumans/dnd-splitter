// Token marks (ADR-0013): the HP ring, Condition Icons and turn highlight on the DM Screen; the turn highlight and the
// Health Description (Wounds) from Hurt down on both Screens.
import { describe, expect, it } from 'vitest'
import type { StatBlock } from './library'
import { Session } from './session'
import { fakePng } from './testing'

const ogre: StatBlock = { id: 'ogre', name: 'Ogre', size: 'large', ac: 11, hp: 50, speed: '40 ft.', abilities: { str: 19, dex: 8, con: 16, int: 5, wis: 7, cha: 7 } }

/** A Session whose Map is revealed on its left half (x below 500), with fixed initiative rolls. */
function arena(...rolls: number[]) {
  const session = new Session({ rollD20: () => rolls.shift() ?? 1 })
  session.dispatch({ type: 'importImageMap', bytes: fakePng(1000, 1000), name: 'Arena' })
  session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
  const left = session.dispatch({ type: 'addArea', name: 'Left', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 500, y: 1000 } }] }).createdId!
  session.dispatch({ type: 'setRevealed', areaIds: [left], revealed: true })
  return session
}

function place(session: Session, x: number): string {
  return session.dispatch({ type: 'addToken', statBlock: ogre, at: { x, y: 150 } }).createdId!
}

const playerMarks = (session: Session, tokenId: string) => session.playerModel()!.tokens.find((t) => t.id === tokenId)?.marks
const dmMarks = (session: Session, tokenId: string) => session.dmModel().tokens.find((t) => t.id === tokenId)?.marks

describe('Token marks on the Table View window', () => {
  it('shows the Health Description from Hurt down, for the Wounds, and the turn highlight', () => {
    const session = arena(10, 5)
    const first = place(session, 150)
    const second = place(session, 350)
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'startCombat' })

    expect(playerMarks(session, first)).toEqual({ active: true, health: null })
    expect(playerMarks(session, second)).toEqual({ active: false, health: null })

    session.dispatch({ type: 'changeHp', tokenId: second, delta: -10 })
    expect(playerMarks(session, second)?.health).toBe('Hurt')
    session.dispatch({ type: 'changeHp', tokenId: second, delta: -15 })
    expect(playerMarks(session, second)?.health).toBe('Bloodied')
    session.dispatch({ type: 'changeHp', tokenId: second, delta: -15 })
    expect(playerMarks(session, second)?.health).toBe('Looking Rough')
    session.dispatch({ type: 'changeHp', tokenId: second, delta: -10 })
    expect(playerMarks(session, second)?.health).toBe('Dead')
    // A Dead Token keeps its place on the Map.
    expect(session.playerModel()!.tokens.map((t) => t.id)).toEqual([first, second])
  })

  it('hiding a Combatant\'s Health Description removes its mark at every level, but not its turn highlight', () => {
    const session = arena(10)
    const ogre1 = place(session, 150)
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'startCombat' })
    session.dispatch({ type: 'setHealthHidden', tokenId: ogre1, hidden: true })
    session.dispatch({ type: 'changeHp', tokenId: ogre1, delta: -10 })
    expect(playerMarks(session, ogre1)).toEqual({ active: true, health: null })
  })

  it('unhiding a Combatant\'s Health Description brings its mark back', () => {
    const session = arena(10)
    const ogre1 = place(session, 150)
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'startCombat' })
    session.dispatch({ type: 'changeHp', tokenId: ogre1, delta: -50 })

    session.dispatch({ type: 'setHealthHidden', tokenId: ogre1, hidden: true })
    expect(playerMarks(session, ogre1)).toEqual({ active: true, health: null })

    session.dispatch({ type: 'setHealthHidden', tokenId: ogre1, hidden: false })
    expect(playerMarks(session, ogre1)).toEqual({ active: true, health: 'Dead' })
  })

  it('never reveals a Token that is hidden, under Fog or not Sent yet', () => {
    const session = arena(10, 9, 8, 7)
    const seen = place(session, 150)
    const fogged = place(session, 750)
    const hidden = place(session, 350)
    session.dispatch({ type: 'updateToken', tokenId: hidden, changes: { hiddenFromPlayers: true } })
    session.dispatch({ type: 'send' })
    const unsent = place(session, 250)
    session.dispatch({ type: 'startCombat', tokenIds: [seen, fogged, hidden, unsent] })
    for (const id of [fogged, hidden, unsent]) session.dispatch({ type: 'changeHp', tokenId: id, delta: -50 })

    expect(session.playerModel()!.tokens.map((t) => t.id)).toEqual([seen])
    expect(JSON.stringify(session.playerModel())).not.toContain('Dead')
  })

  it('keeps the Wounds but not the turn highlight once Combat ends (#269)', () => {
    const session = arena(10)
    const ogre1 = place(session, 150)
    session.dispatch({ type: 'send' })
    expect(playerMarks(session, ogre1)).toBeUndefined()

    session.dispatch({ type: 'startCombat' })
    session.dispatch({ type: 'changeHp', tokenId: ogre1, delta: -30 })
    session.dispatch({ type: 'endCombat' })

    expect(playerMarks(session, ogre1)).toEqual({ active: false, health: 'Bloodied' })
  })

  it('follows the turn as it moves on, and back on Undo', () => {
    const session = arena(10, 5)
    const first = place(session, 150)
    const second = place(session, 350)
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'startCombat' })

    session.dispatch({ type: 'nextTurn' })
    expect([playerMarks(session, first)?.active, playerMarks(session, second)?.active]).toEqual([false, true])

    session.dispatch({ type: 'undo' })
    expect([playerMarks(session, first)?.active, playerMarks(session, second)?.active]).toEqual([true, false])
  })
})

describe('Token marks on the DM Screen', () => {
  it('gives each Combatant\'s Token its HP for the ring, its Condition Icons and the turn highlight', () => {
    const session = arena(10, 5)
    const first = place(session, 150)
    const second = place(session, 750)
    const outside = place(session, 350)
    session.dispatch({ type: 'startCombat', tokenIds: [first, second] })
    session.dispatch({ type: 'setHp', tokenId: second, hp: { temp: 5 } })
    session.dispatch({ type: 'changeHp', tokenId: second, delta: -15 })

    expect(dmMarks(session, first)).toEqual({ active: true, health: null, hp: { current: 50, max: 50, temp: 0 }, conditions: [] })
    expect(dmMarks(session, second)).toEqual({ active: false, health: 'Hurt', hp: { current: 40, max: 50, temp: 0 }, conditions: [] })
    // Outside the Combat: the HP ring only (#269).
    expect(dmMarks(session, outside)).toEqual({ active: false, health: null, hp: { current: 50, max: 50, temp: 0 }, conditions: [] })
  })

  it('gives the full Health Description, even with it hidden from players', () => {
    const session = arena(10)
    const ogre1 = place(session, 150)
    session.dispatch({ type: 'startCombat' })
    session.dispatch({ type: 'setHealthHidden', tokenId: ogre1, hidden: true })
    session.dispatch({ type: 'changeHp', tokenId: ogre1, delta: -10 })
    expect(dmMarks(session, ogre1)?.health).toBe('Hurt')
    session.dispatch({ type: 'changeHp', tokenId: ogre1, delta: -20 })
    expect(dmMarks(session, ogre1)?.health).toBe('Bloodied')

    session.dispatch({ type: 'changeHp', tokenId: ogre1, delta: -20 })
    expect(dmMarks(session, ogre1)?.health).toBe('Dead')
  })

  it('gives the 5e and Custom Conditions for their Condition Icons, in the order added, with turns left; never Tags (#193)', () => {
    const session = arena(10)
    const ogre1 = place(session, 150)
    session.dispatch({ type: 'startCombat' })
    const combatantId = session.dmModel().tokens[0].combatantId!
    session.dispatch({ type: 'addCondition', combatantId, condition: 'prone' })
    session.dispatch({ type: 'addCondition', combatantId, tag: 'Plotting' })
    session.dispatch({ type: 'addCondition', combatantId, custom: { name: 'Hexed', description: 'Cursed' }, ends: { combatantId, at: 'end', rounds: 2 } })

    expect(dmMarks(session, ogre1)?.conditions).toEqual([
      { kind: '5e', condition: 'prone', turnsLeft: null },
      { kind: 'custom', name: 'Hexed', turnsLeft: 2 },
    ])
  })
})

describe('Condition Icons on the Table View window (#193)', () => {
  it('gives a seen Token its 5e and Custom Conditions with turns left, live, and never a Tag', () => {
    const session = arena(10)
    const ogre1 = place(session, 150)
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'startCombat' })
    const combatantId = session.dmModel().tokens[0].combatantId!
    session.dispatch({ type: 'addCondition', combatantId, condition: 'restrained', ends: { combatantId, at: 'end', rounds: 2 } })
    session.dispatch({ type: 'addCondition', combatantId, tag: 'Secret twin' })
    session.dispatch({ type: 'addCondition', combatantId, custom: { name: 'Hexed' } })

    expect(playerMarks(session, ogre1)?.conditions).toEqual([
      { kind: '5e', condition: 'restrained', turnsLeft: 2 },
      { kind: 'custom', name: 'Hexed', turnsLeft: null },
    ])
    expect(JSON.stringify(session.playerModel()!.tokens)).not.toContain('Secret twin')
  })

  it('leaves the conditions out when the Combatant has none players may see', () => {
    const session = arena(10)
    const ogre1 = place(session, 150)
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'startCombat' })
    session.dispatch({ type: 'addCondition', combatantId: session.dmModel().tokens[0].combatantId!, tag: 'Plotting' })

    expect(playerMarks(session, ogre1)).toEqual({ active: true, health: null })
  })
})

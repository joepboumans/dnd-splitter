// Effect Markers placed from a Stat Block (ADR-0013), through the Session: what gets placed, and how it expires.
import { describe, expect, it } from 'vitest'
import { areaEffectsOf, markerFromAreaEffect, placeAreaEffect, type AreaEffect } from './areaEffects'
import type { StatBlock } from './library'
import { Session } from './session'
import { fakePng } from './testing'

/** Test fixture: the sample Library has neither an Adult Red Dragon nor a spellcaster. */
const adultRedDragon: StatBlock = {
  id: 'adult-red-dragon',
  name: 'Adult Red Dragon',
  size: 'huge',
  ac: 19,
  hp: 256,
  speed: '40 ft., climb 40 ft., fly 80 ft.',
  abilities: { str: 27, dex: 10, con: 25, int: 16, wis: 13, cha: 21 },
  actions: [
    {
      name: 'Fire Breath (Recharge 5–6)',
      text: 'The dragon exhales fire in a 60-foot cone. Each creature in that area must make a DC 21 Dexterity saving throw, taking 63 (18d6) fire damage on a failed save, or half as much damage on a successful one.',
    },
  ],
}
const mage: StatBlock = {
  id: 'mage',
  name: 'Mage',
  size: 'medium',
  ac: 12,
  hp: 40,
  speed: '30 ft.',
  abilities: { str: 9, dex: 14, con: 11, int: 17, wis: 12, cha: 11 },
  traits: [
    {
      name: 'Spellcasting',
      text: 'The mage is a 9th-level spellcaster. Its spellcasting ability is Intelligence (spell save DC 14). The mage has the following wizard spells prepared:\nCantrips (at will): fire bolt, light, mage hand, prestidigitation\n1st level (4 slots): detect magic, mage armor, magic missile, shield\n2nd level (3 slots): misty step, suggestion\n3rd level (3 slots): counterspell, fireball, fly\n4th level (3 slots): greater invisibility, ice storm\n5th level (1 slot): cone of cold',
    },
  ],
}

const RED = '#e8452c'

/** A 1000 px Map at 100 px per Square, revealed all over, with a Mage at (150, 150) and the dragon at (650, 650). */
function arena() {
  // The Mage rolls 15 + 2, the dragon 5 + 0: the Mage goes first.
  const rolls = [15, 5]
  const session = new Session({ rollD20: () => rolls.shift() ?? 10 })
  session.dispatch({ type: 'importImageMap', bytes: fakePng(1000, 1000), name: 'Arena' })
  session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
  const all = session.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 1000, y: 1000 } }] }).createdId!
  session.dispatch({ type: 'setRevealed', areaIds: [all], revealed: true })
  const mageId = session.dispatch({ type: 'addToken', statBlock: mage, at: { x: 150, y: 150 } }).createdId!
  const dragonId = session.dispatch({ type: 'addToken', statBlock: adultRedDragon, at: { x: 650, y: 650 } }).createdId!
  return { session, mageId, dragonId }
}

const effect = (statBlock: StatBlock, label: string): AreaEffect =>
  [...(statBlock.traits ?? []), ...(statBlock.actions ?? [])].flatMap((f) => areaEffectsOf(f)).find((e) => e.label === label)!

/** Places an area effect from a Token's Stat Block, as the place button and a click on the Map do. */
function placeFrom(session: Session, tokenId: string, area: AreaEffect, pointer: { x: number; y: number }) {
  const caster = session.dmModel().tokens.find((t) => t.id === tokenId)!
  const placement = placeAreaEffect(area, pointer, caster, session.dmModel().calibration)
  const id = session.dispatch({ type: 'addEffectMarker', marker: markerFromAreaEffect(area, placement, { tokenId }) }).createdId!
  return session.dmModel().effectMarkers.find((m) => m.id === id)!
}

const markerLabels = (session: Session) => session.dmModel().effectMarkers.map((m) => m.label)
/** The Effect Markers the tracker's notice names. */
const endedMarkerLabels = (session: Session) => session.dmModel().combat!.ended.flatMap((e) => (e.kind === 'effectMarker' ? [e.label] : []))

describe('placing an Effect Marker from a Stat Block', () => {
  it('Fireball makes a 20 ft radius red sphere labelled "Fireball" where the mouse is', () => {
    const { session, mageId } = arena()

    const marker = placeFrom(session, mageId, effect(mage, 'Fireball'), { x: 510, y: 490 })

    expect(marker).toMatchObject({ kind: 'sphere', sizeFt: 20, colour: RED, label: 'Fireball', origin: { x: 500, y: 500 } })
  })

  it('snaps a placed area effect to the nearest half-Square point, so it can be centred on a Square', () => {
    const { session, mageId } = arena()

    const marker = placeFrom(session, mageId, effect(mage, 'Fireball'), { x: 462, y: 541 })

    expect(marker.origin).toEqual({ x: 450, y: 550 })
  })

  it("an Adult Red Dragon's Fire Breath makes a 60 ft red cone from its Token, pointing at the mouse", () => {
    const { session, dragonId } = arena()
    const dragon = session.dmModel().tokens.find((t) => t.id === dragonId)!

    const marker = placeFrom(session, dragonId, effect(adultRedDragon, 'Fire Breath'), { x: 650, y: 150 })

    expect(marker).toMatchObject({ kind: 'cone', sizeFt: 60, colour: RED, label: 'Fire Breath', rotation: 270 })
    // The tip sits on the edge of the Huge (3 Square) Token, towards the mouse.
    expect(marker.origin.x).toBeCloseTo(dragon.centre.x)
    expect(marker.origin.y).toBeCloseTo(dragon.centre.y - dragon.diameterPx / 2)
  })

  it('players see it at once, without Send', () => {
    const { session, mageId } = arena()
    session.dispatch({ type: 'send' })

    placeFrom(session, mageId, effect(mage, 'Fireball'), { x: 500, y: 500 })

    expect(session.playerModel()!.effectMarkers.map((m) => m.label)).toEqual(['Fireball'])
  })
})

describe('Effect Markers placed in Combat expire', () => {
  it('an instantaneous one clears when the turn moves on, without a notice', () => {
    const { session, mageId } = arena()
    session.dispatch({ type: 'startCombat' })
    placeFrom(session, mageId, effect(mage, 'Fireball'), { x: 500, y: 500 })

    session.dispatch({ type: 'nextTurn' })

    expect(markerLabels(session)).toEqual([])
    expect(endedMarkerLabels(session)).toEqual([])
  })

  it('one with a duration ends at the start of its caster\'s turn that many Rounds later, with a notice', () => {
    const { session, mageId } = arena()
    session.dispatch({ type: 'startCombat' })
    // Web lasts up to 1 hour; the DM shortens it to 2 Rounds.
    const web = placeFrom(session, mageId, { ...effect(mage, 'Fireball'), label: 'Web', durationRounds: 2 }, { x: 500, y: 500 })
    expect(web.expiry).toMatchObject({ at: 'start', round: 3 })

    // Round 1 dragon, Round 2 Mage and dragon: still there.
    for (let i = 0; i < 3; i++) session.dispatch({ type: 'nextTurn' })
    expect(markerLabels(session)).toEqual(['Web'])
    expect(session.dmModel().combat!.round).toBe(2)

    session.dispatch({ type: 'nextTurn' })

    expect(session.dmModel().combat!.round).toBe(3)
    expect(markerLabels(session)).toEqual([])
    expect(endedMarkerLabels(session)).toEqual(['Web'])
  })

  it('follows its caster when the turn order changes', () => {
    const { session, mageId } = arena()
    session.dispatch({ type: 'startCombat' })
    placeFrom(session, mageId, { ...effect(mage, 'Fireball'), label: 'Web', durationRounds: 1 }, { x: 500, y: 500 })
    // The Mage drops to the end of the order: Round 2 now starts with the dragon.
    const mageCombatant = session.dmModel().combat!.combatants.find((c) => c.tokenId === mageId)!
    session.dispatch({ type: 'moveCombatant', combatantId: mageCombatant.id, toIndex: 1 })

    // Round 2, the dragon's turn: it was the Mage's place in the order, but the Mage's turn has not started yet.
    session.dispatch({ type: 'nextTurn' })
    expect(session.dmModel().combat!.round).toBe(2)
    expect(markerLabels(session)).toEqual(['Web'])

    session.dispatch({ type: 'nextTurn' })
    expect(markerLabels(session)).toEqual([])
  })

  it('Previous turn brings back one that just ended, and its notice goes', () => {
    const { session, mageId } = arena()
    session.dispatch({ type: 'startCombat' })
    placeFrom(session, mageId, { ...effect(mage, 'Fireball'), label: 'Web', durationRounds: 1 }, { x: 500, y: 500 })
    session.dispatch({ type: 'nextTurn' })
    session.dispatch({ type: 'nextTurn' })
    expect(markerLabels(session)).toEqual([])

    session.dispatch({ type: 'previousTurn' })

    expect(markerLabels(session)).toEqual(['Web'])
    expect(endedMarkerLabels(session)).toEqual([])
    session.dispatch({ type: 'nextTurn' })
    expect(markerLabels(session)).toEqual([])
  })

  it('Undo brings an expired one back', () => {
    const { session, mageId } = arena()
    session.dispatch({ type: 'startCombat' })
    placeFrom(session, mageId, effect(mage, 'Fireball'), { x: 500, y: 500 })
    session.dispatch({ type: 'nextTurn' })

    session.dispatch({ type: 'undo' })

    expect(markerLabels(session)).toEqual(['Fireball'])
  })

  it('the DM can change the duration or drop it, and can always delete one early', () => {
    const { session, mageId } = arena()
    session.dispatch({ type: 'startCombat' })
    const marker = placeFrom(session, mageId, effect(mage, 'Fireball'), { x: 500, y: 500 })

    session.dispatch({ type: 'updateEffectMarker', markerId: marker.id, changes: { duration: { rounds: 10, tokenId: mageId } } })
    expect(session.dmModel().effectMarkers[0].expiry).toMatchObject({ at: 'start', round: 11 })
    expect(session.dmModel().effectMarkers[0].expiry?.instantaneous).toBeUndefined()

    session.dispatch({ type: 'updateEffectMarker', markerId: marker.id, changes: { duration: null } })
    expect(session.dmModel().effectMarkers[0].expiry).toBeUndefined()
    for (let i = 0; i < 4; i++) session.dispatch({ type: 'nextTurn' })
    expect(markerLabels(session)).toEqual(['Fireball'])

    session.dispatch({ type: 'removeEffectMarker', markerId: marker.id })
    expect(markerLabels(session)).toEqual([])
  })

  it("the DM can pick whose turn ends it, and whether at its start or end, like a Condition's", () => {
    const { session, mageId, dragonId } = arena()
    session.dispatch({ type: 'startCombat' })
    const marker = placeFrom(session, mageId, effect(mage, 'Fireball'), { x: 500, y: 500 })
    const dragon = session.dmModel().combat!.combatants.find((c) => c.tokenId === dragonId)!

    session.dispatch({ type: 'updateEffectMarker', markerId: marker.id, changes: { duration: { rounds: 1, combatantId: dragon.id, at: 'end' } } })

    // Round 1, the Mage's turn: the dragon's next turn is still this Round.
    expect(session.dmModel().effectMarkers[0].expiry).toEqual({ combatantId: dragon.id, at: 'end', round: 1, rounds: 1 })
    session.dispatch({ type: 'nextTurn' })
    expect(markerLabels(session)).toEqual(['Fireball'])
    session.dispatch({ type: 'nextTurn' })
    expect(markerLabels(session)).toEqual([])
  })

  it("a placed one with a duration defaults to the start of its caster's turn", () => {
    const { session, mageId } = arena()
    session.dispatch({ type: 'startCombat' })
    const mageCombatant = session.dmModel().combat!.combatants.find((c) => c.tokenId === mageId)!

    const web = placeFrom(session, mageId, { ...effect(mage, 'Fireball'), label: 'Web', durationRounds: 1 }, { x: 500, y: 500 })

    expect(web.expiry).toEqual({ combatantId: mageCombatant.id, at: 'start', round: 2, rounds: 1 })
  })

  it("a duration read as \"until the end of its next turn\" ends at the end of its caster's next turn", () => {
    const { session, dragonId } = arena()
    session.dispatch({ type: 'startCombat' })
    const dragonCombatant = session.dmModel().combat!.combatants.find((c) => c.tokenId === dragonId)!

    const cloud = placeFrom(session, dragonId, { ...effect(adultRedDragon, 'Fire Breath'), durationRounds: 1, durationAt: 'end' }, { x: 650, y: 150 })

    expect(cloud.expiry).toEqual({ combatantId: dragonCombatant.id, at: 'end', round: 1, rounds: 1 })
  })

  it('outside Combat it has no expiry and stays until deleted', () => {
    const { session, mageId } = arena()

    const marker = placeFrom(session, mageId, effect(mage, 'Fireball'), { x: 500, y: 500 })

    expect(marker.expiry).toBeUndefined()
  })

  it('its expiry is saved with the Project', () => {
    const { session, mageId } = arena()
    session.dispatch({ type: 'startCombat' })
    placeFrom(session, mageId, { ...effect(mage, 'Fireball'), durationRounds: 10 }, { x: 500, y: 500 })

    const reopened = Session.load(session.save())

    expect(reopened.dmModel().effectMarkers[0].expiry).toMatchObject({ at: 'start', round: 11 })
  })
})

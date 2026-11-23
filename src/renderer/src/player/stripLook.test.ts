import { describe, expect, it } from 'vitest'
import { stripCards } from '../../../core/turnOrderStrip'
import type { StripCombatantView, StripConditionView, StripGroupView, TurnOrderStripView } from '../../../core/types'
import { cardFill, conditionLine, healthFlashes, sideColour } from './stripLook'

const combatant = (id: string, changes: Partial<StripCombatantView> = {}): StripCombatantView => ({
  id,
  kind: 'monster',
  name: id.toUpperCase(),
  health: 'Healthy',
  active: false,
  dead: false,
  conditions: [],
  groupId: null,
  friendly: false,
  ...changes,
})

const view = (combatants: StripCombatantView[], groups: StripGroupView[] = []): TurnOrderStripView => ({ round: 1, edge: 'bottom', flipped: false, size: 1, combatants, groups })
const card = (c: StripCombatantView) => stripCards(view([c]))[0]

describe('the side colour of a Turn Order Strip card (ADR-0027)', () => {
  it('is the PC’s colour for a PC, red for an NPC, green for a Friendly NPC and grey for the Lair', () => {
    expect(sideColour(card(combatant('aria', { kind: 'pc', health: null, colour: '#3d8bfd' })))).toBe('#3d8bfd')
    expect(sideColour(card(combatant('tom', { kind: 'pc', health: null, colour: '#b06bff' })))).toBe('#b06bff')
    expect(sideColour(card(combatant('g1')))).toBe('#b3261e')
    expect(sideColour(card(combatant('g1', { friendly: true })))).toBe('#0f7a3a')
    expect(sideColour(card(combatant('lair', { kind: 'lair', health: null })))).toBe('#555555')
  })

  it('is the default PC colour for a PC without one', () => {
    expect(sideColour(card(combatant('aria', { kind: 'pc', health: null })))).toBe('#3d8bfd')
  })

  it('is red for a Group, and green for a Friendly one', () => {
    const members = [combatant('g1', { groupId: 'grp' }), combatant('g2', { groupId: 'grp' })]
    expect(sideColour(stripCards(view(members, [{ id: 'grp', name: 'Goblins', friendly: false }]))[0])).toBe('#b3261e')
    expect(sideColour(stripCards(view(members, [{ id: 'grp', name: 'Goblins', friendly: true }]))[0])).toBe('#0f7a3a')
  })
})

describe('a monster card’s fill', () => {
  it('is its Health Description’s colour', () => {
    expect(cardFill(combatant('g1', { health: 'Healthy' }))).toBe('#3fb950')
    expect(cardFill(combatant('g1', { health: 'Hurt' }))).toBe('#e3c341')
    expect(cardFill(combatant('g1', { health: 'Bloodied' }))).toBe('#f0883e')
    expect(cardFill(combatant('g1', { health: 'Looking Rough' }))).toBe('#f85149')
    expect(cardFill(combatant('g1', { health: 'Dead', dead: true }))).toBe('#8b8b8b')
  })

  it('stays the cream card when its Health Description is hidden, and for PCs and the Lair', () => {
    expect(cardFill(combatant('g1', { health: null }))).toBeNull()
    expect(cardFill(combatant('aria', { kind: 'pc', health: null, colour: '#3d8bfd' }))).toBeNull()
  })
})

describe('the health flash', () => {
  it('flashes nothing on the first draw, or when Combat starts', () => {
    expect(healthFlashes(null, view([combatant('g1', { health: 'Hurt' })]))).toEqual(new Map())
  })

  it('flashes a card red when its Health Description gets worse, and green when it gets better', () => {
    const before = view([combatant('g1', { health: 'Healthy' }), combatant('o1', { health: 'Bloodied' }), combatant('w1', { health: 'Hurt' })])
    const after = view([combatant('g1', { health: 'Hurt' }), combatant('o1', { health: 'Hurt' }), combatant('w1', { health: 'Hurt' })])
    expect(healthFlashes(before, after)).toEqual(new Map([['g1', 'flash-worse'], ['o1', 'flash-better']]))
  })

  it('flashes nothing when a Health Description is hidden or shown, or for a card players just met', () => {
    const before = view([combatant('g1', { health: 'Healthy' }), combatant('o1', { health: null })])
    const after = view([combatant('g1', { health: null }), combatant('o1', { health: 'Bloodied' }), combatant('w1', { health: 'Hurt' })])
    expect(healthFlashes(before, after)).toEqual(new Map())
  })

  it('flashes a Group’s card when one of its members changes', () => {
    const groups = [{ id: 'grp', name: 'Goblins', friendly: false }]
    const before = view([combatant('g1', { groupId: 'grp' }), combatant('g2', { groupId: 'grp', health: 'Hurt' })], groups)
    const after = view([combatant('g1', { groupId: 'grp', health: 'Dead', dead: true }), combatant('g2', { groupId: 'grp', health: 'Hurt' })], groups)
    expect(healthFlashes(before, after)).toEqual(new Map([['grp', 'flash-worse']]))
  })
})

describe('a Condition line: "glyph Name · N start|end Whose"', () => {
  const poisoned = (ends: StripConditionView['ends'], turnsLeft: number | null = 2): StripConditionView => ({ kind: '5e', condition: 'poisoned', turnsLeft, ends })

  it('writes out turns left, start or end, and whose turn it ends on', () => {
    expect(conditionLine(poisoned({ at: 'end', whose: 'Tom' }))).toEqual({ glyph: '☠', name: 'Poisoned', custom: false, when: '2 end Tom' })
    expect(conditionLine(poisoned({ at: 'start', whose: 'G2' }, 1)).when).toBe('1 start G2')
  })

  it('leaves out whose turn when it is the card’s own, and the whole ending without a duration', () => {
    expect(conditionLine(poisoned({ at: 'end', whose: null })).when).toBe('2 end')
    expect(conditionLine(poisoned(null, null)).when).toBeNull()
  })

  it('marks a Custom Condition with ✦', () => {
    expect(conditionLine({ kind: 'custom', name: 'Hexed', turnsLeft: 3, ends: { at: 'end', whose: 'Kael' } })).toEqual({ glyph: '✦', name: 'Hexed', custom: true, when: '3 end Kael' })
  })

  it('draws Restrained as a picture rather than ⛓, which the Player Screen’s font lacks', () => {
    expect(conditionLine({ kind: '5e', condition: 'restrained', turnsLeft: null, ends: null })).toEqual({ glyph: { picture: 'chain' }, name: 'Restrained', custom: false, when: null })
  })

  it('draws Grappled and Paralyzed as pictures rather than ✊ and ⚡, which come out as colour emoji or empty boxes', () => {
    expect(conditionLine({ kind: '5e', condition: 'grappled', turnsLeft: null, ends: null }).glyph).toEqual({ picture: 'fist' })
    expect(conditionLine({ kind: '5e', condition: 'paralyzed', turnsLeft: null, ends: null }).glyph).toEqual({ picture: 'bolt' })
  })
})

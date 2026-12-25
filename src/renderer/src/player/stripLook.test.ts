import { describe, expect, it } from 'vitest'
import { stripCards } from '../../../core/turnOrderStrip'
import type { StripCombatantView, StripGroupView, TurnOrderStripView } from '../../../core/types'
import { BUILT_IN_ICONS } from '../render/conditionIcons'
import { conditionLine, healthFill, healthFlashes, nameColour, sideColour } from './stripLook'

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

describe('the side colour of a Turn Order Strip card (ADR-0039)', () => {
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

describe('the colour of the name on its side’s colour', () => {
  it('is white on the red, green and grey sides and on a dark PC colour', () => {
    for (const side of ['#b3261e', '#0f7a3a', '#555555', '#2b1b4d', '#000000']) expect(nameColour(side)).toBe('#ffffff')
  })

  it('is near-black on the default PC blue and on a light PC colour', () => {
    for (const side of ['#3d8bfd', '#e8b923', '#e64fa0', '#ffffff']) expect(nameColour(side)).toBe('#11111b')
  })

  it('reads a colour as an eye does: a full green is light, a full blue is dark', () => {
    expect(nameColour('#00ff00')).toBe('#11111b')
    expect(nameColour('#0000ff')).toBe('#ffffff')
  })
})

describe('the health part of a monster’s card', () => {
  it('is its Health Description’s colour', () => {
    expect(healthFill(combatant('g1', { health: 'Healthy' }))).toBe('#3fb950')
    expect(healthFill(combatant('g1', { health: 'Hurt' }))).toBe('#e3c341')
    expect(healthFill(combatant('g1', { health: 'Bloodied' }))).toBe('#f0883e')
    expect(healthFill(combatant('g1', { health: 'Looking Rough' }))).toBe('#f85149')
    expect(healthFill(combatant('g1', { health: 'Dead', dead: true }))).toBe('#8b8b8b')
  })

  it('is not there when its Health Description is hidden, nor for PCs and the Lair', () => {
    expect(healthFill(combatant('g1', { health: null }))).toBeNull()
    expect(healthFill(combatant('aria', { kind: 'pc', health: null, colour: '#3d8bfd' }))).toBeNull()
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

describe('a Condition line: "icon Name · N" (ADR-0032)', () => {
  it('gives the built-in icon, the name and the turns left, and nothing else', () => {
    expect(conditionLine({ kind: '5e', condition: 'restrained', turnsLeft: 2 })).toEqual({
      icon: { kind: 'built-in', path: BUILT_IN_ICONS.restrained.path },
      name: 'Restrained',
      turns: '2',
    })
  })

  it('has no turns for a Condition that does not end', () => {
    expect(conditionLine({ kind: '5e', condition: 'poisoned', turnsLeft: null })).toEqual({
      icon: { kind: 'built-in', path: BUILT_IN_ICONS.poisoned.path },
      name: 'Poisoned',
      turns: '',
    })
  })

  it('shows a Custom Condition with no image as its first two letters, with no ✦', () => {
    expect(conditionLine({ kind: 'custom', name: 'Hexed', turnsLeft: 3 })).toEqual({ icon: { kind: 'letters', letters: 'He' }, name: 'Hexed', turns: '3' })
  })

  it('shows an uploaded icon, for a Custom Condition or in place of a built-in one', () => {
    expect(conditionLine({ kind: 'custom', name: 'Blessed', turnsLeft: null, icon: 'abc' }).icon).toEqual({ kind: 'upload', iconId: 'abc' })
    expect(conditionLine({ kind: '5e', condition: 'prone', turnsLeft: null, icon: 'def' }).icon).toEqual({ kind: 'upload', iconId: 'def' })
  })
})

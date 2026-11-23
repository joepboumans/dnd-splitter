import { describe, expect, it } from 'vitest'
import { stripCards } from './turnOrderStrip'
import type { StripCombatantView, StripGroupView } from './types'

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

const cards = (combatants: StripCombatantView[], groups: StripGroupView[] = []) => stripCards({ combatants, groups })

describe('the cards of the Turn Order Strip', () => {
  it('gives each Combatant outside a Group its own card, in turn order', () => {
    const aria = combatant('aria', { kind: 'pc', name: 'Aria', health: null, active: true })
    const o1 = combatant('o1')
    expect(cards([aria, o1])).toEqual([
      { kind: 'combatant', id: 'aria', active: true, combatant: aria },
      { kind: 'combatant', id: 'o1', active: false, combatant: o1 },
    ])
  })

  it('gives a Group one card, with its name and its members as lines in turn order', () => {
    const g1 = combatant('g1', { groupId: 'grp', active: true })
    const g2 = combatant('g2', { groupId: 'grp', health: 'Hurt' })
    const aria = combatant('aria', { kind: 'pc', name: 'Aria', health: null })
    expect(cards([g1, g2, aria], [{ id: 'grp', name: 'Goblins', friendly: false }])).toEqual([
      { kind: 'group', id: 'grp', name: 'Goblins', active: true, dead: false, friendly: false, members: [g1, g2] },
      { kind: 'combatant', id: 'aria', active: false, combatant: aria },
    ])
  })

  it('is not active while none of the members takes its turn, and is Dead only when every member is', () => {
    const g1 = combatant('g1', { groupId: 'grp', dead: true, health: 'Dead' })
    const g2 = combatant('g2', { groupId: 'grp' })
    expect(cards([g1, g2], [{ id: 'grp', name: 'Goblins', friendly: false }])[0]).toMatchObject({ active: false, dead: false })
    expect(cards([g1, { ...g2, dead: true }], [{ id: 'grp', name: 'Goblins', friendly: false }])[0]).toMatchObject({ dead: true })
  })
})

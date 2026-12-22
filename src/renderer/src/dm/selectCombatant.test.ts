import { describe, expect, it } from 'vitest'
import type { CombatantView } from '../../../core/types'
import { mapToOpen, selectCombatant, selectPc, selectToken } from './selectTool'

const combatant = (id: string, kind: CombatantView['kind'], extra: Partial<CombatantView> = {}): CombatantView => ({
  id,
  kind,
  name: id,
  initiative: 10,
  tokenId: kind === 'monster' ? `token-${id}` : null,
  mapId: null,
  statBlock: null,
  pcId: kind === 'pc' ? `pc-${id}` : null,
  active: false,
  dead: false,
  hp: null,
  health: null,
  healthHidden: false,
  friendly: false,
  reactionUsed: null,
  legendary: null,
  lair: null,
  conditions: [],
  concentrating: null,
  groupId: null,
  isNew: false,
  ...extra,
})

describe('choosing a Combatant in the Combat Tracker', () => {
  it("selects a monster's Token, as a click on the Map does", () => {
    expect(selectCombatant(combatant('goblin', 'monster'))).toEqual(selectToken('token-goblin'))
  })

  it('selects a PC by its PC, so the same row stays selected in and out of Combat', () => {
    expect(selectCombatant(combatant('mira', 'pc'))).toEqual(selectPc('pc-mira'))
  })

  it('selects the Lair itself, as it has no Token or PC', () => {
    expect(selectCombatant(combatant('lair', 'lair'))).toEqual({ areaIds: [], markerId: null, combatantId: 'lair' })
  })
})

describe('choosing a Combatant whose Token is on another Map', () => {
  it('opens that Map', () => {
    expect(mapToOpen(combatant('goblin', 'monster', { mapId: 'cave' }), 'tavern')).toEqual({ type: 'openMap', mapId: 'cave' })
  })

  it('leaves the open Map alone when the Token is on it', () => {
    expect(mapToOpen(combatant('goblin', 'monster', { mapId: 'tavern' }), 'tavern')).toBeNull()
  })

  it('leaves the open Map alone for a PC or the Lair, which are on no Map', () => {
    expect(mapToOpen(combatant('mira', 'pc'), 'tavern')).toBeNull()
    expect(mapToOpen(combatant('lair', 'lair'), 'tavern')).toBeNull()
  })
})

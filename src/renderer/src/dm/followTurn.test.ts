import { describe, expect, it } from 'vitest'
import type { CombatantView, CombatView } from '../../../core/types'
import { followTurn, selectAreas, selectCombatant, selectMarker, selectToken } from './selectTool'

const combatant = (id: string, kind: CombatantView['kind'], extra: Partial<CombatantView> = {}): CombatantView => ({
  id,
  kind,
  name: id,
  initiative: 10,
  tokenId: kind === 'monster' ? `token-${id}` : null,
  pcId: kind === 'pc' ? `pc-${id}` : null,
  active: false,
  dead: false,
  hp: null,
  health: null,
  healthHidden: false,
  reactionUsed: null,
  legendary: null,
  lair: null,
  conditions: [],
  ...extra,
})
const combat = (combatants: CombatantView[]): CombatView => ({ round: 2, grouped: false, combatants, ended: [] })

describe('choosing a Combatant in the Tracker Bar', () => {
  it("selects a monster's Token, as a click on the Map does", () => {
    expect(selectCombatant(combatant('goblin', 'monster'))).toEqual(selectToken('token-goblin'))
  })

  it('selects a PC or the Lair itself, as they have no Token', () => {
    expect(selectCombatant(combatant('mira', 'pc'))).toEqual({ areaIds: [], markerId: null, combatantId: 'mira' })
    expect(selectCombatant(combatant('lair', 'lair'))).toEqual({ areaIds: [], markerId: null, combatantId: 'lair' })
  })
})

describe('following the turn on Next and Previous', () => {
  it("selects the new active monster's Token, whatever was selected", () => {
    const now = combat([combatant('mira', 'pc'), combatant('goblin', 'monster', { active: true })])
    for (const before of [selectAreas(['hall']), selectMarker('fireball'), selectToken('other'), { areaIds: [], markerId: null, combatantId: 'mira' }]) {
      expect(followTurn(now, before)).toEqual(selectToken('token-goblin'))
    }
  })

  it('selects an active PC or the Lair itself', () => {
    expect(followTurn(combat([combatant('mira', 'pc', { active: true })]), selectToken('token-x'))).toEqual({ areaIds: [], markerId: null, combatantId: 'mira' })
    expect(followTurn(combat([combatant('lair', 'lair', { active: true })]), selectAreas([]))).toEqual({ areaIds: [], markerId: null, combatantId: 'lair' })
  })

  it('selects the first living Token of a grouped turn', () => {
    const now = combat([
      combatant('g1', 'monster', { active: true, dead: true }),
      combatant('g2', 'monster', { active: true }),
      combatant('g3', 'monster', { active: true }),
    ])
    expect(followTurn(now, selectAreas([]))).toEqual(selectToken('token-g2'))
  })

  it('keeps the selection with nobody in the turn order, or outside Combat', () => {
    const before = selectAreas(['hall'])
    expect(followTurn({ ...combat([]) }, before)).toBe(before)
    expect(followTurn(null, before)).toBe(before)
  })
})

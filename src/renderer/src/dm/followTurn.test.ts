import { describe, expect, it } from 'vitest'
import type { CombatantView, CombatView } from '../../../core/types'
import { followTurn, followTurnAfter, selectAreas, selectCombatant, selectMarker, selectPc, selectToken, turnOf } from './selectTool'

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

describe('following the turn on Next and Previous', () => {
  it("selects the new active monster's Token, whatever was selected", () => {
    const now = combat([combatant('mira', 'pc'), combatant('goblin', 'monster', { active: true })])
    for (const before of [selectAreas(['hall']), selectMarker('fireball'), selectToken('other'), { areaIds: [], markerId: null, combatantId: 'mira' }]) {
      expect(followTurn(now, before)).toEqual(selectToken('token-goblin'))
    }
  })

  it('selects an active PC or the Lair itself', () => {
    expect(followTurn(combat([combatant('mira', 'pc', { active: true })]), selectToken('token-x'))).toEqual(selectPc('pc-mira'))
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

describe("following only the turn's own result", () => {
  const before = combat([combatant('mira', 'pc', { active: true }), combatant('goblin', 'monster')])
  const selected = selectAreas(['hall'])

  it('waits while an unrelated model arrives with the same turn', () => {
    const edited = combat([combatant('mira', 'pc', { active: true, hp: { current: 3, max: 10 } as CombatantView['hp'] }), combatant('goblin', 'monster')])
    expect(followTurnAfter(turnOf(before), edited, selected)).toBeNull()
  })

  it('follows once the active Combatant changes', () => {
    const next = combat([combatant('mira', 'pc'), combatant('goblin', 'monster', { active: true })])
    expect(followTurnAfter(turnOf(before), next, selected)).toEqual(selectToken('token-goblin'))
  })

  it('follows a new round with the same Combatant still active', () => {
    const alone = combat([combatant('mira', 'pc', { active: true })])
    expect(followTurnAfter(turnOf(alone), { ...alone, round: 3 }, selected)).toEqual(selectPc('pc-mira'))
  })

  it('keeps the selection when Combat ended meanwhile', () => {
    expect(followTurnAfter(turnOf(before), null, selected)).toBe(selected)
  })
})

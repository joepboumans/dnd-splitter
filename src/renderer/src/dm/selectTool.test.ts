import { describe, expect, it } from 'vitest'
import { clickArea, doubleClickArea, emptySelection as nothing, isCombatantSelected, pruneSelection, selectAreas, selectMarker, selectPc, selectRuler, selectToken } from './selectTool'

describe('Select tool', () => {
  it('a click on an Area selects only that Area', () => {
    expect(clickArea({ areaIds: ['a', 'b'], markerId: 'm' }, 'c', false)).toEqual({ areaIds: ['c'], markerId: null })
  })

  it('a Shift-click adds an Area to the selection, and removes it again', () => {
    const one = clickArea(nothing, 'a', true)
    const two = clickArea(one, 'b', true)
    expect(two.areaIds).toEqual(['a', 'b'])
    expect(clickArea(two, 'a', true).areaIds).toEqual(['b'])
  })

  it('a Shift-click on an Area drops the Ruler from the selection, which is only ever selected alone', () => {
    expect(clickArea(selectRuler(), 'hall', true)).toEqual(selectAreas(['hall']))
  })

  it('a double-click reveals a hidden Area and leaves it selected', () => {
    const result = doubleClickArea({ areaIds: ['a'], markerId: null }, { id: 'a', revealed: false })
    expect(result.command).toEqual({ type: 'setRevealed', areaIds: ['a'], revealed: true })
    expect(result.selection.areaIds).toEqual(['a'])
  })

  it('a double-click hides a revealed Area', () => {
    expect(doubleClickArea(nothing, { id: 'a', revealed: true }).command).toEqual({ type: 'setRevealed', areaIds: ['a'], revealed: false })
  })

  it('a double-click toggles only the double-clicked Area when several are selected, keeping the selection', () => {
    const result = doubleClickArea({ areaIds: ['a', 'b'], markerId: null }, { id: 'b', revealed: false })
    expect(result.command).toEqual({ type: 'setRevealed', areaIds: ['b'], revealed: true })
    expect(result.selection.areaIds).toEqual(['a', 'b'])
  })

  it('a double-click selects the Area if it was not selected', () => {
    expect(doubleClickArea(nothing, { id: 'a', revealed: false }).selection).toEqual({ areaIds: ['a'], markerId: null })
  })
})

describe('whether a Combatant is selected', () => {
  const goblin = { id: 'goblin', tokenId: 'token-goblin' }
  const mira = { id: 'mira', tokenId: null, pcId: 'pc-mira' }
  const lair = { id: 'lair', tokenId: null, pcId: null }

  it("is its Token being selected, for a monster", () => {
    expect(isCombatantSelected(selectToken('token-goblin'), goblin)).toBe(true)
    expect(isCombatantSelected(selectToken('token-other'), goblin)).toBe(false)
    expect(isCombatantSelected({ areaIds: [], markerId: null, combatantId: 'goblin' }, goblin)).toBe(false)
  })

  it('is its PC being selected, for a PC', () => {
    expect(isCombatantSelected(selectPc('pc-mira'), mira)).toBe(true)
    expect(isCombatantSelected({ areaIds: [], markerId: null, combatantId: 'mira' }, mira)).toBe(false)
    expect(isCombatantSelected(selectToken('token-goblin'), mira)).toBe(false)
    expect(isCombatantSelected(nothing, mira)).toBe(false)
  })

  it('is the Combatant itself being selected, for the Lair', () => {
    expect(isCombatantSelected({ areaIds: [], markerId: null, combatantId: 'lair' }, lair)).toBe(true)
    expect(isCombatantSelected(nothing, lair)).toBe(false)
  })
})

describe('dropping what no longer exists from the selection', () => {
  const model = {
    areas: [{ id: 'hall' }, { id: 'cellar' }],
    effectMarkers: [{ id: 'fireball' }],
    tokens: [{ id: 'token-goblin' }],
    pcs: [{ id: 'pc-mira' }],
    combat: { combatants: [{ id: 'mira' }] },
    map: { pieces: [{ id: 'yard' }] },
    ruler: {},
  }

  it('keeps the very same selection when everything in it still exists', () => {
    for (const selection of [nothing, selectAreas(['hall', 'cellar']), selectMarker('fireball'), selectToken('token-goblin'), selectPc('pc-mira'), { areaIds: [], markerId: null, combatantId: 'mira' }, { areaIds: [], markerId: null, mapPieceId: 'yard' }, selectRuler()]) {
      expect(pruneSelection(selection, model)).toBe(selection)
    }
  })

  it('drops Areas, Effect Markers, Tokens and Combatants that are gone', () => {
    expect(pruneSelection(selectAreas(['hall', 'gone']), model)).toEqual(selectAreas(['hall']))
    expect(pruneSelection(selectMarker('gone'), model)).toEqual(nothing)
    expect(pruneSelection(selectToken('gone'), model)).toEqual(nothing)
    expect(pruneSelection({ areaIds: [], markerId: null, combatantId: 'mira' }, { ...model, combat: null })).toEqual(nothing)
    expect(pruneSelection(selectPc('pc-mira'), { ...model, pcs: [] })).toEqual(nothing)
    expect(pruneSelection({ areaIds: [], markerId: null, mapPieceId: 'yard' }, { ...model, map: { pieces: [] } })).toEqual(nothing)
    expect(pruneSelection(selectRuler(), { ...model, ruler: null })).toEqual(nothing)
  })
})

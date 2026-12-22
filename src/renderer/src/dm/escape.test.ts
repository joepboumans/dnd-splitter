import { describe, expect, it } from 'vitest'
import { areaEffectOfSpell, spellCatalogue } from '../../../core/areaEffects'
import { afterEscape, escapeClearsRuler } from './escape'
import { emptySelection, selectAreas, selectMarker, selectPc, selectRuler, selectToken } from './selectTool'
import { pickSpell } from './spellSearch'

describe('Esc', () => {
  const fireball = spellCatalogue().find((s) => s.name === 'Fireball')!
  const caster = selectToken('token-mage')

  it('goes back to the Effect Marker tool while placing a Spell picked in the Spell search, keeping the caster selected', () => {
    expect(afterEscape('area', pickSpell(fireball, 'token-mage', 'cube'), caster)).toEqual({ tool: 'cube', selection: caster })
  })

  it('goes to Select and clears the selection while placing an area from a Stat Block', () => {
    expect(afterEscape('area', { effect: areaEffectOfSpell(fireball), casterTokenId: null }, caster)).toEqual({ tool: 'select', selection: emptySelection })
  })

  it('leaves an Effect Marker tool, Place Token, Map Pieces, Calibrate, the Ping tool or the Ruler tool for Select, keeps any other tool, and clears the selection', () => {
    expect(afterEscape('sphere', null, caster)).toEqual({ tool: 'select', selection: emptySelection })
    expect(afterEscape('ping', null, caster)).toEqual({ tool: 'select', selection: emptySelection })
    expect(afterEscape('ruler', null, caster)).toEqual({ tool: 'select', selection: emptySelection })
    expect(afterEscape('token', null, caster)).toEqual({ tool: 'select', selection: emptySelection })
    expect(afterEscape('pieces', null, caster)).toEqual({ tool: 'select', selection: emptySelection })
    expect(afterEscape('calibrate', null, caster)).toEqual({ tool: 'select', selection: emptySelection })
    expect(afterEscape('polygon', null, caster)).toEqual({ tool: 'polygon', selection: emptySelection })
  })

  it('takes the Ruler off when it is selected or Esc has nothing else to do', () => {
    expect(escapeClearsRuler('select', 'select', selectRuler())).toBe(true)
    expect(escapeClearsRuler('select', 'select', emptySelection)).toBe(true)
    expect(escapeClearsRuler('polygon', 'polygon', emptySelection)).toBe(true)
  })

  it('leaves the Ruler while Esc leaves a tool or clears another selection', () => {
    expect(escapeClearsRuler('area', 'select', emptySelection)).toBe(false)
    expect(escapeClearsRuler('area', 'select', selectRuler())).toBe(false)
    expect(escapeClearsRuler('ruler', 'select', emptySelection)).toBe(false)
    for (const selection of [caster, selectMarker('m1'), selectAreas(['a1']), selectPc('p1'), { ...emptySelection, tokenIds: ['t1', 't2'] }]) expect(escapeClearsRuler('select', 'select', selection)).toBe(false)
  })
})

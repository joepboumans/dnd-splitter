import { describe, expect, it } from 'vitest'
import { areaEffectOfSpell, placeableSpells } from '../../../core/areaEffects'
import { afterEscape, escapeCloses, escapeTakenBy } from './escape'
import { emptySelection, selectAreas, selectMarker, selectPc, selectRuler, selectToken } from './selectTool'
import { pickSpell } from './spellSearch'

describe('Esc', () => {
  const fireball = placeableSpells().find((s) => s.name === 'Fireball')!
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
    expect(afterEscape('notePin', null, caster)).toEqual({ tool: 'select', selection: emptySelection })
    expect(afterEscape('pieces', null, caster)).toEqual({ tool: 'select', selection: emptySelection })
    expect(afterEscape('calibrate', null, caster)).toEqual({ tool: 'select', selection: emptySelection })
    expect(afterEscape('polygon', null, caster)).toEqual({ tool: 'polygon', selection: emptySelection })
  })

  it('goes to the Map from the Map, to nobody from a text field elsewhere, and to the Item window or Vault from inside one', () => {
    const idle = { busy: false, placing: false }
    expect(escapeTakenBy('map', idle)).toBe('map')
    expect(escapeTakenBy('field', idle)).toBeNull()
    expect(escapeTakenBy('window', idle)).toBe('window')
    expect(escapeTakenBy('vault', idle)).toBe('vault')
    // The browser clears it first; the next Esc is the Vault's.
    expect(escapeTakenBy('filled search', idle)).toBeNull()
  })

  it('goes to the Map from inside an Item window or the Vault while the DM places something or drags on the Map, never from another text field', () => {
    for (const now of [{ busy: true, placing: false }, { busy: false, placing: true }]) {
      for (const focus of ['map', 'filled search', 'window', 'vault'] as const) expect(escapeTakenBy(focus, now)).toBe('map')
      expect(escapeTakenBy('field', now)).toBeNull()
    }
  })

  const states = [true, false].flatMap((floating) => [true, false].map((panel) => ({ floating, panel })))

  it('takes the selected Ruler off first, then closes the Reading window or the Vault, then what is open under the Dock, then takes the unselected Ruler off', () => {
    for (const open of states) expect(escapeCloses('select', 'select', selectRuler(), open)).toBe('ruler')
    for (const tool of ['select', 'polygon'] as const) {
      for (const panel of [true, false]) expect(escapeCloses(tool, tool, emptySelection, { floating: true, panel })).toBe('floating')
      expect(escapeCloses(tool, tool, emptySelection, { floating: false, panel: true })).toBe('opened')
      expect(escapeCloses(tool, tool, emptySelection, { floating: false, panel: false })).toBe('ruler')
    }
  })

  it('leaves the Reading window, the Vault, what is open under the Dock and the Ruler while Esc leaves a tool or clears another selection', () => {
    for (const open of states) {
      expect(escapeCloses('area', 'select', emptySelection, open)).toBeNull()
      expect(escapeCloses('area', 'select', selectRuler(), open)).toBeNull()
      expect(escapeCloses('ruler', 'select', emptySelection, open)).toBeNull()
      for (const selection of [caster, selectMarker('m1'), selectAreas(['a1']), selectPc('p1'), { ...emptySelection, tokenIds: ['t1', 't2'] }]) expect(escapeCloses('select', 'select', selection, open)).toBeNull()
    }
  })
})

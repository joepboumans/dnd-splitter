import { describe, expect, it } from 'vitest'
import { spellCatalogue } from './areaEffects'
import type { Spell } from './library'
import { matchingSpell } from './sheetSpellMatch'

const own = (id: string, name: string, changes: Partial<Spell> = {}): Spell => ({ id, name, shape: 'cube', size: 10, ...changes })
const matched = (name: string, key: string | null, library: Spell[] = []) => matchingSpell({ name, key }, spellCatalogue(library))?.id ?? null

describe('the Spell a sheet spell is', () => {
  it('has its key, however the sheet shortens its name', () => {
    expect(matched('Burn. Hands', 'burning hands')).toBe('srd:burning hands')
  })

  it('has its printed name when the key says nothing, without "(R)", case and spaces', () => {
    expect(matched('Fireball', null)).toBe('srd:fireball')
    expect(matched(' FIREBALL (R) ', 'my own fireball')).toBe('srd:fireball')
  })

  it('has its key without the ending, when neither its key nor its printed name is a Spell', () => {
    const library = [own('weapon', 'Arcane Weapon')]
    expect(matched('Arcane Weapon', 'arcane weapon-uaa3', library)).toBe('weapon')
    expect(matched('Arc. Weapon', 'arcane weapon-uaa3', library)).toBe('weapon')
    // A hyphen of its own is no ending.
    expect(matched('Will-o-Light', 'will-o-light', [own('will', 'Will'), own('light', 'Will-o-Light')])).toBe('light')
  })

  it('goes by its key before its printed name', () => {
    expect(matched('Fireball', 'burning hands')).toBe('srd:burning hands')
  })

  it('is none when no Spell has its key or its name', () => {
    expect(matched('Guidance', 'guidance')).toBeNull()
    expect(matched('Fire', 'fire')).toBeNull()
  })

  it('is the Library’s when that has a built-in one’s name', () => {
    expect(matched('Fireball', 'fireball', [own('mine', 'FireBall')])).toBe('mine')
  })

  it('is the first in the Library when several there share the name, as for a Stat Block’s spells', () => {
    const old = own('old', 'Fireball', { source: 'PHB' })
    const newer = own('new', 'Fireball', { source: 'XPHB' })
    expect(matched('Fireball', 'fireball', [old, newer])).toBe('old')
    expect(matched('Fireball', 'fireball', [newer, old])).toBe('new')
  })
})

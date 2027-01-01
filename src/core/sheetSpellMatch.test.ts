import { describe, expect, it } from 'vitest'
import { placeableSpells, spellCatalogue } from './areaEffects'
import type { SheetSpell } from './characterSheet'
import type { Spell } from './library'
import { spellMatcher } from './sheetSpellMatch'

/** An invented sheet's row of a spell, of which it says no more than its name. */
const row = (name: string, key: string | null, says: Partial<SheetSpell> = {}): SheetSpell => ({ name, key, level: null, time: null, range: null, save: null, duration: null, description: null, ...says })
const own = (id: string, name: string, changes: Partial<Spell> = {}): Spell => ({ id, name, shape: 'cube', size: 10, ...changes })
const matched = (name: string, key: string | null, library: Spell[] = [], says: Partial<SheetSpell> = {}) => spellMatcher(spellCatalogue(library))(row(name, key, says))?.id ?? null

describe('the Spell a sheet spell is', () => {
  it('has its key, however the sheet shortens its name', () => {
    expect(matched('Burn. Hands', 'burning hands')).toBe('srd:burning hands')
  })

  it('has its printed name when the key says nothing, without "(R)", case and spaces', () => {
    expect(matched('Fireball', null)).toBe('srd:fireball')
    expect(matched(' FIREBALL (R) ', 'my own fireball')).toBe('srd:fireball')
  })

  it('has its full name, as the Library got it from a sheet, when its key ends in a playtest version or has no accents (#488)', () => {
    const library = [own('weapon', 'Arcane Weapon'), own('viper', 'Sylun\u00E9\u2019s Viper')]
    expect(matched('Arcane Weapon', 'arcane weapon-uaa3', library)).toBe('weapon')
    expect(matched('Arc. Weapon', 'arcane weapon-uaa3', library)).toBe('weapon')
    expect(matched('Syl. Viper', "sylune's viper", library)).toBe('viper')
    expect(matched('Syl. Viper', 'syl viper', library, { fullName: 'Sylun\u00E9\u2019s Viper' })).toBe('viper')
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

  it('has nothing to place when the Library’s has no area; another of its name that has one is placed (#488)', () => {
    const toPlace = (library: Spell[]) => spellMatcher(placeableSpells(library))(row('Fireball', 'fireball'))?.id ?? null
    const noArea: Spell = { id: 'details', name: 'Fireball', range: '150 ft' }
    expect(matched('Fireball', 'fireball', [noArea])).toBe('details')
    expect(toPlace([noArea])).toBeNull()
    expect(toPlace([noArea, own('mine', 'Fireball', { source: 'XPHB' })])).toBe('mine')
  })

  describe('of several Library Spells of one name (#488)', () => {
    const phb = own('phb', 'Cinder Lance', { source: 'PHB', castingTime: '1 action', range: '60 ft' })
    const xphb = own('xphb', 'Cinder Lance', { source: 'XPHB', castingTime: '1 bonus action', range: '120 ft' })
    const followed = (says: Partial<SheetSpell>, library = [phb, xphb]) => matched('Cinder Lance', 'cinder lance', library, says)

    it('is the one that says the same as the sheet, in any wording', () => {
      expect(followed({ time: 'Bns', range: '120 ft' })).toBe('xphb')
      expect(followed({ time: '1 a', range: '60 ft' })).toBe('phb')
      expect(followed({ range: '36 m' })).toBe('xphb')
    })

    it('goes by what the spell was before a feature changed it', () => {
      expect(followed({ time: '1 bns', range: '60 ft', base: { range: '120 ft' } })).toBe('xphb')
    })

    it('is the one with the most details the same when none says the same in all', () => {
      expect(followed({ time: '1 h', range: '120 ft' })).toBe('xphb')
      expect(followed({ time: '1 h', range: '60 ft' }, [xphb, phb])).toBe('phb')
    })

    it('stays the one it was when the DM edits that in one detail, so that the edit shows at the PC', () => {
      const edited = { ...xphb, range: '150 ft', duration: '1 minute' }
      const says = { time: '1 bns', range: '120 ft', duration: '1 min' }
      expect(followed(says, [phb, { ...xphb, duration: '1 minute' }])).toBe('xphb')
      expect(followed(says, [phb, edited])).toBe('xphb')
    })

    it('is, of as many the same, the one with the fewest that say something else', () => {
      const short = own('short', 'Cinder Lance', { source: 'DMG', range: '120 ft' })
      expect(followed({ time: '1 h', range: '120 ft' }, [xphb, short])).toBe('short')
    })

    it('is the first when they agree with the sheet as much, or the sheet says nothing', () => {
      expect(followed({ time: '1 h', range: '30 ft' })).toBe('phb')
      expect(followed({ time: '1 h', range: '30 ft' }, [xphb, phb])).toBe('xphb')
      expect(followed({})).toBe('phb')
    })

    it('is not one that leaves the details blank when another has them the same', () => {
      const plain = own('plain', 'Cinder Lance', { source: 'DMG' })
      expect(followed({ time: '1 bns', range: '120 ft' }, [plain, phb, xphb])).toBe('xphb')
      expect(followed({ time: '1 h', range: '30 ft' }, [phb, plain])).toBe('plain')
    })
  })
})

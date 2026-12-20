import { describe, expect, it } from 'vitest'
import { libraryEntries, libraryRefName, resolveLibraryRef } from './libraryRefs'

const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.' } as const
const library = libraryEntries({
  statBlocks: [goblin, { ...goblin, id: 'web', name: 'Web' }],
  spells: [{ id: 'web-spell', name: 'Web', shape: 'cube', size: 20 }],
  lairActions: [{ id: 'crypt', name: 'Haunted Crypt', actions: [] }],
  customConditions: [{ name: 'Marked', description: 'Hunted.' }],
})

describe('Library references (#327)', () => {
  it('finds an item by name without case, the 5e conditions included', () => {
    expect(resolveLibraryRef('goblin', library)).toMatchObject({ kind: 'Stat Block', name: 'Goblin' })
    expect(resolveLibraryRef('Haunted Crypt', library)).toMatchObject({ kind: 'Lair Actions' })
    expect(resolveLibraryRef('Marked', library)).toMatchObject({ kind: 'Condition', description: 'Hunted.' })
    expect(resolveLibraryRef('Prone', library)).toMatchObject({ kind: 'Condition', name: 'Prone' })
  })

  it('two items sharing a name: the plain name gets the Stat Block, "Name (Kind)" the one named', () => {
    expect(resolveLibraryRef('Web', library)).toMatchObject({ kind: 'Stat Block' })
    expect(resolveLibraryRef('Web (Spell)', library)).toMatchObject({ kind: 'Spell' })
    expect(libraryRefName(resolveLibraryRef('Web (Spell)', library)!, library)).toBe('Web (Spell)')
    expect(libraryRefName(resolveLibraryRef('Goblin', library)!, library)).toBe('Goblin')
  })

  it('every Spell the Library drawer lists is an item: the built-in SRD 5.1 ones too (#332)', () => {
    expect(resolveLibraryRef('Fireball', library)).toMatchObject({ kind: 'Spell', id: 'srd:fireball' })
    expect(library.filter((e) => e.kind === 'Spell' && e.name === 'Web')).toHaveLength(1)
  })

  it('an item no longer in the Library resolves to nothing', () => {
    expect(resolveLibraryRef('Owlbear', library)).toBeNull()
    expect(resolveLibraryRef('Goblin (Spell)', library)).toBeNull()
  })
})

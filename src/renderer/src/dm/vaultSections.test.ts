import { describe, expect, it } from 'vitest'
import type { StatBlock } from '../../../core/library'
import { libraryEntries } from '../../../core/libraryRefs'
import { firstVaultBox, VAULT_SECTIONS, vaultGroups } from './vaultSections'

const monster = (id: string, name: string): StatBlock => ({ id, name, size: 'small', ac: 15, hp: 7, speed: '30 ft.' })
const library = {
  statBlocks: [monster('z', 'Zombie'), monster('g', 'goblin'), monster('a', 'Ancient Red Dragon')],
  spells: [
    { id: 'zorb', name: 'Zorb Burst', shape: 'sphere' as const, size: 20, source: 'XPHB' },
    { id: 'zorb-2', name: 'Zorb Burst', shape: 'sphere' as const, size: 10, source: 'Homebrew' },
  ],
  lairActions: [{ id: 'cave', name: 'Cave', actions: [{ name: 'Rocks', text: 'They fall.' }] }, { id: 'swamp', name: 'Swamp', actions: [{ name: 'Mud', text: 'Slow.' }, { name: 'Gas', text: 'Blind.' }] }],
  customConditions: [{ name: 'Marked', description: 'The hunter knows where it is.' }, { name: 'Hexed' }],
}
const entries = libraryEntries(library)
const names = (section: (typeof VAULT_SECTIONS)[number]) => vaultGroups(entries, section).map((g) => g.rows.map((r) => r.title))
const row = (section: (typeof VAULT_SECTIONS)[number], title: string) => vaultGroups(entries, section).flatMap((g) => g.rows).find((r) => r.title === title)!

describe('the sections of the Vault', () => {
  it('lists every item of the kind, A to Z', () => {
    expect(names('Stat Block')).toEqual([['Ancient Red Dragon', 'goblin', 'Zombie']])
    expect(names('Lair Actions')).toEqual([['Cave', 'Swamp']])
    const conditions = names('Condition')[0]
    expect(conditions).toHaveLength(17)
    expect(conditions.slice(0, 2)).toEqual(['Blinded', 'Charmed'])
    expect(conditions).toContain('Hexed')
  })

  it('All has every kind under its own heading, and leaves none out', () => {
    const groups = vaultGroups(entries, 'All')
    expect(groups.map((g) => g.kind)).toEqual(['Stat Block', 'Spell', 'Lair Actions', 'Condition'])
    expect(groups.flatMap((g) => g.rows)).toHaveLength(entries.length)
  })

  it('marks the built-in Spells, and tells two Spells with one name apart by their source', () => {
    expect(row('Spell', 'Fireball').builtIn).toBe(true)
    expect(row('Spell', 'Zorb Burst · XPHB').builtIn).toBe(false)
    expect(row('Spell', 'Zorb Burst · Homebrew').builtIn).toBe(false)
  })

  it('says in short what an item is', () => {
    expect(row('Stat Block', 'goblin').about).toBe('Small · AC 15 · HP 7')
    expect(row('Spell', 'Burning Hands').about).toBe('Cone · 15 ft · fire')
    expect(row('Lair Actions', 'Cave').about).toBe('1 action')
    expect(row('Lair Actions', 'Swamp').about).toBe('2 actions')
    expect(row('Condition', 'Blinded').about).toBe('5e')
    expect(row('Condition', 'Marked').about).toBe('The hunter knows where it is.')
    expect(row('Condition', 'Hexed').about).toBe('Custom')
  })
})

describe('where the Vault opens first', () => {
  it('at the right of the free area, narrow and clear of the Send box', () => {
    expect(firstVaultBox({ x: 350, y: 56, width: 914, height: 660 }, 600)).toEqual({ x: 924, y: 66, w: 330, h: 524 })
    // No taller than it needs, and never wider than there is room.
    expect(firstVaultBox({ x: 0, y: 56, width: 1920, height: 950 }, null).h).toBe(560)
    expect(firstVaultBox({ x: 350, y: 56, width: 310, height: 660 }, null)).toMatchObject({ x: 360, w: 290 })
  })
})

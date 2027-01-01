import { describe, expect, it } from 'vitest'
import { NO_FILTERS, type StatBlock } from '../../../core/library'
import { libraryEntries } from '../../../core/libraryRefs'
import { NO_SPELL_FILTERS } from '../../../core/spells'
import { CLOSED_VAULT, filtersOn, FIND_ALL, firstVaultBox, foundNotes, foundTemplates, lairsOnStatBlocks, SECTION_NAMES, shownRows, toggledSection, topSpell, VAULT_SECTIONS, VAULT_SUPPORT, vaultGroups, type VaultFilters, type VaultFind } from './vaultSections'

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

  it('has the Notes after All; they are a tree of their own, not rows of the Library', () => {
    expect(VAULT_SECTIONS).toEqual(['All', 'Note', 'Stat Block', 'Spell', 'Lair Actions', 'Condition'])
    expect(vaultGroups(entries, 'Note')).toEqual([])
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

  it('has a Spell’s other details for the tooltip of its row, which has no room for them (#488)', () => {
    const spells = [{ id: 'ward', name: 'Ward', level: 1, castingTime: '1 reaction', range: '60 ft', duration: '1 round' }, { id: 'hum', name: 'Hum' }]
    const rows = vaultGroups(libraryEntries({ ...library, spells }), 'Spell')[0].rows
    const of = (title: string) => rows.find((r) => r.title === title)!
    expect(of('Ward')).toMatchObject({ about: '1st · No area', details: 'Casting time 1 reaction · Range 60 ft · Duration 1 round' })
    expect(of('Hum').details).toBe('')
    expect(row('Stat Block', 'goblin').details).toBe('')
  })
})

describe('the search and filters of the Vault', () => {
  const beasts = libraryEntries({
    ...library,
    statBlocks: [{ ...monster('w', 'Wolf'), type: 'beast' }, { ...monster('c', 'Cat'), type: 'beast' }, { ...monster('g', 'Goblin'), type: 'humanoid (goblinoid)' }],
  })
  const found = (section: (typeof VAULT_SECTIONS)[number], find: Partial<VaultFind>) =>
    vaultGroups(beasts, section, { ...FIND_ALL, ...find }).map((g) => [g.kind, g.rows.map((r) => r.title)] as const)
  const filters: VaultFilters = { statBlocks: { ...NO_FILTERS, types: ['beast'] }, spells: { ...NO_SPELL_FILTERS, shapes: ['cone'], damageTypes: ['fire'] } }

  it('finds Stat Blocks by name and type line, and Spells by shape, damage, source and name, the best first', () => {
    expect(found('Stat Block', { query: 'goblinoid' })).toEqual([['Stat Block', ['Goblin']]])
    expect(found('Stat Block', { query: 'BEAST' })).toEqual([['Stat Block', ['Cat', 'Wolf']]])
    expect(found('Spell', { query: 'fire cone' })).toEqual([['Spell', ['Burning Hands']]])
    // The best match first, not A to Z.
    expect(found('Spell', { query: 'fireball' })).toEqual([['Spell', ['Fireball', 'Delayed Blast Fireball']]])
    expect(found('Spell', { query: 'homebrew' })).toEqual([['Spell', ['Zorb Burst · Homebrew']]])
  })

  it('finds Lair Actions by what they do, and Conditions by name and description', () => {
    expect(found('Lair Actions', { query: 'blind' })).toEqual([['Lair Actions', ['Swamp']]])
    expect(found('Condition', { query: 'hunter' })).toEqual([['Condition', ['Marked']]])
    expect(found('Condition', { query: 'bli' })).toEqual([['Condition', ['Blinded']]])
  })

  it('puts a match in the name of Lair Actions and Conditions before one in their text', () => {
    const swamps = libraryEntries({
      statBlocks: [],
      spells: [],
      lairActions: [{ id: 'bog', name: 'Bog', actions: [{ name: 'Gas', text: 'From the swamp.' }] }, { id: 'swamp', name: 'Swamp', actions: [{ name: 'Mud', text: 'Slow.' }] }],
      customConditions: [{ name: 'Lost', description: 'In a swamp.' }, { name: 'Swamped' }],
    })
    expect(vaultGroups(swamps, 'All', { ...FIND_ALL, query: 'swamp' }).map((g) => g.rows.map((r) => r.title))).toEqual([['Swamp', 'Bog'], ['Swamped', 'Lost']])
  })

  it('shortens a kind with many hits while All is searched, so the next kinds show, but not to save one row', () => {
    const many = (n: number, kind: string) => ({ rows: Array.from({ length: n }, (_, i) => `${kind} ${i}`) })
    const shown = (...counts: number[]) => shownRows(counts.map((n, i) => many(n, `${i}`)), true).map((rows) => rows.length)
    expect(shown(20, 6, 5, 1)).toEqual([4, 4, 5, 1])
    // With hits in one kind only there is nothing to make room for.
    expect(shown(20, 0)).toEqual([20, 0])
    expect(shownRows([many(20, 'a'), many(9, 'b')], false).map((rows) => rows.length)).toEqual([20, 9])
    expect(shownRows([many(20, 'a'), many(9, 'b')], true)[0]).toEqual(['a 0', 'a 1', 'a 2', 'a 3'])
  })

  it('All searches every kind and leaves out those without a hit', () => {
    expect(found('All', { query: 'they fall' })).toEqual([['Lair Actions', ['Cave']]])
    expect(found('All', { query: 'xyzzy' })).toEqual([])
    expect(found('All', {}).map(([kind]) => kind)).toEqual(['Stat Block', 'Spell', 'Lair Actions', 'Condition'])
  })

  it('All keeps a kind whose entries could not all be read, hit or not', () => {
    const skipped = { Spell: [{ index: 0, label: 'Half a Spell', message: '"shape" is missing' }], 'Lair Actions': [] }
    const groups = vaultGroups(beasts, 'All', { ...FIND_ALL, query: 'wolf' }, skipped)
    expect(groups.map((g) => [g.kind, g.rows.map((r) => r.title), g.skipped])).toEqual([
      ['Stat Block', ['Wolf'], []],
      ['Spell', [], skipped.Spell],
    ])
  })

  it('narrows a section by its own filters and the search together, and leaves All whole', () => {
    expect(found('Stat Block', { filters })).toEqual([['Stat Block', ['Cat', 'Wolf']]])
    expect(found('Stat Block', { filters, query: 'wo' })).toEqual([['Stat Block', ['Wolf']]])
    expect(found('Stat Block', { filters, query: 'goblin' })).toEqual([['Stat Block', []]])
    expect(found('Spell', { filters })).toEqual([['Spell', ['Burning Hands']]])
    expect(found('All', { filters, query: 'goblin' })).toContainEqual(['Stat Block', ['Goblin']])
    expect(found('All', { filters })).toEqual(found('All', {}))
    expect(vaultGroups(beasts, 'Stat Block', { ...FIND_ALL, filters })[0].total).toBe(3)
  })

  it('counts the filters that are on in a section', () => {
    expect(VAULT_SECTIONS.map((s) => filtersOn(filters, s))).toEqual([0, 0, 1, 2, 0, 0])
  })

  it('lists the Recent Spells first, marked, only while the search is empty', () => {
    const recent = ['web', 'Fireball']
    const rows = (query: string) => vaultGroups(beasts, 'Spell', { ...FIND_ALL, recent, query })[0].rows.map((r) => [r.title, r.recent])
    expect(rows('').slice(0, 3)).toEqual([['Web', true], ['Fireball', true], ['Alarm', false]])
    expect(rows('fireball')[0]).toEqual(['Fireball', false])
  })

  it('has as top Spell the first the Spell search lists, or none', () => {
    expect(topSpell(beasts, { ...FIND_ALL, query: 'fire cone' })?.name).toBe('Burning Hands')
    expect(topSpell(beasts, { ...FIND_ALL, recent: ['Web'] })?.name).toBe('Web')
    expect(topSpell(beasts, { ...FIND_ALL, query: 'xyzzy' })).toBeNull()
  })

  it('a Spell without an area is listed and found as any other, and is the top one where it matches best, not the one under it (#488)', () => {
    const sparks = { id: 'sparks', name: 'Spark Bolt', level: 0, range: '120 ft', damageType: 'fire' as const }
    const burst = { id: 'burst', name: 'Spark Bolt Burst', shape: 'sphere' as const, size: 10 }
    const all = libraryEntries({ statBlocks: [], spells: [sparks, burst], lairActions: [], customConditions: [] })
    const find = { ...FIND_ALL, query: 'spark bolt' }
    expect(vaultGroups(all, 'Spell', find)[0].rows.map((r) => [r.title, r.about])).toEqual([['Spark Bolt', 'Cantrip · No area · fire'], ['Spark Bolt Burst', 'Sphere · 10 ft radius']])
    expect(topSpell(all, find)?.name).toBe('Spark Bolt')
    expect(topSpell(all, { ...find, query: 'burst' })?.name).toBe('Spark Bolt Burst')
  })
})

describe('the Notes a search of the Vault finds', () => {
  const note = (path: string, folder = false) => ({ path, folder })
  const entries = [note('NPCs', true), note('NPCs/Lila the Bold.md'), note('NPCs/Old Bob.md'), note('Bob.md'), note('Places/Bobbing Docks.png'), note('Rumours.md')]
  const paths = (query: string) => foundNotes(entries, query)?.map((e) => e.path)

  it('has the best name first, and never a folder', () => {
    expect(paths('bob')).toEqual(['Bob.md', 'Places/Bobbing Docks.png', 'NPCs/Old Bob.md'])
    expect(paths('npcs')).toEqual(['NPCs/Lila the Bold.md', 'NPCs/Old Bob.md'])
    expect(paths('NPCS bob')).toEqual(['NPCs/Old Bob.md'])
  })

  it('looks in the name the DM sees, so not in ".md"', () => {
    expect(paths('md')).toEqual([])
    expect(paths('png')).toEqual(['Places/Bobbing Docks.png'])
  })

  it('is nothing to go by without a search, and finds none in a folder that is not there', () => {
    expect(foundNotes(entries, '  ')).toBeNull()
    expect(foundNotes(null, 'bob')).toEqual([])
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

describe('the key of a section (J for the Notes)', () => {
  it('opens the Vault there, goes there from another section, and closes it when that shows', () => {
    const open = { ...CLOSED_VAULT, open: true }
    expect(toggledSection(CLOSED_VAULT, 'Note')).toEqual({ open: true, folded: false, section: 'Note' })
    expect(toggledSection({ ...CLOSED_VAULT, section: 'Note' }, 'Note')).toEqual({ open: true, folded: false, section: 'Note' })
    for (const section of ['All', 'Spell'] as const) expect(toggledSection({ ...open, section }, 'Note')).toEqual({ open: true, folded: false, section: 'Note' })
    expect(toggledSection({ ...open, section: 'Note' }, 'Note')).toEqual({ open: false, folded: false, section: 'Note' })
  })

  it('unfolds a folded Vault, there, and never closes it (#400)', () => {
    const folded = { ...CLOSED_VAULT, open: true, folded: true, section: 'Note' } as const
    for (const section of [undefined, 'Note'] as const) expect(toggledSection(folded, section)).toEqual({ open: true, folded: false, section: 'Note' })
    expect(toggledSection({ ...folded, section: 'Spell' }, 'Note')).toEqual({ open: true, folded: false, section: 'Note' })
  })

  it('without a section (L) opens it where it was last, and closes it', () => {
    expect(toggledSection({ ...CLOSED_VAULT, section: 'Spell' })).toEqual({ open: true, folded: false, section: 'Spell' })
    expect(toggledSection({ ...CLOSED_VAULT, open: true, section: 'Spell' })).toEqual({ open: false, folded: false, section: 'Spell' })
  })
})

describe('the supporting items of the Vault (#398)', () => {
  it('come after the sections with what the DM keeps, and are not in All', () => {
    expect(VAULT_SUPPORT.map((s) => SECTION_NAMES[s])).toEqual(['Feature Templates', 'Marker Textures', 'Import and export'])
    for (const section of VAULT_SUPPORT) expect(vaultGroups(entries, section)).toEqual([])
  })

  it('finds Feature Templates by name and text, the best name first; all of them in the file’s order without a search', () => {
    const templates = [
      { index: 0, id: 'tail', name: 'Tail', section: 'actions' as const, template: 'A bite of the tail: {atk:str} to hit.' },
      { index: 2, id: 'bite', name: 'Bite', section: 'actions' as const, template: '{atk:str} to hit.' },
    ]
    expect(foundTemplates(templates, '').map((t) => t.name)).toEqual(['Tail', 'Bite'])
    expect(foundTemplates(templates, 'bite').map((t) => t.name)).toEqual(['Bite', 'Tail'])
    expect(foundTemplates(templates, 'claw')).toEqual([])
  })

  it('lists the Stat Blocks with lair actions beside the Lair Actions, found by name or what happens', () => {
    const lair = libraryEntries({ ...library, statBlocks: [monster('g', 'goblin'), { ...monster('a', 'Ancient Red Dragon'), lairActions: [{ name: 'Magma', text: 'Erupts from the ground.' }] }] })
    const found = lairsOnStatBlocks(lair, 'erupts')
    expect(found.map((l) => [l.row.title, l.row.about, l.lair.actions[0].name])).toEqual([['Ancient Red Dragon', '1 action', 'Magma']])
    expect(lairsOnStatBlocks(lair, 'goblin')).toEqual([])
  })
})

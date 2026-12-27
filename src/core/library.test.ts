import { describe, expect, it } from 'vitest'
import {
  abilityModifier,
  activeFilterCount,
  challengeRating,
  filterOptions,
  filterStatBlocks,
  type LibraryFilters,
  NO_FILTERS,
  CR_VALUES,
  crLabel,
  creatureType,
  emptyLibraryJson,
  formatBonus,
  centredSquare,
  fitWithin,
  imageNeedsPreparing,
  parseLibrary,
  preparedImagePath,
  searchStatBlocks,
  sourceGroup,
  withStatBlockImage,
} from './library'
import sample from './sampleLibrary.json'

const goblin = { id: 'goblin', name: 'Goblin', size: 'small' as const, ac: 15, hp: 7, speed: '30 ft.' }
const library = (statBlocks: unknown[], extra: object = {}) => JSON.stringify({ schemaVersion: 1, statBlocks, ...extra })

describe('parseLibrary', () => {
  it('reads Stat Blocks with their optional fields', () => {
    const parsed = parseLibrary(library([{ ...goblin, colour: '#AA3300', image: 'images/goblin.webp', text: 'Nimble Escape.' }]))

    expect(parsed).toEqual({
      ok: true,
      statBlocks: [{ ...goblin, colour: '#aa3300', image: 'images/goblin.webp', text: 'Nimble Escape.' }],
      errors: [],
      spells: [],
      spellErrors: [],
    })
  })

  it('reads where a Stat Block came from', () => {
    const parsed = parseLibrary(library([{ ...goblin, source: 'SRD 5.1 · CC-BY-4.0, via Open5e' }]))

    expect(parsed.ok && parsed.statBlocks).toEqual([{ ...goblin, source: 'SRD 5.1 · CC-BY-4.0, via Open5e' }])
  })

  it('reads an empty Library', () => {
    expect(parseLibrary(emptyLibraryJson())).toEqual({ ok: true, statBlocks: [], errors: [], spells: [], spellErrors: [] })
  })

  it('skips a bad entry and reports it, keeping the others', () => {
    const parsed = parseLibrary(library([goblin, { id: 'orc', name: 'Orc', size: 'big', ac: 13, hp: 15, speed: '30 ft.' }, { name: 'Wolf' }]))

    expect(parsed.ok && parsed.statBlocks.map((s) => s.id)).toEqual(['goblin'])
    expect(parsed.ok && parsed.errors).toEqual([
      { index: 1, label: 'orc', message: expect.stringContaining('"size"') },
      { index: 2, label: 'Wolf', message: 'Needs an "id"' },
    ])
  })

  it.each([
    ['ac', { ac: 0 }],
    ['hp', { hp: 7.5 }],
    ['speed', { speed: '' }],
    ['colour', { colour: 'red' }],
    ['image outside the folder', { image: '../secret.png' }],
    ['absolute image path', { image: '/etc/passwd' }],
    ['file URL image', { image: 'file:///etc/passwd' }],
    ['text', { text: 3 }],
    ['source', { source: 5 }],
  ])('rejects a bad %s', (_field, change) => {
    const parsed = parseLibrary(library([{ ...goblin, ...change }]))

    expect(parsed.ok && parsed.statBlocks).toEqual([])
    expect(parsed.ok && parsed.errors).toHaveLength(1)
  })

  it('reads the full stat block sections', () => {
    const full = {
      ...goblin,
      type: 'humanoid (goblinoid), neutral evil',
      acNote: 'leather armor, shield',
      hpFormula: '2d6',
      abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 },
      savingThrows: { dex: 4 },
      skills: { Stealth: 6 },
      damageVulnerabilities: 'bludgeoning',
      damageResistances: 'cold',
      damageImmunities: 'poison',
      conditionImmunities: 'poisoned',
      senses: 'darkvision 60 ft., passive Perception 9',
      languages: 'Common, Goblin',
      challenge: '1/4 (50 XP)',
      traits: [{ name: 'Nimble Escape', text: 'Disengage or Hide as a bonus action.' }],
      actions: [{ name: 'Scimitar', text: '+4 to hit.' }],
      bonusActions: [{ name: 'Dash', text: 'Moves.' }],
      reactions: [{ name: 'Parry', text: '+2 AC.' }],
      legendaryActions: [{ name: 'Detect', text: 'Perception check.' }],
      legendaryActionsPerRound: 2,
      initiativeBonus: 5,
      lairActions: [{ name: 'Tremor', text: 'The ground shakes.' }],
    }

    const parsed = parseLibrary(library([full]))

    expect(parsed.ok && parsed.statBlocks[0]).toEqual(full)
  })

  it.each([
    ['ability score out of range', { abilities: { str: 31, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } }],
    ['missing ability score', { abilities: { str: 10 } }],
    ['saving throw for no ability', { savingThrows: { luck: 2 } }],
    ['skill bonus that is not a number', { skills: { Stealth: '+6' } }],
    ['action without a name', { actions: [{ text: 'Hits.' }] }],
    ['traits that are not a list', { traits: 'Nimble' }],
    ['senses that are not text', { senses: 60 }],
    ['legendary actions per round of 0', { legendaryActionsPerRound: 0 }],
    ['initiative bonus that is not a whole number', { initiativeBonus: 2.5 }],
    ['initiative bonus written as text', { initiativeBonus: '+2' }],
    ['lair action without text', { lairActions: [{ name: 'Tremor' }] }],
  ])('rejects a %s', (_case, change) => {
    const parsed = parseLibrary(library([{ ...goblin, ...change }]))

    expect(parsed.ok && parsed.errors).toHaveLength(1)
  })

  it('accepts an https image URL', () => {
    const parsed = parseLibrary(library([{ ...goblin, image: 'https://example.com/goblin.png' }]))

    expect(parsed.ok && parsed.statBlocks[0].image).toBe('https://example.com/goblin.png')
  })

  it('reports a second Stat Block with the same id', () => {
    const parsed = parseLibrary(library([goblin, { ...goblin, name: 'Goblin Boss' }]))

    expect(parsed.ok && parsed.statBlocks).toHaveLength(1)
    expect(parsed.ok && parsed.errors[0].message).toContain('already has the id')
  })

  it('refuses a file from a newer schema', () => {
    expect(parseLibrary(JSON.stringify({ schemaVersion: 2, statBlocks: [] }))).toEqual({ ok: false, error: expect.stringContaining('newer') })
  })

  it.each([['not json', '{'], ['no version', '{"statBlocks":[]}'], ['no list', '{"schemaVersion":1}'], ['a list', '[]']])('refuses %s', (_case, json) => {
    expect(parseLibrary(json).ok).toBe(false)
  })

  it("reads an action's optional area effect and keeps it", () => {
    const effect = { shape: 'cylinder', size: 10, damageType: 'fire', duration: 'Instantaneous' }
    const parsed = parseLibrary(library([{ ...goblin, actions: [{ name: 'Flame Burst', text: 'Burns.', effect }, { name: 'Bite', text: 'Bites.' }] }]))

    expect(parsed.ok && parsed.statBlocks[0].actions).toEqual([{ name: 'Flame Burst', text: 'Burns.', effect }, { name: 'Bite', text: 'Bites.' }])
  })

  it.each([
    ['an unknown shape', { shape: 'blob', size: 10 }],
    ['no size', { shape: 'cone' }],
    ['an unknown damage type', { shape: 'cone', size: 15, damageType: 'bananas' }],
    ['a width of 0', { shape: 'line', size: 30, width: 0 }],
  ])('skips a Stat Block whose area effect has %s', (_case, effect) => {
    const parsed = parseLibrary(library([{ ...goblin, actions: [{ name: 'Odd', text: '', effect }] }]))

    expect(parsed.ok && parsed.errors[0].message).toContain('"effect"')
  })

  it('reads the sample Library without errors', () => {
    const parsed = parseLibrary(JSON.stringify(sample))

    expect(parsed.ok && parsed.errors).toEqual([])
    expect(parsed.ok && parsed.statBlocks.length).toBeGreaterThanOrEqual(8)
    expect(parsed.ok && parsed.statBlocks.every((s) => s.abilities && s.actions?.length && s.challenge)).toBe(true)
  })
})

describe('Token Images in the Library', () => {
  it('prepares web URLs and local files that are not WebP in images/', () => {
    expect(imageNeedsPreparing(undefined)).toBe(false)
    expect(imageNeedsPreparing('images/goblin.webp')).toBe(false)
    expect(imageNeedsPreparing('https://example.com/goblin.webp')).toBe(true)
    expect(imageNeedsPreparing('images/goblin.png')).toBe(true)
    expect(imageNeedsPreparing('art/goblin.webp')).toBe(true)
  })

  it('names the prepared image after the Stat Block, safely', () => {
    expect(preparedImagePath('goblin')).toBe('images/goblin.webp')
    expect(preparedImagePath('goblin boss/2')).toBe('images/goblin_boss_2.webp')
  })

  it('rewrites one image path and keeps unknown fields', () => {
    const json = library([{ ...goblin, image: 'https://example.com/g.png', source: 'SRD' }, { ...goblin, id: 'g2' }], { license: 'CC-BY-4.0' })

    const rewritten = JSON.parse(withStatBlockImage(json, 'goblin', 'images/goblin.webp'))

    expect(rewritten.license).toBe('CC-BY-4.0')
    expect(rewritten.statBlocks[0]).toEqual({ ...goblin, image: 'images/goblin.webp', source: 'SRD' })
    expect(rewritten.statBlocks[1]).toEqual({ ...goblin, id: 'g2' })
  })

  it('shrinks to at most 512 px on the longest side and never enlarges', () => {
    expect(fitWithin(2048, 1024)).toEqual({ width: 512, height: 256 })
    expect(fitWithin(300, 900)).toEqual({ width: 171, height: 512 })
    expect(fitWithin(200, 100)).toEqual({ width: 200, height: 100 })
  })

  it('crops a Condition Icon to a centred square and shrinks it to 128 px (ADR-0032)', () => {
    expect(centredSquare(300, 200)).toEqual({ sx: 50, sy: 0, side: 200, size: 128 })
    expect(centredSquare(1000, 3000)).toEqual({ sx: 0, sy: 1000, side: 1000, size: 128 })
    // A small image is cropped but never enlarged.
    expect(centredSquare(64, 100)).toEqual({ sx: 0, sy: 18, side: 64, size: 64 })
  })
})

describe('ability scores', () => {
  it('works out modifiers and writes bonuses as a stat block does', () => {
    expect([1, 8, 10, 11, 14, 30].map(abilityModifier)).toEqual([-5, -1, 0, 0, 2, 10])
    expect([4, 0, -1].map(formatBonus)).toEqual(['+4', '+0', '\u22121'])
  })
})

describe('searchStatBlocks', () => {
  const blocks = [
    { ...goblin, id: 'gb', name: 'Goblin Boss' },
    { ...goblin, id: 'g', name: 'Goblin' },
    { ...goblin, id: 'o', name: 'Orc' },
  ]

  it('matches every word, ignoring case, sorted by name', () => {
    expect(searchStatBlocks(blocks, 'gob').map((s) => s.name)).toEqual(['Goblin', 'Goblin Boss'])
    expect(searchStatBlocks(blocks, 'BOSS gob').map((s) => s.name)).toEqual(['Goblin Boss'])
    expect(searchStatBlocks(blocks, '').map((s) => s.name)).toEqual(['Goblin', 'Goblin Boss', 'Orc'])
  })

  it('also matches the type line, so subtypes are found (ADR-0023)', () => {
    const typed = [
      { ...goblin, type: 'humanoid (goblinoid), neutral evil' },
      { ...goblin, id: 'v', name: 'Vrock', type: 'fiend (demon), chaotic evil' },
    ]
    expect(searchStatBlocks(typed, 'goblinoid').map((s) => s.name)).toEqual(['Goblin'])
    expect(searchStatBlocks(typed, 'demon vro').map((s) => s.name)).toEqual(['Vrock'])
  })

  it('puts the best match of the name first, and one only in the type line last', () => {
    const goblinoids = ['Bugbear', 'Dust Goblin', 'Goblin', 'Goblin (copy)', 'Goblin Boss', 'Hobgoblin', 'Nilbog'].map((name) => ({ ...goblin, id: name, name, type: 'humanoid (goblinoid)' }))
    const found = (query: string) => searchStatBlocks(goblinoids, query).map((s) => s.name)
    expect(found('Goblin')).toEqual(['Goblin', 'Goblin (copy)', 'Goblin Boss', 'Dust Goblin', 'Hobgoblin', 'Bugbear', 'Nilbog'])
    expect(found(' goblin ')).toEqual(found('goblin'))
    expect(found('boss gob')).toEqual(['Goblin Boss'])
    expect(found('')).toEqual(['Bugbear', 'Dust Goblin', 'Goblin', 'Goblin (copy)', 'Goblin Boss', 'Hobgoblin', 'Nilbog'])
  })
})

describe('creatureType', () => {
  it.each([
    ['humanoid (goblinoid), neutral evil', 'humanoid'],
    ['Dwarf Humanoid, lawful good', 'humanoid'],
    ['swarm of Tiny beasts, unaligned', 'beast'],
    ['Monstrosities, unaligned', 'monstrosity'],
    ['undead, lawful evil', 'undead'],
    ['humanoid (dragonborn), neutral', 'humanoid'],
    ['shapechanger, neutral (fiend)', 'Other'],
    ['half-dragon humanoid, neutral', 'humanoid'],
    ['beast (plant), unaligned', 'beast'],
    ['plant (beast), unaligned', 'plant'],
    ['', 'Other'],
    [undefined, 'Other'],
  ])('reads %j as %s', (type, expected) => {
    expect(creatureType({ ...goblin, type })).toBe(expected)
  })
})

describe('challengeRating and sourceGroup', () => {
  it('reads the CR from the start of challenge, fractions included', () => {
    expect(['0 (10 XP)', '1/8 (25 XP)', '1/4', '1/2 (100 XP)', '5 (1,800 XP)', ' 30'].map((challenge) => challengeRating({ challenge }))).toEqual([
      0, 0.125, 0.25, 0.5, 5, 30,
    ])
  })

  it('cannot read a CR that is missing or not a 5e CR', () => {
    const unreadable = [undefined, '', '—', 'varies', '1/3', '31', '30.5', '5-6', '1/8th', '0.3']
    expect(unreadable.map((challenge) => challengeRating({ challenge }))).toEqual(unreadable.map(() => null))
  })

  it('reads the decimal fractions Improved Initiative writes as 1/8, 1/4 and 1/2', () => {
    expect(['0.125 (25 XP)', '0.25', '0.5(100 XP)', '2.0'].map((challenge) => challengeRating({ challenge }))).toEqual([0.125, 0.25, 0.5, null])
  })

  it('names CRs as 5e books print them', () => {
    expect(CR_VALUES.slice(0, 6).map(crLabel)).toEqual(['0', '1/8', '1/4', '1/2', '1', '2'])
    expect(CR_VALUES.at(-1)).toBe(30)
  })

  it('groups a source by the part before the first " · ", and has none for an empty one', () => {
    expect(sourceGroup({ source: 'SRD 5.1 · CC-BY-4.0, via Open5e' })).toBe('SRD 5.1')
    expect(sourceGroup({ source: 'MM · p. 42 · extra' })).toBe('MM')
    expect(sourceGroup({ source: 'Tome of Beasts' })).toBe('Tome of Beasts')
    expect(sourceGroup({ source: '  ' })).toBeNull()
    expect(sourceGroup({})).toBeNull()
  })
})

describe('Library filters', () => {
  const blocks = [
    { ...goblin, type: 'humanoid (goblinoid), neutral evil', challenge: '1/4 (50 XP)', source: 'MM · p. 166' },
    { ...goblin, id: 'z', name: 'Zombie', size: 'medium' as const, type: 'undead, neutral evil', challenge: '1/4 (50 XP)', source: 'SRD 5.1 · CC-BY-4.0' },
    { ...goblin, id: 'w', name: 'Wight', size: 'medium' as const, type: 'undead, neutral evil', challenge: '3 (700 XP)', source: 'Tome of Beasts' },
    { ...goblin, id: 'v', name: 'Vrock', size: 'large' as const, type: 'fiend (demon), chaotic evil', challenge: '6 (2,300 XP)', source: 'SRD 5.1' },
    { ...goblin, id: 'm', name: 'Mystery', size: 'medium' as const, type: 'shapechanger' },
  ]
  const names = (filters: Partial<LibraryFilters>, query = '') => filterStatBlocks(searchStatBlocks(blocks, query), { ...NO_FILTERS, ...filters }).map((s) => s.name)

  it('shows everything with no filter on', () => {
    expect(names({})).toEqual(['Goblin', 'Mystery', 'Vrock', 'Wight', 'Zombie'])
    expect(activeFilterCount(NO_FILTERS)).toBe(0)
  })

  it('ORs the picks within one filter', () => {
    expect(names({ types: ['undead', 'fiend'] })).toEqual(['Vrock', 'Wight', 'Zombie'])
    expect(names({ types: ['Other'] })).toEqual(['Mystery'])
    expect(names({ sizes: ['small', 'large'] })).toEqual(['Goblin', 'Vrock'])
    expect(names({ sources: ['SRD 5.1', null] })).toEqual(['Mystery', 'Vrock', 'Zombie'])
  })

  it('ANDs the filters together and with the search', () => {
    const filters = { types: ['undead' as const, 'fiend' as const], sources: ['SRD 5.1'] }
    expect(names(filters)).toEqual(['Vrock', 'Zombie'])
    expect(names(filters, 'demon')).toEqual(['Vrock'])
    expect(activeFilterCount({ ...NO_FILTERS, ...filters })).toBe(2)
  })

  it('keeps a CR range inclusive, either end open, and hides an unreadable CR only while a range is set', () => {
    expect(names({ crMin: 0.25, crMax: 3 })).toEqual(['Goblin', 'Wight', 'Zombie'])
    expect(names({ crMin: 3 })).toEqual(['Vrock', 'Wight'])
    expect(names({ crMax: 0.25 })).toEqual(['Goblin', 'Zombie'])
    expect(activeFilterCount({ ...NO_FILTERS, crMin: 3, crMax: 5 })).toBe(1)
  })

  it('reads a CR range picked high to low as low to high', () => {
    expect(names({ crMin: 3, crMax: 0.25 })).toEqual(['Goblin', 'Wight', 'Zombie'])
  })

  it('offers the types and sources in the Library with counts: types A to Z, sources most used first, Other and No source last', () => {
    const more = [
      ...blocks,
      { ...goblin, id: 'g2', name: 'Goblin Boss', type: 'humanoid (goblinoid)', source: 'MM' },
      { ...goblin, id: 'n', name: 'Nameless', type: 'Odd thing' },
    ]
    expect(filterOptions(more)).toEqual({
      types: [
        { value: 'fiend', count: 1 },
        { value: 'humanoid', count: 2 },
        { value: 'undead', count: 2 },
        { value: 'Other', count: 2 },
      ],
      sources: [
        { value: 'MM', count: 2 },
        { value: 'SRD 5.1', count: 2 },
        { value: 'Tome of Beasts', count: 1 },
        { value: null, count: 2 },
      ],
    })
  })
})

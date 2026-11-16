import { describe, expect, it } from 'vitest'
import { abilityModifier, emptyLibraryJson, formatBonus, fitWithin, imageNeedsPreparing, parseLibrary, preparedImagePath, searchStatBlocks, withStatBlockImage } from './library'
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
})

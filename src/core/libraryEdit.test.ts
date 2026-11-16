import { describe, expect, it } from 'vitest'
import { addStatBlocks, deleteStatBlock, duplicateStatBlock, emptyLibraryJson, importStatBlocks, parseLibrary, sameStatBlock, updateStatBlock } from './library'

const goblin = { id: 'goblin', name: 'Goblin', size: 'small' as const, ac: 15, hp: 7, speed: '30 ft.' }
const library = (statBlocks: unknown[], extra: object = {}) => JSON.stringify({ schemaVersion: 1, statBlocks, ...extra })
const entries = (json: string) => JSON.parse(json).statBlocks as Record<string, unknown>[]

describe('addStatBlocks', () => {
  it('adds a new Stat Block with an id made from its name, keeping the file valid and unknown fields as written', () => {
    const json = library([{ ...goblin, source: 'SRD' }, { name: 'Broken' }], { license: 'CC-BY-4.0' })

    const result = addStatBlocks(json, [{ name: 'Goblin Boss', size: 'small', ac: 17, hp: 21, speed: '30 ft.', homebrew: true }])

    expect(result.added).toEqual([{ id: 'goblin-boss', name: 'Goblin Boss' }])
    expect(result.rejected).toEqual([])
    const root = JSON.parse(result.json)
    expect(root.license).toBe('CC-BY-4.0')
    expect(root.statBlocks).toEqual([
      { ...goblin, source: 'SRD' },
      { name: 'Broken' },
      { id: 'goblin-boss', name: 'Goblin Boss', size: 'small', ac: 17, hp: 21, speed: '30 ft.', homebrew: true },
    ])
    const parsed = parseLibrary(result.json)
    expect(parsed.ok && parsed.statBlocks.map((s) => s.id)).toEqual(['goblin', 'goblin-boss'])
  })

  it('adds a Stat Block whose name is taken as a copy, never replacing the one there', () => {
    const json = library([goblin, { ...goblin, id: 'goblin-copy', name: 'Goblin (copy)' }])

    const result = addStatBlocks(json, [
      { ...goblin, ac: 12 },
      { ...goblin, id: 'other', ac: 13 },
    ])

    expect(result.added).toEqual([
      { id: 'goblin-copy-2', name: 'Goblin (copy 2)' },
      { id: 'other', name: 'Goblin (copy 3)' },
    ])
    expect(entries(result.json).map((e) => [e.id, e.name, e.ac])).toEqual([
      ['goblin', 'Goblin', 15],
      ['goblin-copy', 'Goblin (copy)', 15],
      ['goblin-copy-2', 'Goblin (copy 2)', 12],
      ['other', 'Goblin (copy 3)', 13],
    ])
  })

  it('keeps a given id when it is free', () => {
    const result = addStatBlocks(library([]), [{ ...goblin, id: 'gob-1' }])

    expect(result.added).toEqual([{ id: 'gob-1', name: 'Goblin' }])
  })

  it('rejects an invalid Stat Block with the same message loading gives, and adds the rest', () => {
    const result = addStatBlocks(library([]), [{ ...goblin, ac: 0 }, { ...goblin, id: 'orc', name: 'Orc' }])

    expect(result.rejected).toEqual([{ index: 0, label: 'goblin', message: '"ac" must be a whole number above 0' }])
    expect(entries(result.json).map((e) => e.id)).toEqual(['orc'])
  })

  it('refuses to write to a file that cannot be read as a Library', () => {
    expect(() => addStatBlocks('{', [goblin])).toThrow('not valid JSON')
    expect(() => addStatBlocks(JSON.stringify({ schemaVersion: 2, statBlocks: [] }), [goblin])).toThrow('newer')
  })
})

describe('updateStatBlock', () => {
  it('replaces the fields the editor knows, keeps unknown fields and the id, and leaves other entries alone', () => {
    const json = library([{ ...goblin, colour: '#112233', text: 'old', homebrew: true }, { name: 'Broken' }], { license: 'CC-BY-4.0' })

    const updated = updateStatBlock(json, 'goblin', { ...goblin, id: 'ignored', name: 'Goblin Archer', hp: 9, actions: [{ name: 'Shortbow', text: '+4 to hit.' }] })

    const root = JSON.parse(updated)
    expect(root.license).toBe('CC-BY-4.0')
    expect(root.statBlocks).toEqual([
      { ...goblin, name: 'Goblin Archer', hp: 9, actions: [{ name: 'Shortbow', text: '+4 to hit.' }], homebrew: true },
      { name: 'Broken' },
    ])
    expect(parseLibrary(updated).ok).toBe(true)
  })

  it('round-trips lair actions through library.json', () => {
    const lairActions = [{ name: 'Magma Eruption', text: 'Magma erupts from a point on the ground.' }]

    const updated = updateStatBlock(library([goblin]), 'goblin', { ...goblin, lairActions })

    expect(JSON.parse(updated).statBlocks[0].lairActions).toEqual(lairActions)
    const parsed = parseLibrary(updated)
    expect(parsed.ok && parsed.statBlocks[0].lairActions).toEqual(lairActions)
  })

  it('refuses an invalid edit with the message loading gives, and a Stat Block that is not there', () => {
    const json = library([goblin])

    expect(() => updateStatBlock(json, 'goblin', { ...goblin, size: 'big' })).toThrow('"size" must be one of')
    expect(() => updateStatBlock(json, 'orc', goblin)).toThrow('No Stat Block with the id "orc"')
  })
})

describe('duplicateStatBlock', () => {
  it('adds a copy under a new name and id, unknown fields and all', () => {
    const json = library([{ ...goblin, source: 'SRD' }, { ...goblin, id: 'orc', name: 'Orc' }])

    const { json: duplicated, id } = duplicateStatBlock(json, 'goblin')

    expect(id).toBe('goblin-copy')
    expect(entries(duplicated)).toEqual([
      { ...goblin, source: 'SRD' },
      { ...goblin, id: 'orc', name: 'Orc' },
      { ...goblin, id: 'goblin-copy', name: 'Goblin (copy)', source: 'SRD' },
    ])
    expect(duplicateStatBlock(duplicated, 'goblin-copy').id).toBe('goblin-copy-2')
  })
})

describe('deleteStatBlock', () => {
  it('removes only that Stat Block', () => {
    const json = library([goblin, { name: 'Broken' }, { ...goblin, id: 'orc', name: 'Orc' }], { license: 'CC-BY-4.0' })

    const deleted = deleteStatBlock(json, 'goblin')

    expect(JSON.parse(deleted)).toEqual({ schemaVersion: 1, license: 'CC-BY-4.0', statBlocks: [{ name: 'Broken' }, { ...goblin, id: 'orc', name: 'Orc' }] })
    expect(() => deleteStatBlock(deleted, 'goblin')).toThrow('No Stat Block')
  })
})

describe('the duplicate rule for imports (ADR-0020)', () => {
  const full = {
    ...goblin,
    type: 'humanoid (goblinoid), neutral evil',
    actions: [{ name: 'Scimitar', text: '+4 to hit.' }],
    abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 },
  }
  const { id: _id, ...incoming } = full

  it('counts Stat Blocks as identical whatever their id, source and image', () => {
    expect(sameStatBlock(full, { ...full, id: 'other', source: 'SRD 5.1', image: 'https://example.com/g.png' })).toBe(true)
    expect(sameStatBlock(full, { ...full, abilities: { ...full.abilities, cha: 9 } })).toBe(false)
    expect(sameStatBlock(full, { ...full, name: 'Goblin Boss' })).toBe(false)
    expect(sameStatBlock(full, { ...full, colour: '#112233' })).toBe(false)
  })

  it('skips an entry identical to one in the Library, adds one that differs as a copy, and a new one as it is', () => {
    const json = library([full, { name: 'Broken' }])

    const result = importStatBlocks(json, [incoming, { ...incoming, hp: 9 }, { ...incoming, name: 'Wolf' }, { name: 'No size' }])

    expect(result.outcomes).toEqual([
      { kind: 'already', id: 'goblin' },
      { kind: 'added', id: 'goblin-copy', name: 'Goblin (copy)' },
      { kind: 'added', id: 'wolf', name: 'Wolf' },
      { kind: 'rejected', message: expect.stringContaining('"size"') },
    ])
    expect(entries(result.json).map((e) => e.name)).toEqual(['Goblin', 'Broken', 'Goblin (copy)', 'Wolf'])
  })

  it('fills in the source of an identical Stat Block that has none, and keeps a source the DM gave', () => {
    const json = library([full, { ...full, id: 'wolf', name: 'Wolf', source: 'Mine' }])

    const result = importStatBlocks(json, [
      { ...incoming, source: 'SRD 5.1' },
      { ...incoming, name: 'Wolf', source: 'SRD 5.1' },
    ])

    expect(result.outcomes).toEqual([
      { kind: 'sourceAdded', id: 'goblin' },
      { kind: 'already', id: 'wolf' },
    ])
    expect(entries(result.json).map((e) => e.source)).toEqual(['SRD 5.1', 'Mine'])
  })

  it('matches names ignoring case and a "(copy)" the duplicate rule added, so importing again adds no further copy', () => {
    expect(sameStatBlock(full, { ...full, name: 'GOBLIN' })).toBe(true)
    const json = library([{ ...full, hp: 9 }])

    const first = importStatBlocks(json, [incoming])
    const second = importStatBlocks(first.json, [incoming])

    expect(first.outcomes).toEqual([{ kind: 'added', id: 'goblin-copy', name: 'Goblin (copy)' }])
    expect(second.outcomes).toEqual([{ kind: 'already', id: 'goblin-copy' }])
  })

  it('skips an entry identical to one added earlier in the same import', () => {
    const result = importStatBlocks(emptyLibraryJson(), [incoming, incoming])

    expect(result.outcomes).toEqual([
      { kind: 'added', id: 'goblin', name: 'Goblin' },
      { kind: 'already', id: 'goblin' },
    ])
  })
})

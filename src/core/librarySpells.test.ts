import { describe, expect, it } from 'vitest'
import { addSpell, deleteSpell, importSpells, parseLibrary, updateSpell, validateSpell } from './library'

const library = (extra: object) => JSON.stringify({ schemaVersion: 1, statBlocks: [], ...extra })

describe('parseLibrary reads Library Spells', () => {
  it('reads a spells list next to statBlocks', () => {
    const parsed = parseLibrary(
      library({
        spells: [
          { id: 'acid-wave', name: 'Acid Wave', shape: 'line', size: 60, width: 10, damageType: 'acid', duration: 'Instantaneous', text: 'Burns.' },
          { id: 'mist', name: 'Mist', shape: 'cube', size: 20 },
        ],
      }),
    )

    expect(parsed.ok && parsed.spells).toEqual([
      { id: 'acid-wave', name: 'Acid Wave', shape: 'line', size: 60, width: 10, damageType: 'acid', duration: 'Instantaneous', text: 'Burns.' },
      { id: 'mist', name: 'Mist', shape: 'cube', size: 20 },
    ])
  })

  it('loads an older Library without spells', () => {
    const parsed = parseLibrary(library({}))
    expect(parsed.ok && parsed.spells).toEqual([])
    expect(parsed.ok && parsed.spellErrors).toEqual([])
  })

  it('reports a bad Spell and keeps the others', () => {
    const parsed = parseLibrary(
      library({
        spells: [
          { id: 'a', name: 'A', shape: 'blob', size: 10 },
          { id: 'b', name: 'B', shape: 'sphere', size: 0 },
          { id: 'c', name: 'C', shape: 'sphere', size: 10, damageType: 'cheese' },
          { name: 'No id', shape: 'sphere', size: 10 },
          'not an object',
          { id: 'ok', name: 'Ok', shape: 'cone', size: 15 },
          { id: 'ok', name: 'Ok again', shape: 'cone', size: 15 },
        ],
      }),
    )

    expect(parsed.ok && parsed.spells.map((s) => s.id)).toEqual(['ok'])
    expect(parsed.ok && parsed.spellErrors.map((e) => [e.index, e.label])).toEqual([
      [0, 'a'],
      [1, 'b'],
      [2, 'c'],
      [3, 'No id'],
      [4, 'Entry 5'],
      [6, 'ok'],
    ])
    expect(parsed.ok && parsed.errors).toEqual([])
  })

  it('refuses a spells field that is not a list', () => {
    const parsed = parseLibrary(library({ spells: {} }))
    expect(parsed.ok).toBe(false)
  })
})

const spellsOf = (json: string) => JSON.parse(json).spells as Record<string, unknown>[]
const mist = { id: 'mist', name: 'Mist', shape: 'cube', size: 20 }

describe('editing Library Spells', () => {
  it('adds a Spell to an older Library, with an id made from its name, keeping the rest of the file', () => {
    const json = JSON.stringify({ schemaVersion: 1, statBlocks: [{ name: 'Broken' }], license: 'CC' })

    const result = addSpell(json, { name: 'Acid Wave', shape: 'line', size: 60, damageType: 'acid' })

    expect(result.id).toBe('acid-wave')
    const root = JSON.parse(result.json)
    expect(root.license).toBe('CC')
    expect(root.statBlocks).toEqual([{ name: 'Broken' }])
    expect(root.spells).toEqual([{ id: 'acid-wave', name: 'Acid Wave', shape: 'line', size: 60, damageType: 'acid' }])
  })

  it('gives an added Spell a free id', () => {
    const json = library({ spells: [mist] })
    expect(addSpell(json, { name: 'Mist!', shape: 'sphere', size: 5 }).id).toBe('mist-2')
  })

  it('refuses an invalid Spell or a name another Library Spell has, writing nothing', () => {
    const json = library({ spells: [mist] })
    expect(() => addSpell(json, { name: 'Bad', shape: 'blob', size: 5 })).toThrow(/shape/)
    expect(() => addSpell(json, { name: 'MIST', shape: 'sphere', size: 5 })).toThrow(/Mist/)
  })

  it('updates a Spell, keeping its id and fields outside the schema, dropping schema fields the edit leaves out', () => {
    const json = library({ spells: [{ ...mist, damageType: 'cold', homebrew: true }, { id: 'other', name: 'Other', shape: 'cone', size: 15 }] })

    const updated = updateSpell(json, 'mist', { id: 'ignored', name: 'Thick Mist', shape: 'sphere', size: 30, text: 'Heavily obscured.' })

    expect(spellsOf(updated)).toEqual([
      { id: 'mist', name: 'Thick Mist', shape: 'sphere', size: 30, text: 'Heavily obscured.', homebrew: true },
      { id: 'other', name: 'Other', shape: 'cone', size: 15 },
    ])
    expect(() => updateSpell(json, 'mist', { name: 'other', shape: 'cone', size: 15 })).toThrow(/Other/)
    expect(() => updateSpell(json, 'mist', { name: 'Mist', shape: 'cone', size: -1 })).toThrow(/size/)
    expect(() => updateSpell(json, 'nope', mist)).toThrow(/nope/)
  })

  it('deletes a Spell', () => {
    const json = library({ spells: [mist, { id: 'other', name: 'Other', shape: 'cone', size: 15 }] })
    expect(spellsOf(deleteSpell(json, 'mist')).map((s) => s.id)).toEqual(['other'])
  })

  it('checks a Spell the way loading does', () => {
    expect(validateSpell(mist)).toEqual(mist)
    expect(validateSpell({ ...mist, width: 0 })).toMatch(/width/)
  })
})

describe("a Spell's source and concentration (#124)", () => {
  it('reads source and concentration, leaving both out when unset', () => {
    const parsed = parseLibrary(
      library({
        spells: [
          { id: 'fireball', name: 'Fireball', shape: 'sphere', size: 20, source: 'XPHB · p. 274' },
          { id: 'cloudkill', name: 'Cloudkill', shape: 'sphere', size: 20, duration: 'Up to 10 minutes', concentration: true },
          mist,
        ],
      }),
    )

    expect(parsed.ok && parsed.spells).toEqual([
      { id: 'fireball', name: 'Fireball', shape: 'sphere', size: 20, source: 'XPHB · p. 274' },
      { id: 'cloudkill', name: 'Cloudkill', shape: 'sphere', size: 20, duration: 'Up to 10 minutes', concentration: true },
      mist,
    ])
  })

  it('refuses a source that is not text or a concentration that is not true or false', () => {
    expect(validateSpell({ ...mist, source: 5 })).toMatch(/source/)
    expect(validateSpell({ ...mist, concentration: 'yes' })).toMatch(/concentration/)
  })

  it('lets two Library Spells share a name when their sources differ', () => {
    const json = library({ spells: [{ id: 'fireball', name: 'Fireball', shape: 'sphere', size: 20, source: 'PHB' }] })

    const result = addSpell(json, { name: 'Fireball', shape: 'sphere', size: 20, source: 'XPHB', concentration: false })

    expect(result.id).toBe('fireball-2')
    expect(spellsOf(result.json)[1]).toEqual({ id: 'fireball-2', name: 'Fireball', shape: 'sphere', size: 20, source: 'XPHB', concentration: false })
    expect(() => addSpell(json, { name: 'fireball', shape: 'cone', size: 5, source: 'PHB' })).toThrow(/Fireball/)
  })
})

describe('importing Spells under the same-name rule (#124)', () => {
  const xphbFireball = { name: 'Fireball', shape: 'sphere', size: 20, damageType: 'fire', duration: 'Instantaneous', text: 'A fiery explosion.', source: 'XPHB · p. 274' }

  it('adds a Spell with an id made from its name, keeping its source', () => {
    const flameOrb = { ...xphbFireball, name: 'Flame Orb' }
    const { json, outcomes } = importSpells(library({}), [flameOrb])
    expect(outcomes).toEqual([{ kind: 'added', id: 'flame-orb', name: 'Flame Orb' }])
    expect(spellsOf(json)).toEqual([{ id: 'flame-orb', ...flameOrb }])
  })

  it('skips a Spell identical, apart from id and source, to one in the Library or earlier in the import', () => {
    const json = library({ spells: [{ id: 'mine', ...xphbFireball, source: 'PHB' }] })

    const result = importSpells(json, [{ ...xphbFireball, name: 'FIREBALL ' }, mist, { ...mist, source: 'Homebrew' }])

    expect(result.outcomes).toEqual([
      { kind: 'already', id: 'mine' },
      { kind: 'added', id: 'mist', name: 'Mist' },
      { kind: 'already', id: 'mist' },
    ])
    expect(spellsOf(result.json).map((s) => s.id)).toEqual(['mine', 'mist'])
  })

  it('skips a Spell that places the same area as the built-in SRD 5.1 spell of its name, whatever its text', () => {
    const srd = { name: 'Fireball', shape: 'sphere', size: 20, damageType: 'fire', duration: 'Instantaneous', text: 'SRD text.', source: 'SRD 5.1' }
    const concentration = { name: 'Cloudkill', shape: 'sphere', size: 20, damageType: 'poison', duration: 'Up to 10 minutes', concentration: true }

    const { outcomes } = importSpells(library({}), [srd, concentration])

    expect(outcomes).toEqual([
      { kind: 'already', id: 'srd:fireball' },
      { kind: 'already', id: 'srd:cloudkill' },
    ])
  })

  it('adds the same name with different data as its own entry, never replacing the one there', () => {
    const json = library({ spells: [{ id: 'fireball', ...xphbFireball }] })

    const result = importSpells(json, [
      { ...xphbFireball, size: 40, source: 'Homebrew' },
      { ...xphbFireball, shape: 'cube', source: undefined },
    ])

    expect(result.outcomes).toEqual([
      { kind: 'added', id: 'fireball-2', name: 'Fireball' },
      { kind: 'added', id: 'fireball-3', name: 'Fireball' },
    ])
    expect(spellsOf(result.json).map((s) => [s.size, s.shape, s.source])).toEqual([
      [20, 'sphere', 'XPHB · p. 274'],
      [40, 'sphere', 'Homebrew'],
      [20, 'cube', undefined],
    ])
  })

  it('counts a Line without a width as 5 ft wide, no duration as instantaneous and no concentration as false', () => {
    const json = library({ spells: [{ id: 'bolt', name: 'Bolt', shape: 'line', size: 60 }] })

    const { outcomes } = importSpells(json, [{ name: 'Bolt', shape: 'line', size: 60, width: 5, duration: 'Instantaneous', concentration: false }])

    expect(outcomes).toEqual([{ kind: 'already', id: 'bolt' }])
  })

  it('rejects an invalid Spell with the loading message', () => {
    expect(importSpells(library({}), [{ name: 'Bad', shape: 'blob', size: 5 }]).outcomes).toEqual([{ kind: 'rejected', message: expect.stringMatching(/shape/) }])
  })
})

import { describe, expect, it } from 'vitest'
import { addSpell, deleteSpell, parseLibrary, updateSpell, validateSpell } from './library'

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

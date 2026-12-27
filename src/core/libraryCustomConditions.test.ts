import { describe, expect, it } from 'vitest'
import { addCustomCondition, deleteCustomCondition, mergeCustomConditions, readCustomConditions, updateCustomCondition } from './libraryCustomConditions'

const library = (extra: object = {}) => JSON.stringify({ schemaVersion: 1, statBlocks: [], ...extra })
const listIn = (json: string) => JSON.parse(json).customConditions

describe("the Library's Custom Conditions", () => {
  it('reads none from a Library without the list, and skips entries without a name', () => {
    expect(readCustomConditions(library())).toEqual([])
    expect(readCustomConditions(library({ customConditions: [{ name: 'Hexed', description: 'Cursed' }, { name: ' ' }, 'Blessed', { name: 'Marked' }] }))).toEqual([
      { name: 'Hexed', description: 'Cursed' },
      { name: 'Marked' },
    ])
  })

  it('adds a new name to the end of the list, made when the file has none, keeping the rest of the file', () => {
    const json = addCustomCondition(library({ spells: [] }), { name: ' Hexed ', description: 'Cursed' })
    expect(JSON.parse(json)).toEqual({ schemaVersion: 1, statBlocks: [], spells: [], customConditions: [{ name: 'Hexed', description: 'Cursed' }] })
    expect(listIn(addCustomCondition(json, { name: 'Blessed' }))).toEqual([{ name: 'Hexed', description: 'Cursed' }, { name: 'Blessed' }])
  })

  it('refuses a name already in the list, ignoring case, and an empty one', () => {
    const json = addCustomCondition(library(), { name: 'Hexed' })
    expect(() => addCustomCondition(json, { name: 'HEXED' })).toThrow('already')
    expect(() => addCustomCondition(json, { name: '  ' })).toThrow()
  })

  it('refuses the name of a 5e condition or the Concentrating mark, as the Conditions box does', () => {
    expect(() => addCustomCondition(library(), { name: ' poisoned ' })).toThrow('"Poisoned" is a 5e condition')
    expect(() => addCustomCondition(library(), { name: 'Concentrating' })).toThrow('"Concentrating" is a mark of its own')
  })

  it('edits a description by name, or takes it off when left empty', () => {
    const json = addCustomCondition(library(), { name: 'Hexed', description: 'Cursed' })
    const edited = updateCustomCondition(json, 'hexed', 'Cursed by Kaelen')
    expect(listIn(edited)).toEqual([{ name: 'Hexed', description: 'Cursed by Kaelen' }])
    expect(listIn(updateCustomCondition(edited, 'Hexed', ' '))).toEqual([{ name: 'Hexed' }])
    expect(() => updateCustomCondition(json, 'Blessed', 'x')).toThrow()
  })

  it('removes one by name', () => {
    const json = addCustomCondition(addCustomCondition(library(), { name: 'Hexed' }), { name: 'Blessed' })
    expect(listIn(deleteCustomCondition(json, 'HEXED'))).toEqual([{ name: 'Blessed' }])
  })
})

describe("merging a Project's Custom Conditions into the Library on open", () => {
  it("adds the Project's names the Library lacks; a name it has keeps the Library's description", () => {
    const json = addCustomCondition(library(), { name: 'Hexed', description: 'Library text' })
    const merged = mergeCustomConditions(json, [{ name: 'hexed', description: 'Project text' }, { name: 'Blessed', description: '+1d4' }, { name: 'Marked' }])
    expect(listIn(merged)).toEqual([{ name: 'Hexed', description: 'Library text' }, { name: 'Blessed', description: '+1d4' }, { name: 'Marked' }])
  })

  it('leaves the file text as it was when there is nothing to add', () => {
    const json = library()
    expect(mergeCustomConditions(json, [])).toBe(json)
    const withHexed = addCustomCondition(json, { name: 'Hexed' })
    expect(mergeCustomConditions(withHexed, [{ name: 'Hexed', description: 'other' }])).toBe(withHexed)
  })
})

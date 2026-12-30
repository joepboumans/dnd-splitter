import { describe, expect, it } from 'vitest'
import { parseLibrary, updateStatBlock } from './library'
import { addFeatureTemplate, deleteFeatureTemplate, readFeatureTemplates, updateFeatureTemplate } from './libraryFeatureTemplates'

const library = (extra: object) => JSON.stringify({ schemaVersion: 1, statBlocks: [], ...extra })
const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.' }
const scimitar = {
  name: 'Scimitar',
  text: 'Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 5 (1d6 + 2) slashing damage.',
  template: 'Melee Weapon Attack: {atk:dex} to hit, reach 5 ft., one target. Hit: {dmg:1d6+dex} slashing damage.',
}

describe('a Feature keeps its Feature Template', () => {
  it('reads a template next to the text', () => {
    const parsed = parseLibrary(library({ statBlocks: [{ ...goblin, actions: [scimitar] }] }))
    expect(parsed.ok && parsed.statBlocks[0].actions).toEqual([scimitar])
  })

  it('keeps a Feature whose template has a bad placeholder as plain text, and reports it', () => {
    const parsed = parseLibrary(library({ statBlocks: [{ ...goblin, actions: [{ ...scimitar, template: '{atk:dx} to hit' }] }] }))
    expect(parsed.ok && parsed.statBlocks.map((s) => s.actions)).toEqual([[{ name: scimitar.name, text: scimitar.text }]])
    expect(parsed.ok && parsed.errors).toEqual([
      { index: 0, label: 'goblin', message: '"template" of "Scimitar" left out: "{atk:dx}" needs an ability: str, dex, con, int, wis, cha or finesse' },
    ])
  })

  it('refuses to save a Feature with a bad template', () => {
    expect(() => updateStatBlock(library({ statBlocks: [goblin] }), 'goblin', { ...goblin, actions: [{ ...scimitar, template: '{pb:x}' }] })).toThrow('"template" of "Scimitar"')
  })

  it('writes the template back when the Stat Block is saved', () => {
    const json = updateStatBlock(library({ statBlocks: [goblin] }), 'goblin', { ...goblin, actions: [scimitar] })
    expect(JSON.parse(json).statBlocks[0].actions).toEqual([scimitar])
  })
})

const bite = { name: 'Bite', section: 'actions', template: 'Melee Weapon Attack: {atk:str} to hit. Hit: {dmg:1d8+str} piercing damage.' }

const idOf = (json: string, name: string) => readFeatureTemplates(json).templates.find((t) => t.name === name)!.id

describe("the Library's own Feature Templates", () => {
  it('reads none from a Library without a featureTemplates list', () => {
    expect(readFeatureTemplates(library({}))).toEqual({ templates: [], errors: [] })
  })

  it('reads each template with its place in the list, skipping bad ones', () => {
    const json = library({
      featureTemplates: [
        bite,
        { name: 'Breath', section: 'actions', template: 'DC {dc:con}', effect: { shape: 'cone', size: 15, damageType: 'fire' } },
        { name: 'Odd', section: 'spells', template: 'x' },
        { name: '', section: 'traits', template: 'x' },
        { name: 'Bad', section: 'traits', template: '{dmg:str}' },
        { name: 'Blob', section: 'traits', template: 'x', effect: { shape: 'blob', size: 5 } },
      ],
    })

    const { templates, errors } = readFeatureTemplates(json)

    expect(templates).toEqual([
      { index: 0, id: '["Bite","actions","Melee Weapon Attack: {atk:str} to hit. Hit: {dmg:1d8+str} piercing damage."]', ...bite },
      { index: 1, id: '["Breath","actions","DC {dc:con}",{"shape":"cone","size":15,"damageType":"fire"}]', name: 'Breath', section: 'actions', template: 'DC {dc:con}', effect: { shape: 'cone', size: 15, damageType: 'fire' } },
    ])
    expect(errors.map((e) => [e.index, e.message])).toEqual([
      [2, '"section" must be one of traits, actions, bonusActions, reactions, legendaryActions, lairActions'],
      [3, 'Needs a "name"'],
      [4, '"{dmg:str}" needs dice and an ability, such as {dmg:1d6+str}'],
      [5, '"effect": "shape" must be one of sphere, cone, line, cube, cylinder'],
    ])
  })

  it('treats a featureTemplates field that is not a list as having none, with one error', () => {
    expect(readFeatureTemplates(library({ featureTemplates: {} })).errors.map((e) => e.message)).toEqual(['"featureTemplates" must be a list'])
  })

  it('adds, edits and deletes templates, keeping the rest of the file', () => {
    const start = library({ statBlocks: [goblin], featureTemplates: [{ ...bite, note: 'mine' }], other: 1 })

    const added = addFeatureTemplate(start, { name: ' Claw ', section: 'actions', template: '{dmg:1d6+str}' })
    expect(readFeatureTemplates(added).templates.map((t) => t.name)).toEqual(['Bite', 'Claw'])

    const edited = updateFeatureTemplate(added, idOf(added, 'Bite'), { ...bite, template: '{dmg:2d8+str}' })
    expect(JSON.parse(edited).featureTemplates[0]).toEqual({ ...bite, template: '{dmg:2d8+str}', note: 'mine' })

    const deleted = deleteFeatureTemplate(edited, idOf(edited, 'Bite'))
    expect(JSON.parse(deleted)).toEqual({ schemaVersion: 1, statBlocks: [goblin], featureTemplates: [{ name: 'Claw', section: 'actions', template: '{dmg:1d6+str}' }], other: 1 })
  })

  it('refuses an invalid template, writing nothing', () => {
    expect(() => addFeatureTemplate(library({}), { name: 'X', section: 'actions', template: '{atk}' })).toThrow('"{atk}" needs an ability')
  })

  it('edits and deletes the one it was given, wherever that is by now, and never another in its place', () => {
    const claw = { ...bite, name: 'Claw' }
    const before = library({ featureTemplates: [bite, claw] })
    const id = idOf(before, 'Bite')
    const moved = library({ featureTemplates: [claw, 'odd', bite] })
    expect(JSON.parse(updateFeatureTemplate(moved, id, { ...bite, name: 'Big Bite' })).featureTemplates).toEqual([claw, 'odd', { ...bite, name: 'Big Bite' }])
    expect(JSON.parse(deleteFeatureTemplate(moved, id)).featureTemplates).toEqual([claw, 'odd'])

    // Taken out, or written differently: refused, naming it.
    for (const left of [[claw], [{ ...bite, template: 'Hit.' }, claw]]) {
      expect(() => updateFeatureTemplate(library({ featureTemplates: left }), id, bite)).toThrow('library.json no longer has "Bite" as it was here')
      expect(() => deleteFeatureTemplate(library({ featureTemplates: left }), id)).toThrow('library.json no longer has "Bite" as it was here')
    }
  })
})

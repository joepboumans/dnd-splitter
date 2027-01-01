import { describe, expect, it } from 'vitest'
import { importSpells, type Spell } from '../library'
import { CONVERTERS } from './index'
import type { LibraryConverter } from './converter'

// A Spell exported and imported again is the same one (ADR-0028, ADR-0041), in every format. Invented spells.

const burst: Spell = { id: 'burst', name: 'Ember Burst', level: 3, castingTime: '1 action', range: '150 ft', save: 'Dex', shape: 'sphere', size: 20, damageType: 'fire', duration: 'Instantaneous', text: 'Embers fly.\nThen they fall.' }
const touch: Spell = { id: 'touch', name: 'Guiding Touch', level: 0, castingTime: '1 action', range: 'Touch', duration: 'Up to 1 minute', concentration: true, text: 'It finds its way.' }

/** Each as it is in a Library, in the app's own words; they come back as they are. */
const SPELLS: [what: string, spell: Spell][] = [
  ['every detail and an area at a distance', burst],
  ['a cantrip without an area', touch],
  ['a level but no area', { ...touch, level: 2 }],
  ['no level', { ...touch, level: undefined }],
  ['no casting time', { ...burst, castingTime: undefined }],
  ['no range', { ...burst, range: undefined }],
  ['no save', { ...burst, save: undefined }],
  ['nothing but a name and its duration', { id: 'hum', name: 'Hum', duration: '1 hour' }],
  ['no details and a cone', { id: 'fan', name: 'Frost Fan', shape: 'cone', size: 30, damageType: 'cold', duration: 'Instantaneous' }],
  ['a cone from the caster', { ...burst, range: 'Self (15-ft cone)', shape: 'cone', size: 15 }],
  ['a line from the caster', { ...burst, range: 'Self (60-ft line)', shape: 'line', size: 60, width: 5 }],
  ['a sphere around the caster', { ...burst, range: 'Self (10-ft radius)', size: 10 }],
  ['a cylinder around the caster', { ...burst, range: 'Self (10-ft radius)', size: 10, shape: 'cylinder' }],
  ['a cube at the caster', { ...burst, range: 'Self (15-ft cube)', size: 15, shape: 'cube' }],
  ['a cone whose range is only Self', { ...burst, range: 'Self', shape: 'cone', size: 15 }],
  ['a sphere whose range is only Self', { ...burst, range: 'Self' }],
  ['a cone somewhere else', { ...burst, range: '60 ft', shape: 'cone', size: 15 }],
  ['a line somewhere else', { ...burst, range: '120 ft', shape: 'line', size: 60, width: 5 }],
  ['a cylinder', { ...burst, range: '1 mile', shape: 'cylinder', size: 10 }],
  ['another area than its range has', { ...burst, range: 'Self (30-ft radius)', size: 10 }],
  ['an area in its range only', { ...touch, range: 'Self (30-ft radius)' }],
  ['a range that is no distance', { ...touch, range: 'Sight' }],
  ['an unlimited range', { ...touch, range: 'Unlimited' }],
  ['a special range', { ...touch, range: 'Special' }],
  ['a range of its own', { ...touch, range: '120 ft, or 60 ft under water' }],
  ['a bonus action', { ...touch, castingTime: '1 bonus action' }],
  ['a reaction and what it is taken on', { ...touch, castingTime: '1 reaction, which you take when you are hit' }],
  ['a casting time of minutes', { ...touch, castingTime: '10 minutes' }],
  ['a choice of casting times', { ...touch, castingTime: '1 action or 8 hours' }],
  ['a casting time of days', { ...touch, castingTime: '2 days' }],
  ['a casting time of its own', { ...touch, castingTime: 'while you sleep' }],
  ['two saves', { ...touch, save: 'Str/Dex' }],
  ['a duration without concentration', { ...touch, duration: '10 minutes', concentration: undefined }],
  ['a duration until it is dispelled', { ...touch, duration: 'Until dispelled', concentration: undefined }],
  ['a duration until it is triggered', { ...touch, duration: 'Until dispelled or triggered', concentration: undefined }],
  ['a duration of its own', { ...touch, duration: 'Until the next dawn', concentration: undefined }],
]

/** Texts that name what the Spell does not have, or that look like what an export writes before a text. */
const MISLEADING: typeof SPELLS = [
  ['an area and a damage type only its text has', { ...touch, text: 'It sheds light in a 20-foot radius.\n\nIt takes 1d4 radiant damage.' }],
  ['an area only its text has', { ...touch, damageType: 'fire', text: 'It sheds light in a 20-foot radius.' }],
  ['a damage type only its text has', { ...burst, damageType: undefined, text: 'It takes 1d4 radiant damage.' }],
  ['a level, and an area only its text has', { ...touch, level: 2, text: 'It sheds light in a 20-foot radius.' }],
  ['a text that is an area', { ...touch, level: 2, text: '20-foot-radius sphere' }],
  ['a text that is a save', { ...touch, level: 2, text: 'Dex save\n\nElse it falls.' }],
  ['a text that starts with its area', { ...burst, range: 'Self (15-ft cone)', shape: 'cone', size: 15, text: '15-foot cone\nIt burns.' }],
]

const withoutBlanks = (spell: object) => Object.fromEntries(Object.entries(spell).filter(([, value]) => value !== undefined))

function exported(converter: LibraryConverter, spell: Spell) {
  const { text, notes } = converter.exportFile([], [spell])
  const imported = converter.importFile(text)
  if (!imported.ok) throw new Error(imported.error)
  return { spell: imported.entries[0]!.spell, notes }
}

describe.each(CONVERTERS.map((c) => [c.name, c] as const))('a Spell exported to %s and imported again (#488)', (_, converter) => {
  it.each([...SPELLS, ...MISLEADING])('is the same one: %s', (_, spell) => {
    const back = exported(converter, spell)
    const { id: _id, ...fields } = spell
    expect(back.spell).toEqual(withoutBlanks(fields))
    expect(back.notes).toEqual([])
    const library = `${JSON.stringify({ schemaVersion: 1, statBlocks: [], spells: [withoutBlanks(spell)] }, null, 2)}\n`
    expect(importSpells(library, [back.spell])).toEqual({ json: library, outcomes: [{ kind: 'already', id: spell.id }] })
  })
})

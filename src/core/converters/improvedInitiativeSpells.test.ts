import { describe, expect, it } from 'vitest'
import { improvedInitiative } from './improvedInitiative'

/** Improved Initiative spells, shaped like `common/Spell.ts`: every area and damage type only in `Description`. */
const iiSpell = (fields: object) => ({
  Id: 'x',
  Version: '3.17.3',
  Name: 'X',
  Path: '',
  Source: '',
  Level: 3,
  School: 'Evocation',
  CastingTime: '1 action',
  Range: '150 feet',
  Components: 'V, S, M',
  Duration: 'Instantaneous',
  Classes: ['Wizard'],
  Description: '',
  Ritual: false,
  ...fields,
})

const fireball = iiSpell({ Id: 'fb', Name: 'Fire Burst', Source: 'Homebrew', Description: 'Each creature in a 20-foot-radius sphere takes 8d6 fire damage.' })
const bolt = iiSpell({ Id: 'bolt', Name: 'Bolt', Duration: 'Concentration, up to 1 minute', Description: 'A 60-foot line of lightning, 4d6 lightning damage.' })
const shield = iiSpell({ Id: 'shield', Name: 'Shield', Description: 'A barrier of force.' })

const entriesOf = (root: unknown) => {
  const imported = improvedInitiative.importFile(JSON.stringify(root))
  if (!imported.ok) throw new Error(imported.error)
  return imported.entries
}

describe('Improved Initiative Spell import (#124)', () => {
  it('reads `Spells.<id>` from an export-all-data file, the area and damage type from the Description', () => {
    const [entry] = entriesOf({ 'Spells.fb': fireball, Settings: {} })
    expect(entry).toEqual({
      index: 0,
      label: 'Fire Burst',
      kind: 'spell',
      notes: [],
      spell: { name: 'Fire Burst', level: 3, castingTime: '1 action', range: '150 ft', shape: 'sphere', size: 20, damageType: 'fire', duration: 'Instantaneous', text: fireball.Description, source: 'Homebrew' },
    })
  })

  it('gives a Line with no stated width 5 ft, and reads concentration from the Duration', () => {
    const [entry] = entriesOf({ Spells: ['bolt'], 'Spells.bolt': bolt })
    expect(entry!.spell).toMatchObject({ shape: 'line', size: 60, width: 5, damageType: 'lightning', duration: 'Up to 1 minute', concentration: true })
  })

  it('reads creatures and spells from one file, a spell without an area too (#488)', () => {
    const goblin = { Name: 'Goblin', Type: 'Small humanoid', HP: { Value: 7 }, AC: { Value: 15 }, Speed: ['30 ft.'] }
    const entries = entriesOf({ 'Creatures.goblin': goblin, 'Spells.shield': shield, 'ImprovedInitiative.Spells.fb': JSON.stringify(fireball) })
    expect(entries.map((e) => [e.index, e.label, e.kind, e.skipped])).toEqual([
      [0, 'Goblin', 'statBlock', undefined],
      [1, 'Shield', 'spell', undefined],
      [2, 'Fire Burst', 'spell', undefined],
    ])
    expect(entries[1]!.spell).toEqual({ name: 'Shield', level: 3, castingTime: '1 action', range: '150 ft', duration: 'Instantaneous', text: 'A barrier of force.' })
  })

  it('reads the details in the words of the app, and a level 0 as a cantrip only where somebody filled the spell in (#488)', () => {
    const details = (fields: object) => {
      const { level, castingTime, range, save } = entriesOf([iiSpell({ ...fields, Description: 'A Wisdom saving throw ends it.' })])[0]!.spell!
      return { level, castingTime, range, save }
    }
    // It has no field for a save, and a text may name one that is not the spell's.
    expect(details({ Level: 0, CastingTime: '1 bonus action', Range: 'Touch' })).toEqual({ level: 0, castingTime: '1 bonus action', range: 'Touch', save: undefined })
    expect(details({ Level: 0, School: '', CastingTime: '', Range: '' })).toEqual({ level: undefined, castingTime: undefined, range: undefined, save: undefined })
    expect(details({ Level: '3', CastingTime: 1, Range: null })).toEqual({ level: undefined, castingTime: undefined, range: undefined, save: undefined })
  })

  it('reads back what an export wrote before the Description, and takes it off the text (#488)', () => {
    const read = (Description: string) => entriesOf([iiSpell({ Level: 0, School: '', Description })])[0]!.spell
    expect(read('fire damage\n\nA mote.')).toEqual({ name: 'X', castingTime: '1 action', range: '150 ft', damageType: 'fire', duration: 'Instantaneous', text: 'A mote.' })
    expect(read('Cantrip, 20-foot-radius sphere, fire damage, Dex save\n\nA mote.')).toMatchObject({ level: 0, shape: 'sphere', size: 20, damageType: 'fire', save: 'Dex', text: 'A mote.' })
    expect(read('60-foot line that is 10 feet wide, Str/Dex save')).toMatchObject({ shape: 'line', size: 60, width: 10, save: 'Str/Dex' })
    // Words that only look like it stay the text's.
    for (const text of ['Make a Wis save\n\nOr fall.', 'Cantrip of fire damage', 'Cold fire damage', '20-foot-radius sphere of ice']) expect(read(text)!.text).toBe(text)
  })

  it('reads a plain list of spells', () => {
    expect(entriesOf([fireball, shield]).map((e) => [e.kind, e.label])).toEqual([
      ['spell', 'Fire Burst'],
      ['spell', 'Shield'],
    ])
  })

  it('writes Spells as `Spells.<id>`, the area and damage written into the Description', () => {
    const exported = improvedInitiative.exportFile(
      [],
      [
        { id: 'storm', name: 'Storm', shape: 'cylinder', size: 10, damageType: 'lightning', duration: 'Up to 1 minute', concentration: true, text: 'Crackles.', source: 'Homebrew' },
        { id: 'mist', name: 'Mist', shape: 'cube', size: 20 },
      ],
    )

    const root = JSON.parse(exported.text)
    expect(root.Spells).toEqual(['storm', 'mist'])
    expect(root['Spells.storm']).toMatchObject({
      Id: 'storm',
      Name: 'Storm',
      Source: 'Homebrew',
      Duration: 'Concentration, up to 1 minute',
      Description: '10-foot-radius cylinder, lightning damage\n\nCrackles.',
    })
    expect(root['Spells.mist']).toMatchObject({ Duration: 'Instantaneous', Description: '20-foot cube' })
  })

  it('writes the details, and those it has no field for into the Description (#488)', () => {
    const write = (fields: object) => {
      const { text, notes } = improvedInitiative.exportFile([], [{ id: 'x', name: 'X', ...fields }])
      return { ...JSON.parse(text)['Spells.x'], notes }
    }
    expect(write({ level: 3, castingTime: '1 action', range: '150 ft', save: 'Dex', shape: 'sphere', size: 20, damageType: 'fire', text: 'Boom.' })).toMatchObject({
      Level: 3,
      CastingTime: '1 action',
      Range: '150 feet',
      Description: '20-foot-radius sphere, fire damage, Dex save\n\nBoom.',
      notes: [],
    })
    // It must have a level and has 0 for none, so a cantrip says so.
    expect(write({ level: 0, castingTime: '1 bns', range: 'touch', text: 'Hum.' })).toMatchObject({ Level: 0, CastingTime: '1 bonus action', Range: 'Touch', Description: 'Cantrip\n\nHum.' })
    expect(write({ text: 'Hum.' })).toMatchObject({ Level: 0, CastingTime: '', Range: '', Description: 'Hum.' })
    expect(write({ save: 'Varies', text: 'Hum.' })).toMatchObject({ Description: 'Hum.', notes: [{ label: 'X', message: 'Improved Initiative has no field for its save "Varies", which is left out' }] })
    // An "Up to" means concentration there, so without it there is none.
    expect(write({ duration: 'Up to 1 hour' }).Duration).toBe('1 hour')
    expect(write({ duration: 'Up to 1 hour', concentration: true }).Duration).toBe('Concentration, up to 1 hour')
  })

  it('writes a Spell without an area with no area in its Description (#488)', () => {
    const root = JSON.parse(improvedInitiative.exportFile([], [{ id: 'guidance', name: 'Guidance', text: 'A helping hand.' }, { id: 'bolt', name: 'Spark Bolt', damageType: 'fire', text: 'A mote.' }]).text)
    expect(root['Spells.guidance'].Description).toBe('A helping hand.')
    expect(root['Spells.bolt'].Description).toBe('fire damage\n\nA mote.')
  })
})

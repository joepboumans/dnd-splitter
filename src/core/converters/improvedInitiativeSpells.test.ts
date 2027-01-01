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
      spell: { name: 'Fire Burst', shape: 'sphere', size: 20, damageType: 'fire', duration: 'Instantaneous', text: fireball.Description, source: 'Homebrew' },
    })
  })

  it('gives a Line with no stated width 5 ft, and reads concentration from the Duration', () => {
    const [entry] = entriesOf({ Spells: ['bolt'], 'Spells.bolt': bolt })
    expect(entry!.spell).toMatchObject({ shape: 'line', size: 60, width: 5, damageType: 'lightning', duration: 'Up to 1 minute', concentration: true })
  })

  it('skips a spell without an area, saying so, and reads creatures and spells from one file', () => {
    const goblin = { Name: 'Goblin', Type: 'Small humanoid', HP: { Value: 7 }, AC: { Value: 15 }, Speed: ['30 ft.'] }
    const entries = entriesOf({ 'Creatures.goblin': goblin, 'Spells.shield': shield, 'ImprovedInitiative.Spells.fb': JSON.stringify(fireball) })
    expect(entries.map((e) => [e.index, e.label, e.kind, e.skipped])).toEqual([
      [0, 'Goblin', 'statBlock', undefined],
      [1, 'Shield', 'spell', 'No area'],
      [2, 'Fire Burst', 'spell', undefined],
    ])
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

  it('writes a Spell without an area with no area in its Description (#488)', () => {
    const root = JSON.parse(improvedInitiative.exportFile([], [{ id: 'guidance', name: 'Guidance', text: 'A helping hand.' }, { id: 'bolt', name: 'Spark Bolt', damageType: 'fire', text: 'A mote.' }]).text)
    expect(root['Spells.guidance'].Description).toBe('A helping hand.')
    expect(root['Spells.bolt'].Description).toBe('fire damage\n\nA mote.')
  })
})

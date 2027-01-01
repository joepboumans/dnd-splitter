import { describe, expect, it } from 'vitest'
import { importOpen5eRecords, open5e } from './open5e'

/** Open5e v2 `/spells/` records, trimmed to the fields that matter here. */
const v2Fireball = {
  key: 'srd-2024_fireball',
  name: 'Fireball',
  desc: 'A bright streak flashes from you to a point you choose within range and then blossoms into an explosion of flame.',
  higher_level: 'The damage increases by 1d6 for each spell slot level above 3.',
  level: 3,
  school: { name: 'Evocation', key: 'evocation' },
  casting_time: 'action',
  range_text: '150 feet',
  range: 150,
  saving_throw_ability: 'dexterity',
  duration: 'instantaneous',
  concentration: false,
  shape_type: 'sphere',
  shape_size: 20,
  shape_size_unit: 'feet',
  damage_types: ['fire'],
  document: { key: 'srd-2024', name: 'System Reference Document 5.2' },
}

const v2WallOfFire = {
  key: 'srd-2014_wall-of-fire',
  name: 'Wall of Fire',
  desc: 'You create a wall of fire on a solid surface within range.',
  school: { name: 'Evocation', key: 'evocation' },
  casting_time: 'action',
  duration: '1 minute',
  concentration: true,
  shape_type: null,
  damage_types: ['fire'],
  document: { key: 'srd-2014', name: 'System Reference Document 5.1' },
}

const v2MoonBeam = {
  ...v2WallOfFire,
  key: 'srd-2014_moonbeam',
  name: 'Moonbeam',
  desc: 'A silvery beam of pale light shines down in a 5-foot-radius, 40-foot-high cylinder centered on a point within range.',
  damage_types: [],
}

const v2Line = {
  ...v2WallOfFire,
  key: 'kp_acid-line',
  name: 'Acid Line',
  desc: 'Acid sprays from your hand, dealing 3d6 acid damage.',
  duration: 'instantaneous',
  concentration: false,
  shape_type: 'line',
  shape_size: 30,
  shape_size_unit: 'feet',
  damage_types: [],
  document: { key: 'deep-magic', name: 'Deep Magic for 5th Edition' },
}

/** An Open5e v1 `/spells/` record: no area fields, the area only in prose. */
const v1ConeOfCold = {
  slug: 'cone-of-cold',
  name: 'Cone of Cold',
  desc: 'A blast of cold air erupts from your hands. Each creature in a 60-foot cone must make a Constitution saving throw. A creature takes 8d8 cold damage on a failed save.',
  higher_level: '',
  range: 'Self',
  duration: 'Instantaneous',
  concentration: 'no',
  casting_time: '1 action',
  level: '5th-level',
  school: 'Evocation',
  document__slug: 'wotc-srd',
  document__title: 'Systems Reference Document',
}

const v1Bless = { ...v1ConeOfCold, slug: 'bless', name: 'Bless', desc: 'You bless up to three creatures.', duration: 'Up to 1 minute', concentration: 'yes' }

describe('Open5e Spell import (#124)', () => {
  it('takes a v2 spell\'s shape, size, damage type and duration from its fields', () => {
    const [entry] = importOpen5eRecords([v2Fireball])
    expect(entry).toEqual({
      index: 0,
      label: 'Fireball',
      kind: 'spell',
      notes: [],
      spell: {
        name: 'Fireball',
        level: 3,
        castingTime: '1 action',
        range: '150 ft',
        save: 'Dex',
        shape: 'sphere',
        size: 20,
        damageType: 'fire',
        duration: 'Instantaneous',
        text: `${v2Fireball.desc}\n${v2Fireball.higher_level}`,
        source: 'SRD 5.2',
      },
    })
  })

  it('reads the area from the text when the fields give none, with concentration from its field', () => {
    const [entry] = importOpen5eRecords([v2MoonBeam])
    expect(entry!.spell).toMatchObject({ shape: 'cylinder', size: 5, duration: 'Up to 1 minute', concentration: true, source: 'SRD 5.1' })
  })

  it('reads a spell without an area, with its details (#488)', () => {
    expect(importOpen5eRecords([v2WallOfFire])).toEqual([
      {
        index: 0,
        label: 'Wall of Fire',
        kind: 'spell',
        notes: [],
        spell: { name: 'Wall of Fire', castingTime: '1 action', damageType: 'fire', duration: 'Up to 1 minute', concentration: true, text: v2WallOfFire.desc, source: 'SRD 5.1' },
      },
    ])
  })

  it('reads the details in the words of the app, leaving out what a record does not say (#488)', () => {
    const read = (fields: object) => importOpen5eRecords([{ ...v2WallOfFire, ...fields }])[0]!.spell!
    const details = (fields: object) => {
      const { level, castingTime, range, save } = read(fields)
      return { level, castingTime, range, save }
    }
    expect(details({ level: 0, casting_time: 'bonus-action', range_text: 'Touch', range: 0, saving_throw_ability: '' })).toEqual({ level: 0, castingTime: '1 bonus action', range: 'Touch', save: undefined })
    expect(details({ level: 9, casting_time: '10minutes', range_text: '1 mile', range: 5280, saving_throw_ability: 'wisdom' })).toEqual({ level: 9, castingTime: '10 minutes', range: '1 mile', save: 'Wis' })
    expect(details({ casting_time: 'reaction', reaction_condition: 'which you take when you fall', range: 60, range_unit: 'feet' })).toEqual({ level: undefined, castingTime: '1 reaction, which you take when you fall', range: '60 ft', save: undefined })
    expect(details({ level: null, casting_time: null, range_text: null, range: 0, saving_throw_ability: null })).toEqual({ level: undefined, castingTime: undefined, range: undefined, save: undefined })
    expect(details({ level: 12, casting_time: 5, range_text: '', range: [], saving_throw_ability: {} })).toEqual({ level: undefined, castingTime: undefined, range: undefined, save: undefined })
  })

  it('gives a Line with no stated width 5 ft, and the damage type from the text when the list is empty', () => {
    expect(importOpen5eRecords([v2Line])[0]!.spell).toMatchObject({ shape: 'line', size: 30, width: 5, damageType: 'acid', source: 'Deep Magic for 5th Edition' })
  })

  it('reads v1 spells from the text, with their duration and concentration as written', () => {
    const [cone, bless] = importOpen5eRecords([v1ConeOfCold, v1Bless])
    expect(cone!.spell).toEqual({ name: 'Cone of Cold', level: 5, castingTime: '1 action', range: 'Self', shape: 'cone', size: 60, damageType: 'cold', duration: 'Instantaneous', text: v1ConeOfCold.desc, source: 'SRD 5.1' })
    expect(bless!.spell).toEqual({ name: 'Bless', level: 5, castingTime: '1 action', range: 'Self', duration: 'Up to 1 minute', concentration: true, text: v1Bless.desc, source: 'SRD 5.1' })
  })

  it('reads the level of a v1 spell from its number or its words (#488)', () => {
    const level = (fields: object) => importOpen5eRecords([{ ...v1Bless, ...fields }])[0]!.spell!.level
    expect(level({ level: '2nd-level', level_int: 2 })).toBe(2)
    expect(level({ level: '3rd-level' })).toBe(3)
    expect(level({ level: 'Cantrip' })).toBe(0)
    expect(level({ level: 'Cantrip', level_int: 0 })).toBe(0)
    expect(level({ level: '' })).toBeUndefined()
  })

  it('reads spells next to monsters in one file', () => {
    const goblin = { name: 'Goblin', size: 'Small', armor_class: 15, hit_points: 7, speed: { walk: 30 } }
    const imported = open5e.importFile(JSON.stringify({ results: [goblin, v2Fireball] }))
    expect(imported.ok && imported.entries.map((e) => [e.index, e.label, e.kind])).toEqual([
      [0, 'Goblin', 'statBlock'],
      [1, 'Fireball', 'spell'],
    ])
  })

  it('writes Spells in the shape of v2 spells, next to the monsters', () => {
    const exported = open5e.exportFile(
      [],
      [
        { id: 'storm', name: 'Storm', shape: 'cylinder', size: 10, damageType: 'lightning', duration: 'Up to 1 minute', concentration: true, text: 'Crackles.', source: 'Homebrew' },
        { id: 'mist', name: 'Mist', shape: 'cube', size: 20 },
      ],
    )

    expect(JSON.parse(exported.text).results).toEqual([
      {
        key: 'storm',
        name: 'Storm',
        desc: 'Crackles.',
        level: null,
        higher_level: '',
        range_text: '',
        casting_time: '',
        reaction_condition: null,
        saving_throw_ability: '',
        duration: '1 minute',
        concentration: true,
        shape_type: 'cylinder',
        shape_size: 10,
        shape_size_unit: 'feet',
        damage_types: ['lightning'],
        document: { name: 'Homebrew' },
      },
      {
        key: 'mist',
        name: 'Mist',
        desc: '',
        level: null,
        higher_level: '',
        range_text: '',
        casting_time: '',
        reaction_condition: null,
        saving_throw_ability: '',
        duration: 'instantaneous',
        concentration: false,
        shape_type: 'cube',
        shape_size: 20,
        shape_size_unit: 'feet',
        damage_types: [],
        document: { name: '' },
      },
    ])
  })

  it('writes the details as Open5e v2 has them (#488)', () => {
    const write = (fields: object) => JSON.parse(open5e.exportFile([], [{ id: 'x', name: 'X', ...fields }]).text).results[0]
    expect(write({ level: 3, castingTime: '1 action', range: '150 ft', save: 'Dex' })).toMatchObject({ level: 3, casting_time: 'action', reaction_condition: null, range_text: '150 feet', saving_throw_ability: 'dexterity' })
    expect(write({ level: 0, castingTime: '1 bonus action', range: 'Self (15-ft cone)', save: 'Str/Dex' })).toMatchObject({ level: 0, casting_time: 'bonus-action', range_text: 'Self (15-foot cone)', saving_throw_ability: 'strength/dexterity' })
    expect(write({ castingTime: '1 rea, when you fall', range: 'Touch', duration: 'Conc, 1 h' })).toMatchObject({ casting_time: 'reaction', reaction_condition: 'when you fall', range_text: 'Touch', duration: '1 hour', concentration: true })
    expect(write({ castingTime: '10 minutes', save: 'Varies' })).toMatchObject({ casting_time: '10minutes', saving_throw_ability: 'Varies' })
    expect(write({ castingTime: '1 action or 8 hours' })).toMatchObject({ casting_time: '1 action or 8 hours' })
  })

  it('writes a Spell without an area with no shape or size (#488)', () => {
    const [record] = JSON.parse(open5e.exportFile([], [{ id: 'bolt', name: 'Spark Bolt', damageType: 'fire' }]).text).results
    expect(record).toMatchObject({ name: 'Spark Bolt', shape_type: null, shape_size: null, shape_size_unit: null, damage_types: ['fire'] })
  })
})

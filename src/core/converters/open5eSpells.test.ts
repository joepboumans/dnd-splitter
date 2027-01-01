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
  range: 150,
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

  it('skips a spell without an area, saying so', () => {
    expect(importOpen5eRecords([v2WallOfFire])).toEqual([{ index: 0, label: 'Wall of Fire', kind: 'spell', skipped: 'No area', notes: [] }])
  })

  it('gives a Line with no stated width 5 ft, and the damage type from the text when the list is empty', () => {
    expect(importOpen5eRecords([v2Line])[0]!.spell).toMatchObject({ shape: 'line', size: 30, width: 5, damageType: 'acid', source: 'Deep Magic for 5th Edition' })
  })

  it('reads v1 spells from the text, with their duration and concentration as written', () => {
    const [cone, bless] = importOpen5eRecords([v1ConeOfCold, v1Bless])
    expect(cone!.spell).toEqual({ name: 'Cone of Cold', shape: 'cone', size: 60, damageType: 'cold', duration: 'Instantaneous', text: v1ConeOfCold.desc, source: 'SRD 5.1' })
    expect(bless).toMatchObject({ label: 'Bless', kind: 'spell', skipped: 'No area' })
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
        higher_level: '',
        casting_time: '',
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
        higher_level: '',
        casting_time: '',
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

  it('writes a Spell without an area with no shape or size (#488)', () => {
    const [record] = JSON.parse(open5e.exportFile([], [{ id: 'bolt', name: 'Spark Bolt', damageType: 'fire' }]).text).results
    expect(record).toMatchObject({ name: 'Spark Bolt', shape_type: null, shape_size: null, shape_size_unit: null, damage_types: ['fire'] })
  })
})

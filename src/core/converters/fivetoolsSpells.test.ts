import { describe, expect, it } from 'vitest'
import { fivetools } from './fivetools'

/** 5etools spells, shaped like the ones in `data/spells/spells-xphb.json`. */
const fireball = {
  name: 'Fireball',
  source: 'XPHB',
  page: 274,
  level: 3,
  school: 'V',
  time: [{ number: 1, unit: 'action' }],
  range: { type: 'point', distance: { type: 'feet', amount: 150 } },
  components: { v: true, s: true, m: 'a ball of bat guano and sulfur' },
  duration: [{ type: 'instant' }],
  entries: [
    'A bright streak flashes from you to a point you choose within range and then blossoms with a low roar into a fiery explosion. Each creature in a 20-foot-radius {@variantrule Sphere [Area of Effect]|XPHB|Sphere} centered on that point makes a Dexterity saving throw, taking {@damage 8d6} Fire damage on a failed save or half as much damage on a successful one.',
  ],
  damageInflict: ['fire'],
  areaTags: ['S'],
}

const lightningBolt = {
  name: 'Lightning Bolt',
  source: 'XPHB',
  page: 293,
  level: 3,
  school: 'V',
  range: { type: 'line', distance: { type: 'feet', amount: 100 } },
  duration: [{ type: 'instant' }],
  entries: ['A stroke of lightning forming a 100-foot-long, 5-foot-wide Line blasts out from you in a direction you choose.'],
  damageInflict: ['lightning'],
  areaTags: ['L'],
}

const sleetLine = {
  name: 'Sleet Line',
  source: 'HB',
  range: { type: 'line', distance: { type: 'feet', amount: 60 } },
  duration: [{ type: 'timed', duration: { type: 'minute', amount: 1 }, concentration: true }],
  entries: ['Freezing sleet lashes out from you, dealing {@damage 2d8} cold damage.'],
  areaTags: ['L'],
}

const shield = {
  name: 'Shield',
  source: 'XPHB',
  page: 316,
  range: { type: 'point', distance: { type: 'self' } },
  duration: [{ type: 'timed', duration: { type: 'round', amount: 1 } }],
  entries: ['An imperceptible barrier of magical force protects you.'],
}

const spellsOf = (text: string) => {
  const imported = fivetools.importFile(text)
  if (!imported.ok) throw new Error(imported.error)
  return imported.entries
}

describe('5etools Spell import (#124)', () => {
  it('reads a "spell" list, taking the area from the text when the range is a point', () => {
    const [entry] = spellsOf(JSON.stringify({ spell: [fireball] }))

    expect(entry).toMatchObject({ index: 0, label: 'Fireball', kind: 'spell' })
    expect(entry!.spell).toEqual({
      name: 'Fireball',
      shape: 'sphere',
      size: 20,
      damageType: 'fire',
      duration: 'Instantaneous',
      text: fireball.entries[0]!.replace('{@variantrule Sphere [Area of Effect]|XPHB|Sphere}', 'Sphere').replace('{@damage 8d6}', '8d6'),
      source: 'XPHB · p. 274',
    })
  })

  it('takes a self-centred shape and size from the range, and a Line width from the text', () => {
    const [entry] = spellsOf(JSON.stringify({ spell: [lightningBolt] }))
    expect(entry!.spell).toMatchObject({ shape: 'line', size: 100, width: 5, damageType: 'lightning' })
  })

  it('gives a Line with no stated width 5 ft, and reads damage type and concentration from the text and duration', () => {
    const [entry] = spellsOf(JSON.stringify({ spell: [sleetLine] }))
    expect(entry!.spell).toMatchObject({ shape: 'line', size: 60, width: 5, damageType: 'cold', duration: 'Up to 1 minute', concentration: true })
  })

  it('skips a spell without an area, saying so', () => {
    const [entry] = spellsOf(JSON.stringify({ spell: [shield] }))
    expect(entry).toEqual({ index: 0, label: 'Shield', kind: 'spell', skipped: 'No area', notes: [] })
  })

  it('reads monsters and spells from one file, numbering the spells after the monsters', () => {
    const goblin = { name: 'Goblin', size: ['S'], ac: [15], hp: { average: 7, formula: '2d6' }, speed: { walk: 30 } }
    const entries = spellsOf(JSON.stringify({ monster: [goblin], spell: [shield, fireball] }))
    expect(entries.map((e) => [e.index, e.label, e.kind])).toEqual([
      [0, 'Goblin', 'statBlock'],
      [1, 'Shield', 'spell'],
      [2, 'Fireball', 'spell'],
    ])
  })

  it('reads cylinders, cubes and cones from the range or the text', () => {
    const entries = spellsOf(
      JSON.stringify({
        spell: [
          { name: 'Flame Strike', range: { type: 'point', distance: { type: 'feet', amount: 60 } }, entries: ['A 10-foot-radius, 40-foot-high {@variantrule Cylinder [Area of Effect]|XPHB|Cylinder} of fire.'], areaTags: ['Y'], duration: [{ type: 'instant' }] },
          { name: 'Thunderwave', range: { type: 'cube', distance: { type: 'feet', amount: 15 } }, entries: ['A wave of thunderous force.'], duration: [{ type: 'instant' }] },
          { name: 'Cone of Cold', range: { type: 'cone', distance: { type: 'feet', amount: 60 } }, entries: ['A blast of cold air.'], duration: [{ type: 'instant' }] },
        ],
      }),
    )
    expect(entries.map((e) => e.spell && [e.spell.shape, e.spell.size])).toEqual([
      ['cylinder', 10],
      ['cube', 15],
      ['cone', 60],
    ])
  })

  it('writes Spells into a "spell" list, keeping the area in areaTags, and a self-centred range or the area words first', () => {
    const exported = fivetools.exportFile(
      [],
      [
        { id: 'storm', name: 'Storm', shape: 'cylinder', size: 10, damageType: 'lightning', duration: 'Up to 1 minute', concentration: true, text: 'Crackles.\nLoudly.' },
        { id: 'bolt', name: 'Bolt', shape: 'line', size: 60, width: 10 },
      ],
    )

    const file = JSON.parse(exported.text)
    expect(file.monster).toEqual([])
    expect(file.spell).toEqual([
      {
        name: 'Storm',
        source: 'DnDSplitter',
        range: { type: 'special' },
        areaTags: ['Y'],
        damageInflict: ['lightning'],
        duration: [{ type: 'timed', duration: { type: 'minute', amount: 1 }, concentration: true }],
        entries: ['10-foot-radius cylinder', 'Crackles.', 'Loudly.'],
      },
      {
        name: 'Bolt',
        source: 'DnDSplitter',
        range: { type: 'line', distance: { type: 'feet', amount: 60 } },
        areaTags: ['L'],
        duration: [{ type: 'instant' }],
        entries: [],
      },
    ])
    expect(exported.notes).toEqual([{ label: 'Bolt', message: '5etools has no field for its 10 ft line width, and its text does not give it, so it comes back 5 ft wide' }])
  })

  it('writes a point-centred Spell such as Fireball with a special range and its area as the first entry, and reads it back the same', () => {
    const own = { id: 'fireball', name: 'Fireball', shape: 'sphere' as const, size: 20, damageType: 'fire' as const, duration: 'Instantaneous', text: 'A bright streak.' }
    const exported = JSON.parse(fivetools.exportFile([], [own]).text).spell[0]

    expect(exported.range).toEqual({ type: 'special' })
    expect(exported.areaTags).toEqual(['S'])
    expect(exported.entries).toEqual(['20-foot-radius sphere', 'A bright streak.'])

    const [entry] = spellsOf(JSON.stringify({ spell: [exported] }))
    expect(entry!.spell).toEqual({ name: 'Fireball', shape: 'sphere', size: 20, damageType: 'fire', duration: 'Instantaneous', text: 'A bright streak.' })
  })

  it('reads back exported cubes and cylinders as point-centred too', () => {
    const exported = fivetools.exportFile(
      [],
      [
        { id: 'mist', name: 'Mist', shape: 'cube', size: 20 },
        { id: 'pillar', name: 'Pillar', shape: 'cylinder', size: 10 },
      ],
    )
    const entries = spellsOf(exported.text)
    expect(entries.map((e) => [e.spell?.shape, e.spell?.size, e.spell?.text])).toEqual([
      ['cube', 20, undefined],
      ['cylinder', 10, undefined],
    ])
  })

  it('writes a Spell without an area with no area in its range, tags or entries (#488)', () => {
    const exported = JSON.parse(fivetools.exportFile([], [{ id: 'bolt', name: 'Spark Bolt', damageType: 'fire', text: 'A mote of fire.' }]).text).spell[0]
    expect(exported).toEqual({ name: 'Spark Bolt', source: 'DnDSplitter', range: { type: 'special' }, damageInflict: ['fire'], duration: [{ type: 'instant' }], entries: ['A mote of fire.'] })
  })

  it('still refuses a file with neither a monster nor a spell list', () => {
    expect(fivetools.importFile(JSON.stringify({ item: [] })).ok).toBe(false)
  })
})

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
  level: 1,
  time: [{ number: 1, unit: 'reaction', condition: 'which you take when you are hit by an attack' }],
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
      level: 3,
      castingTime: '1 action',
      range: '150 ft',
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

  it('reads a spell without an area, with its details (#488)', () => {
    const [entry] = spellsOf(JSON.stringify({ spell: [shield] }))
    expect(entry).toEqual({
      index: 0,
      label: 'Shield',
      kind: 'spell',
      notes: [],
      spell: { name: 'Shield', level: 1, castingTime: '1 reaction, which you take when you are hit by an attack', range: 'Self', duration: '1 round', text: shield.entries[0], source: 'XPHB · p. 316' },
    })
  })

  describe('reads the details in the words of the app (#488)', () => {
    const read = (fields: object) => spellsOf(JSON.stringify({ spell: [{ ...shield, ...fields }] }))[0]!.spell

    it.each([
      [[{ number: 1, unit: 'bonus' }], '1 bonus action'],
      [[{ number: 10, unit: 'minute' }], '10 minutes'],
      [[{ number: 1, unit: 'action' }, { number: 8, unit: 'hour' }], '1 action or 8 hours'],
      [[{ number: 1, unit: 'reaction', condition: 'when you see {@creature goblin|MM|a goblin}' }], '1 reaction, when you see a goblin'],
      [[{ number: 1, unit: 'special', condition: 'while you sleep' }], 'while you sleep'],
      [[{ unit: 'action' }], '1 action'],
      [[], undefined],
      ['soon', undefined],
      [[null, { number: 1 }], undefined],
    ])('the casting time %j', (time, words) => {
      expect(read({ time })?.castingTime).toBe(words)
    })

    it.each([
      [{ type: 'point', distance: { type: 'touch' } }, 'Touch'],
      [{ type: 'point', distance: { type: 'sight' } }, 'Sight'],
      [{ type: 'point', distance: { type: 'unlimited' } }, 'Unlimited'],
      [{ type: 'point', distance: { type: 'miles', amount: 1 } }, '1 mile'],
      [{ type: 'point', distance: { type: 'miles', amount: 500 } }, '500 miles'],
      [{ type: 'special' }, 'Special'],
      [{ type: 'cone', distance: { type: 'feet', amount: 15 } }, 'Self (15-ft cone)'],
      [{ type: 'radius', distance: { type: 'miles', amount: 5 } }, 'Self (5-mile radius)'],
      [{ type: 'emanation', distance: { type: 'feet', amount: 30 } }, 'Self (30-ft radius)'],
      [{ type: 'point', distance: {} }, undefined],
      [{ type: 'point' }, undefined],
      ['far', undefined],
    ])('the range %j', (range, words) => {
      expect(read({ range })?.range).toBe(words)
    })

    it('the abilities it is a save of, and no level it cannot have', () => {
      expect(read({ savingThrow: ['dexterity'] })?.save).toBe('Dex')
      expect(read({ savingThrow: ['strength', 'dexterity'] })?.save).toBe('Str/Dex')
      expect(read({ savingThrow: [] })?.save).toBeUndefined()
      expect(read({ level: 0 })?.level).toBe(0)
      expect(read({ level: 10 })?.level).toBeUndefined()
      expect(read({ level: 'third' })?.level).toBeUndefined()
    })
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

  it('writes Spells into a "spell" list, with the shape in areaTags and the area in words first when its range does not hold it', () => {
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
        range: { type: 'special' },
        areaTags: ['L'],
        duration: [{ type: 'instant' }],
        entries: ['60-foot line that is 10 feet wide'],
      },
    ])
    expect(exported.notes).toEqual([])
  })

  it('writes the details as 5etools has them (#488)', () => {
    const write = (fields: object) => {
      const { text, notes } = fivetools.exportFile([], [{ id: 'x', name: 'X', ...fields }])
      return { spell: JSON.parse(text).spell[0], notes }
    }
    expect(write({ level: 3, castingTime: '1 action', range: '150 ft', save: 'Dex', shape: 'sphere', size: 20, damageType: 'fire', duration: 'Instantaneous', text: 'Boom.' }).spell).toEqual({
      name: 'X',
      source: 'DnDSplitter',
      level: 3,
      time: [{ number: 1, unit: 'action' }],
      range: { type: 'point', distance: { type: 'feet', amount: 150 } },
      areaTags: ['S'],
      damageInflict: ['fire'],
      savingThrow: ['dexterity'],
      duration: [{ type: 'instant' }],
      entries: ['20-foot-radius sphere', 'Boom.'],
    })
    const details = (fields: object) => {
      const { time, range, duration } = write(fields).spell
      return { time, range, duration: duration[0] }
    }
    expect(details({ castingTime: '1 bonus action', range: 'Touch', duration: 'Up to 10 minutes', concentration: true })).toEqual({
      time: [{ number: 1, unit: 'bonus' }],
      range: { type: 'point', distance: { type: 'touch' } },
      duration: { type: 'timed', duration: { type: 'minute', amount: 10 }, concentration: true },
    })
    // In any words the DM typed, and a cone from the caster as 5etools writes one.
    expect(details({ castingTime: '1 rea, when you fall', range: 'S:15-ft cone', shape: 'cone', size: 15, duration: 'Conc, 1 h' })).toEqual({
      time: [{ number: 1, unit: 'reaction', condition: 'when you fall' }],
      range: { type: 'cone', distance: { type: 'feet', amount: 15 } },
      duration: { type: 'timed', duration: { type: 'hour', amount: 1 }, concentration: true },
    })
    expect(details({ castingTime: '1 action or 8 hours', range: '5,280 ft' })).toMatchObject({ time: [{ number: 1, unit: 'action' }, { number: 8, unit: 'hour' }], range: { type: 'point', distance: { type: 'feet', amount: 5280 } } })
    expect(details({ castingTime: 'while you sleep', range: 'As far as you see', duration: 'Until dawn' })).toEqual({
      time: [{ number: 1, unit: 'special', condition: 'while you sleep' }],
      range: { type: 'special', distance: { type: 'As far as you see' } },
      duration: { type: 'special', condition: 'Until dawn' },
    })
    expect(write({ save: 'Varies' })).toEqual({
      spell: { name: 'X', source: 'DnDSplitter', range: { type: 'special' }, duration: [{ type: 'instant' }], entries: [] },
      notes: [{ label: 'X', message: '5etools has no field for its save "Varies", which is left out' }],
    })
  })

  it('reads no range from a file an older version exported, which wrote none of them (#488)', () => {
    const old = { name: 'Mist', source: 'DnDSplitter', range: { type: 'special' }, areaTags: ['S'], duration: [{ type: 'instant' }], entries: ['20-foot-radius sphere', 'Hides.'] }
    expect(spellsOf(JSON.stringify({ spell: [old] }))[0]!.spell).toEqual({ name: 'Mist', shape: 'sphere', size: 20, duration: 'Instantaneous', text: 'Hides.' })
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

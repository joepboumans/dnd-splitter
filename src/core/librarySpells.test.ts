import { describe, expect, it } from 'vitest'
import { fivetools } from './converters/fivetools'
import { importOpen5eRecords } from './converters/open5e'
import { addSpell, changeSpells, deleteSpell, importSpells, parseLibrary, updateSpell, validateSpell } from './library'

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

  it('leaves its texture alone when the edit does not name one, as from an editor opened before the texture was chosen (#447)', () => {
    for (const texture of [{ builtIn: 'smoke' }, { image: 'marker-texture-1f-33', frames: 3, layout: 'row' }, { default: true }]) {
      const json = library({ spells: [{ ...mist, texture }] })
      expect(spellsOf(updateSpell(json, 'mist', { ...mist, size: 30 }))).toEqual([{ ...mist, size: 30, texture }])
      expect(spellsOf(updateSpell(json, 'mist', { ...mist, texture: { default: true } }))).toEqual([{ ...mist, texture: { default: true } }])
    }
    expect(spellsOf(updateSpell(library({ spells: [mist] }), 'mist', mist))).toEqual([mist])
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

describe("a Spell's source and concentration (#124)", () => {
  it('reads source and concentration, leaving both out when unset', () => {
    const parsed = parseLibrary(
      library({
        spells: [
          { id: 'fireball', name: 'Fireball', shape: 'sphere', size: 20, source: 'XPHB · p. 274' },
          { id: 'cloudkill', name: 'Cloudkill', shape: 'sphere', size: 20, duration: 'Up to 10 minutes', concentration: true },
          mist,
        ],
      }),
    )

    expect(parsed.ok && parsed.spells).toEqual([
      { id: 'fireball', name: 'Fireball', shape: 'sphere', size: 20, source: 'XPHB · p. 274' },
      { id: 'cloudkill', name: 'Cloudkill', shape: 'sphere', size: 20, duration: 'Up to 10 minutes', concentration: true },
      mist,
    ])
  })

  it('refuses a source that is not text or a concentration that is not true or false', () => {
    expect(validateSpell({ ...mist, source: 5 })).toMatch(/source/)
    expect(validateSpell({ ...mist, concentration: 'yes' })).toMatch(/concentration/)
  })

  it('lets two Library Spells share a name when their sources differ', () => {
    const json = library({ spells: [{ id: 'fireball', name: 'Fireball', shape: 'sphere', size: 20, source: 'PHB' }] })

    const result = addSpell(json, { name: 'Fireball', shape: 'sphere', size: 20, source: 'XPHB', concentration: false })

    expect(result.id).toBe('fireball-2')
    expect(spellsOf(result.json)[1]).toEqual({ id: 'fireball-2', name: 'Fireball', shape: 'sphere', size: 20, source: 'XPHB', concentration: false })
    expect(() => addSpell(json, { name: 'fireball', shape: 'cone', size: 5, source: 'PHB' })).toThrow(/Fireball/)
  })
})

describe('importing Spells under the same-name rule (#124)', () => {
  const xphbFireball = { name: 'Fireball', shape: 'sphere', size: 20, damageType: 'fire', duration: 'Instantaneous', text: 'A fiery explosion.', source: 'XPHB · p. 274' }

  it('adds a Spell with an id made from its name, keeping its source', () => {
    const flameOrb = { ...xphbFireball, name: 'Flame Orb' }
    const { json, outcomes } = importSpells(library({}), [flameOrb])
    expect(outcomes).toEqual([{ kind: 'added', id: 'flame-orb', name: 'Flame Orb' }])
    expect(spellsOf(json)).toEqual([{ id: 'flame-orb', ...flameOrb }])
  })

  it('skips a Spell identical, apart from id and source, to one in the Library or earlier in the import', () => {
    const json = library({ spells: [{ id: 'mine', ...xphbFireball, source: 'PHB' }] })

    const result = importSpells(json, [{ ...xphbFireball, name: 'FIREBALL ' }, mist, { ...mist, source: 'Homebrew' }])

    expect(result.outcomes).toEqual([
      { kind: 'already', id: 'mine' },
      { kind: 'added', id: 'mist', name: 'Mist' },
      { kind: 'already', id: 'mist' },
    ])
    expect(spellsOf(result.json).map((s) => s.id)).toEqual(['mine', 'mist'])
  })

  it('skips a Spell that places the same area as the built-in SRD 5.1 spell of its name, whatever its text', () => {
    const srd = { name: 'Fireball', shape: 'sphere', size: 20, damageType: 'fire', duration: 'Instantaneous', text: 'SRD text.', source: 'SRD 5.1' }
    const concentration = { name: 'Cloudkill', shape: 'sphere', size: 20, damageType: 'poison', duration: 'Up to 10 minutes', concentration: true }

    const { outcomes } = importSpells(library({}), [srd, concentration])

    expect(outcomes).toEqual([
      { kind: 'already', id: 'srd:fireball' },
      { kind: 'already', id: 'srd:cloudkill' },
    ])
  })

  it('skips an SRD spell whose duration is worded otherwise than the built-in table, ignoring case and a "Concentration, " lead', () => {
    const cloudkill = { name: 'Cloudkill', shape: 'sphere', size: 20, damageType: 'poison', concentration: true }

    const { outcomes } = importSpells(library({}), [
      { ...cloudkill, duration: 'Concentration, up to 10 minutes' },
      { ...cloudkill, duration: 'up to 10 Minutes' },
      { ...cloudkill, duration: '10 minutes' },
      { name: 'Fireball', shape: 'sphere', size: 20, damageType: 'fire', duration: 'instantaneous' },
    ])

    expect(outcomes.map((o) => o.kind === 'already' && o.id)).toEqual(['srd:cloudkill', 'srd:cloudkill', 'srd:cloudkill', 'srd:fireball'])
  })

  it('still adds an SRD-named spell whose duration differs in more than wording', () => {
    const { outcomes } = importSpells(library({}), [{ name: 'Cloudkill', shape: 'sphere', size: 20, damageType: 'poison', duration: '1 hour', concentration: true }])
    expect(outcomes[0]!.kind).toBe('added')
  })

  it('adds the SRD 5.1 Fireball and Moonbeam as 5etools and the Open5e v2 API give them, with their details and placed as the built-in ones (#488)', () => {
    // As in 5etools' data/spells/spells-phb.json (the SRD 5.1 spells are its PHB ones), trimmed.
    const fivetoolsFile = JSON.stringify({
      spell: [
        {
          name: 'Fireball',
          source: 'PHB',
          page: 241,
          srd: true,
          level: 3,
          school: 'V',
          time: [{ number: 1, unit: 'action' }],
          range: { type: 'point', distance: { type: 'feet', amount: 150 } },
          components: { v: true, s: true, m: 'a tiny ball of bat guano and sulfur' },
          duration: [{ type: 'instant' }],
          entries: [
            'A bright streak flashes from your pointing finger to a point you choose within range and then blossoms with a low roar into an explosion of flame. Each creature in a 20-foot-radius sphere centered on that point must make a Dexterity saving throw. A target takes {@damage 8d6} fire damage on a failed save, or half as much damage on a successful one.',
          ],
          entriesHigherLevel: [{ type: 'entries', name: 'At Higher Levels', entries: ['When you cast this spell using a spell slot of 4th level or higher, the damage increases by {@scaledamage 8d6|3-9|1d6} for each slot level above 3rd.'] }],
          damageInflict: ['fire'],
          savingThrow: ['dexterity'],
          areaTags: ['S'],
        },
        {
          name: 'Moonbeam',
          source: 'PHB',
          page: 261,
          srd: true,
          level: 2,
          school: 'V',
          time: [{ number: 1, unit: 'action' }],
          range: { type: 'point', distance: { type: 'feet', amount: 120 } },
          duration: [{ type: 'timed', duration: { type: 'minute', amount: 1 }, concentration: true }],
          entries: [
            'A silvery beam of pale light shines down in a 5-foot-radius, 40-foot-high cylinder centered on a point within range. When a creature enters the spell\'s area for the first time on a turn or starts its turn there, it is engulfed in ghostly flames that cause searing pain, and it must make a Constitution saving throw. It takes {@damage 2d10} radiant damage on a failed save, or half as much damage on a successful one.',
          ],
          damageInflict: ['radiant'],
          savingThrow: ['constitution'],
          areaTags: ['Y'],
        },
      ],
    })
    const imported = fivetools.importFile(fivetoolsFile)
    if (!imported.ok) throw new Error(imported.error)

    // As the Open5e v2 API's /v2/spells/?document__key=srd-2014 gives them, trimmed.
    const document = { name: 'System Reference Document 5.1', key: 'srd-2014', type: 'SOURCE', display_name: '5e 2014 Rules' }
    const open5e = importOpen5eRecords([
      {
        url: 'https://api.open5e.com/v2/spells/srd-2014_fireball/',
        key: 'srd-2014_fireball',
        name: 'Fireball',
        document,
        desc: 'A bright streak flashes from your pointing finger to a point you choose within range and then blossoms with a low roar into an explosion of flame. Each creature in a 20-foot-radius sphere centered on that point must make a Dexterity saving throw.',
        level: 3,
        school: { name: 'Evocation', key: 'evocation' },
        higher_level: 'When you cast this spell using a spell slot of 4th level or higher, the damage increases by 1d6 for each slot level above 3rd.',
        target_type: 'point',
        range_text: '150 feet',
        range: 150,
        ritual: false,
        casting_time: 'action',
        verbal: true,
        somatic: true,
        material: true,
        material_specified: 'A tiny ball of bat guano and sulfur.',
        duration: 'instantaneous',
        concentration: false,
        shape_type: 'sphere',
        shape_size: 20,
        shape_size_unit: 'feet',
        damage_roll: '8d6',
        damage_types: ['fire'],
      },
      {
        url: 'https://api.open5e.com/v2/spells/srd-2014_moonbeam/',
        key: 'srd-2014_moonbeam',
        name: 'Moonbeam',
        document,
        desc: 'A silvery beam of pale light shines down in a 5-foot-radius, 40-foot-high cylinder centered on a point within range.',
        level: 2,
        school: { name: 'Evocation', key: 'evocation' },
        target_type: 'point',
        range_text: '120 feet',
        range: 120,
        casting_time: 'action',
        duration: '1 minute',
        concentration: true,
        shape_type: 'cylinder',
        shape_size: 5,
        shape_size_unit: 'feet',
        damage_roll: '2d10',
        damage_types: ['radiant'],
      },
    ])

    const spells = [...imported.entries, ...open5e].map((e) => e.spell)
    const { json } = importSpells(library({}), spells)
    const fireball = { level: 3, castingTime: '1 action', range: '150 ft', shape: 'sphere', size: 20, damageType: 'fire', duration: 'Instantaneous' }
    const moonbeam = { level: 2, castingTime: '1 action', range: '120 ft', shape: 'cylinder', size: 5, damageType: 'radiant', duration: 'Up to 1 minute', concentration: true }
    expect(spellsOf(json)).toEqual([
      { ...fireball, id: 'fireball', name: 'Fireball', save: 'Dex', text: expect.any(String), source: 'PHB · p. 241' },
      { ...moonbeam, id: 'moonbeam', name: 'Moonbeam', save: 'Con', text: expect.any(String), source: 'PHB · p. 261' },
      { ...fireball, id: 'fireball-2', name: 'Fireball', text: expect.any(String), source: 'SRD 5.1' },
      { ...moonbeam, id: 'moonbeam-2', name: 'Moonbeam', text: expect.any(String), source: 'SRD 5.1' },
    ])
  })

  it('adds the same name with different data as its own entry, never replacing the one there', () => {
    const json = library({ spells: [{ id: 'fireball', ...xphbFireball }] })

    const result = importSpells(json, [
      { ...xphbFireball, size: 40, source: 'Homebrew' },
      { ...xphbFireball, shape: 'cube', source: undefined },
    ])

    expect(result.outcomes).toEqual([
      { kind: 'added', id: 'fireball-2', name: 'Fireball' },
      { kind: 'added', id: 'fireball-3', name: 'Fireball' },
    ])
    expect(spellsOf(result.json).map((s) => [s.size, s.shape, s.source])).toEqual([
      [20, 'sphere', 'XPHB · p. 274'],
      [40, 'sphere', 'Homebrew'],
      [20, 'cube', undefined],
    ])
  })

  it('counts a Line without a width as 5 ft wide, no duration as instantaneous and no concentration as false', () => {
    const json = library({ spells: [{ id: 'bolt', name: 'Bolt', shape: 'line', size: 60 }] })

    const { outcomes } = importSpells(json, [{ name: 'Bolt', shape: 'line', size: 60, width: 5, duration: 'Instantaneous', concentration: false }])

    expect(outcomes).toEqual([{ kind: 'already', id: 'bolt' }])
  })

  describe('with the details of a Spell (#488)', () => {
    const touch = { name: 'Guiding Touch', level: 1, castingTime: '1 action', range: 'Touch', save: 'Wis', duration: 'Up to 1 minute', concentration: true, text: 'It finds its way.' }
    const outcomeOf = (known: object, imported: object) => importSpells(library({ spells: [{ id: 'touch', ...known }] }), [imported]).outcomes[0]!.kind

    it('skips one without an area that is identical to the one there', () => {
      expect(outcomeOf(touch, touch)).toBe('already')
    })

    it('goes by what the details say, not by their wording', () => {
      expect(outcomeOf(touch, { ...touch, castingTime: '1 a', range: 'touch', save: 'Wisdom', duration: 'Conc, 1 min' })).toBe('already')
    })

    it.each([{ level: 2 }, { castingTime: '1 bonus action' }, { range: '30 ft' }, { save: 'Dex' }, { duration: 'Up to 1 hour' }, { concentration: false }])('adds one that differs in a detail as its own entry: %j', (detail) => {
      expect(outcomeOf(touch, { ...touch, ...detail })).toBe('added')
    })

    it.each(['level', 'castingTime', 'range', 'save', 'duration', 'text'])('has nothing to add when it lacks a detail the one there has: %s', (detail) => {
      expect(outcomeOf(touch, { ...touch, [detail]: undefined })).toBe('already')
    })

    it('tells a Spell with an area from one without', () => {
      expect(outcomeOf(touch, { ...touch, shape: 'sphere', size: 5 })).toBe('added')
      // A file that says nothing of the area the DM gave it has nothing to add.
      expect(outcomeOf({ ...touch, shape: 'sphere', size: 5, damageType: 'fire' }, touch)).toBe('already')
    })
  })

  describe('filling in the details of a Library Spell (#488)', () => {
    const details = { level: 3, castingTime: '1 action', range: '150 ft', save: 'Dex' }
    const burst = { name: 'Ember Burst', shape: 'sphere', size: 20, damageType: 'fire', duration: 'Instantaneous', text: 'Embers fly.', source: 'HB · p. 4' }
    const fill = (known: object[], imported: object) => {
      const { json, outcomes } = importSpells(library({ spells: known }), [imported])
      return { spells: spellsOf(json), outcome: outcomes[0]! }
    }

    it('fills in what the one of its name and source lacks, and keeps the rest of it as written', () => {
      const mine = { id: 'mine', ...burst, name: 'EMBER BURST', range: '60 ft', texture: { default: true }, homebrew: { by: 'me' } }
      expect(fill([mine], { ...burst, ...details, range: undefined })).toEqual({
        spells: [{ ...mine, level: 3, castingTime: '1 action', save: 'Dex' }],
        outcome: { kind: 'filledIn', id: 'mine', filled: ['level', 'castingTime', 'save'] },
      })
    })

    it('has nothing to add the second time, also within one import', () => {
      const { json, outcomes } = importSpells(library({ spells: [{ id: 'mine', ...burst }] }), [{ ...burst, ...details }, { ...burst, ...details }])
      expect(outcomes.map((o) => o.kind)).toEqual(['filledIn', 'already'])
      expect(spellsOf(json)).toEqual([{ id: 'mine', ...burst, ...details }])
    })

    it('fills in a text, a duration and a concentration too, but not that it is instantaneous, which a blank one means', () => {
      const { text: _text, duration: _duration, ...bare } = burst
      expect(fill([{ id: 'mine', ...bare }], { ...burst, duration: 'Up to 1 minute', concentration: true })).toEqual({
        spells: [{ id: 'mine', ...bare, duration: 'Up to 1 minute', concentration: true, text: 'Embers fly.' }],
        outcome: { kind: 'filledIn', id: 'mine', filled: ['duration', 'concentration', 'text'] },
      })
      expect(fill([{ id: 'mine', ...bare, text: 'Embers fly.' }], burst).outcome.kind).toBe('already')
    })

    it('adds one from another source, and one that says something else or has another text, as their own entries', () => {
      const mine = { id: 'mine', ...burst }
      for (const other of [{ source: 'XPHB' }, { duration: '1 hour' }, { damageType: 'cold' }, { size: 30 }, { text: 'Embers rain.' }])
        expect(fill([mine], { ...burst, ...details, ...other })).toEqual({ spells: [mine, { id: 'ember-burst', ...burst, ...details, ...other }], outcome: { kind: 'added', id: 'ember-burst', name: 'Ember Burst' } })
    })

    it('fills in the first that says the same when the file names no source, as a 5etools export does not', () => {
      const [other, mine] = [{ id: 'other', ...burst, size: 30, source: 'PHB' }, { id: 'mine', ...burst }]
      const { source: _source, ...nameless } = burst
      expect(fill([other, mine], { ...nameless, ...details })).toEqual({ spells: [other, { ...mine, ...details }], outcome: { kind: 'filledIn', id: 'mine', filled: ['level', 'castingTime', 'range', 'save'] } })
    })
  })

  describe('a Spell named like a built-in one (#488)', () => {
    const darkness = { name: 'Darkness', shape: 'sphere', size: 15, duration: 'Up to 10 minutes', concentration: true, text: 'Magical darkness spreads.', source: 'SRD 5.1' }
    const details = { level: 2, castingTime: '1 action', range: '60 ft' }
    const one = (imported: object) => {
      const { json, outcomes } = importSpells(library({}), [imported])
      return { spells: spellsOf(json), outcome: outcomes[0]!.kind }
    }

    it('is skipped while it brings no more than its text, and added with its details, looking as the built-in one does', () => {
      expect(one(darkness)).toEqual({ spells: [], outcome: 'already' })
      expect(one({ ...darkness, ...details })).toEqual({ spells: [{ id: 'darkness', ...darkness, ...details, texture: { builtIn: 'darkness' } }], outcome: 'added' })
    })

    it('has the built-in one’s area, damage type and duration where the file says none, so it can still be placed', () => {
      expect(one({ name: 'Fireball', ...details })).toEqual({
        spells: [{ id: 'fireball', name: 'Fireball', shape: 'sphere', size: 20, damageType: 'fire', duration: 'Instantaneous', ...details }],
        outcome: 'added',
      })
    })

    it('has that area also when it says something else, but then not the look', () => {
      expect(one({ name: 'Darkness', ...details, duration: '1 hour' })).toEqual({ spells: [{ id: 'darkness', name: 'Darkness', shape: 'sphere', size: 15, ...details, duration: '1 hour' }], outcome: 'added' })
      expect(one({ ...darkness, ...details, size: 30 })).toEqual({ spells: [{ id: 'darkness', ...darkness, ...details, size: 30 }], outcome: 'added' })
    })

    it('goes into the DM’s own of that name first', () => {
      const mine = { id: 'mine', ...darkness, size: 30 }
      const { json, outcomes } = importSpells(library({ spells: [mine] }), [{ ...darkness, ...details, size: 30 }])
      expect(outcomes.map((o) => o.kind)).toEqual(['filledIn'])
      expect(spellsOf(json)).toEqual([{ ...mine, ...details }])
    })
  })

  it('rejects an invalid Spell with the loading message', () => {
    expect(importSpells(library({}), [{ name: 'Bad', shape: 'blob', size: 5 }]).outcomes).toEqual([{ kind: 'rejected', message: expect.stringMatching(/shape/) }])
  })
})

describe("a Spell's details and an area it may not have (#488)", () => {
  const guidance = { id: 'guidance', name: 'Guidance', level: 0, castingTime: '1 action', range: 'Touch', duration: 'Up to 1 minute', concentration: true }
  const darts = { id: 'darts', name: 'Ember Darts', shape: 'cone', size: 15, damageType: 'fire', level: 1, castingTime: '1 bonus action', range: 'Self', save: 'Dex' }

  it('reads level, casting time, range and save, with or without an area', () => {
    const parsed = parseLibrary(library({ spells: [guidance, darts, mist] }))
    expect(parsed.ok && parsed.spells).toEqual([guidance, darts, mist])
    expect(parsed.ok && parsed.spellErrors).toEqual([])
  })

  it('keeps a damage type without an area', () => {
    const bolt = { id: 'bolt', name: 'Spark Bolt', damageType: 'fire' }
    expect(validateSpell(bolt)).toEqual(bolt)
  })

  it('takes an area whole or not at all', () => {
    expect(validateSpell({ ...guidance, shape: 'cone' })).toMatch(/"size"/)
    expect(validateSpell({ ...guidance, size: 15 })).toMatch(/"shape"/)
    expect(validateSpell({ ...guidance, width: 5 })).toMatch(/"shape"/)
  })

  it('still checks the damage type and duration of one without an area', () => {
    expect(validateSpell({ ...guidance, damageType: 'cheese' })).toMatch(/"damageType"/)
    expect(validateSpell({ ...guidance, duration: 10 })).toMatch(/"duration"/)
  })

  it.each([
    ['level', -1],
    ['level', 10],
    ['level', 1.5],
    ['level', '3'],
    ['castingTime', 1],
    ['range', 60],
    ['save', true],
  ])('refuses a %s of %j, naming the field', (field, value) => {
    expect(validateSpell({ ...guidance, [field]: value })).toMatch(new RegExp(`"${field}"`))
  })

  describe('with a field of that name from before the app knew it, by hand', () => {
    const old = { id: 'darts', name: 'Ember Darts', shape: 'cone', size: 15, level: '3rd', castingTime: 1, range: 60, save: true, page: 12 }
    const usable = { id: 'darts', name: 'Ember Darts', shape: 'cone', size: 15 }

    it('keeps the Spell, as app 1.5.0 did, without what it can\u2019t use', () => {
      const parsed = parseLibrary(library({ spells: [old, { ...guidance, level: 12 }] }))
      const { level: _level, ...rest } = guidance
      expect(parsed).toMatchObject({ ok: true, spells: [usable, rest], spellErrors: [] })
    })

    it('leaves the field in the file, whatever is done with the Spell, until something says that detail', () => {
      const json = library({ spells: [old] })
      const inFile = (after: string) => JSON.parse(after).spells[0]
      const { id: _id, ...fields } = usable
      expect(inFile(updateSpell(json, 'darts', { ...fields, size: 30 }))).toEqual({ ...old, size: 30 })
      expect(inFile(updateSpell(json, 'darts', { ...fields, level: 3, range: 'Self' }))).toEqual({ ...old, level: 3, range: 'Self' })
      expect(inFile(addSpell(json, { name: 'Other', shape: 'cone', size: 5 }).json)).toEqual(old)

      const told = { ...fields, range: '60 ft', text: 'Embers fly.' }
      const imported = importSpells(json, [told])
      expect(imported.outcomes).toEqual([{ kind: 'filledIn', id: 'darts', filled: ['range', 'text'] }])
      expect(inFile(imported.json)).toEqual({ ...old, range: '60 ft', text: 'Embers fly.' })
      for (const kind of ['fillIn', 'replace'] as const) expect(inFile(changeSpells(json, [{ kind, id: 'darts', told: { name: 'Ember Darts', range: '60 ft', text: 'Embers fly.' } }]).json)).toEqual({ ...old, range: '60 ft', text: 'Embers fly.' })
    })

    it('brings it in from a file without them too', () => {
      const { json, outcomes } = importSpells(library({}), [old])
      expect(outcomes).toMatchObject([{ kind: 'added', id: 'ember-darts' }])
      expect(spellsOf(json)).toEqual([{ ...usable, id: 'ember-darts', page: 12 }])
    })
  })

  it('reads a blank casting time, range or save as none', () => {
    expect(validateSpell({ ...mist, castingTime: '', range: '  ', save: '' })).toEqual(mist)
  })

  it('adds, changes and deletes one without an area, and an edit that leaves a detail or the area out removes it', () => {
    const { id: _id, ...fields } = guidance
    const added = addSpell(library({ spells: [darts] }), fields)
    expect(spellsOf(added.json)).toEqual([darts, { ...fields, id: 'guidance' }])

    const edited = updateSpell(added.json, 'darts', { name: 'Ember Darts', damageType: 'fire', castingTime: '1 action' })
    expect(spellsOf(edited)[0]).toEqual({ id: 'darts', name: 'Ember Darts', damageType: 'fire', castingTime: '1 action' })
    expect(spellsOf(deleteSpell(edited, 'guidance')).map((s) => s.id)).toEqual(['darts'])
  })
})

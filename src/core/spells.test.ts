import { describe, expect, it } from 'vitest'
import { areaEffectOfSpell, areaEffectsOf, hasArea, placeableSpells, spellCatalogue } from './areaEffects'
import type { Spell } from './library'
import { activeSpellFilterCount, filterSpells, NO_SPELL_FILTERS, searchSpells, spellFilterOptions, spellKey, spellTitle, type SpellFilters } from './spells'

const names = (spells: { name: string }[]) => spells.map((s) => s.name)

describe('searchSpells', () => {
  const catalogue = spellCatalogue()

  it('finds a spell by its shape and damage type: "fire cone" finds Burning Hands', () => {
    expect(names(searchSpells(catalogue, 'fire cone'))).toContain('Burning Hands')
    expect(names(searchSpells(catalogue, 'fire cone'))).not.toContain('Fireball')
  })

  it('puts the spell whose name starts with the query first', () => {
    expect(names(searchSpells(catalogue, 'fireb'))[0]).toBe('Fireball')
    expect(names(searchSpells(catalogue, 'FIREBALL'))[0]).toBe('Fireball')
  })

  it('matches a name fuzzily, by its letters in order', () => {
    expect(names(searchSpells(catalogue, 'dlydblst'))).toEqual(['Delayed Blast Fireball'])
  })

  it('finds nothing for a query that matches nothing', () => {
    expect(searchSpells(catalogue, 'zzzq')).toEqual([])
  })

  it('lists every spell for an empty query, the recent ones first, most recent first', () => {
    const result = names(searchSpells(catalogue, '  ', ['Shatter', 'fireball', 'No Such Spell']))
    expect(result.slice(0, 2)).toEqual(['Shatter', 'Fireball'])
    expect(result.length).toBe(catalogue.length)
  })
})

const byName = (name: string, spells = spellCatalogue()) => spells.find((s) => s.name === name)

describe('spellCatalogue', () => {
  it('holds the SRD 5.1 area spells, by name', () => {
    const fireball = byName('Fireball')
    expect(fireball).toMatchObject({ name: 'Fireball', shape: 'sphere', size: 20, damageType: 'fire', kind: 'srd' })
    const names = spellCatalogue().map((s) => s.name)
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)))
  })

  it('adds Library Spells, and one with an SRD name replaces the SRD one', () => {
    const library: Spell[] = [
      { id: 'acid-wave', name: 'Acid Wave', shape: 'line', size: 60, width: 10, damageType: 'acid' },
      { id: 'my-fireball', name: 'fireball', shape: 'sphere', size: 30, damageType: 'fire', text: 'House rule.' },
    ]

    const catalogue = spellCatalogue(library)

    expect(byName('Acid Wave', catalogue)).toMatchObject({ kind: 'library', size: 60 })
    expect(catalogue.filter((s) => s.name.toLowerCase() === 'fireball')).toEqual([{ ...library[1], kind: 'library' }])
    expect(catalogue.length).toBe(spellCatalogue().length + 1)
  })
})

describe('the Spells filters (ADR-0031)', () => {
  const spells = spellCatalogue([{ id: 'acid-wave', name: 'Acid Wave', shape: 'line', size: 60, damageType: 'acid', source: 'HB · page 3', concentration: true }])
  const shown = (filters: Partial<SpellFilters>) => names(filterSpells(spells, { ...NO_SPELL_FILTERS, ...filters }))

  it('marks a built-in Spell as from SRD 5.1, built in', () => {
    expect(byName('Burning Hands', spells)?.source).toBe('SRD 5.1 (built-in)')
  })

  it('shows every Spell while no filter is on', () => {
    expect(filterSpells(spells, NO_SPELL_FILTERS)).toEqual(spells)
    expect(activeSpellFilterCount(NO_SPELL_FILTERS)).toBe(0)
  })

  it('keeps a Spell matching any pick of one filter, and only those matching every filter that is on', () => {
    expect(shown({ shapes: ['cone'], damageTypes: ['fire'] })).toEqual(['Burning Hands'])
    expect(shown({ shapes: ['line'], damageTypes: ['acid', 'lightning'] })).toEqual(['Acid Wave', 'Lightning Bolt'])
    expect(shown({ sources: ['HB'] })).toEqual(['Acid Wave'])
    expect(shown({ sources: ['HB'], concentration: [false] })).toEqual([])
    expect(shown({ shapes: ['line'], damageTypes: ['acid', 'fire'], concentration: [true] })).toEqual(['Acid Wave', 'Wall of Fire'])
    expect(activeSpellFilterCount({ ...NO_SPELL_FILTERS, shapes: ['line'], concentration: [true] })).toBe(2)
  })

  it('offers each Source group and damage type in the list, with how many Spells have it', () => {
    const options = spellFilterOptions(spells)
    expect(options.sources).toEqual([
      { value: 'SRD 5.1 (built-in)', count: spells.length - 1 },
      { value: 'HB', count: 1 },
    ])
    expect(options.damageTypes.find((o) => o.value === 'acid')).toEqual({ value: 'acid', count: 1 })
    expect(options.shapes.map((o) => o.value)).toEqual(['cone', 'cube', 'cylinder', 'line', 'sphere'])
  })
})

describe('areaEffectOfSpell', () => {
  it('is the area the Spell places: its shape, size, colour and duration', () => {
    expect(areaEffectOfSpell({ id: 'w', name: 'Wall', shape: 'line', size: 60, damageType: 'acid', duration: 'Up to 1 minute' })).toEqual({
      label: 'Wall',
      kind: 'line',
      sizeFt: 60,
      widthFt: 5,
      colour: '#a3c814',
      damageType: 'acid',
      spellId: 'w',
      durationRounds: 10,
    })
    expect(areaEffectOfSpell({ id: 'c', name: 'Column', shape: 'cylinder', size: 10 })).toMatchObject({ kind: 'sphere', durationRounds: null })
  })
})

describe('areaEffectsOf a Spellcasting feature', () => {
  const spellcasting = { name: 'Spellcasting', text: '3rd level (2 slots): acid wave, fireball' }

  it('finds SRD spells only, without Library Spells', () => {
    expect(areaEffectsOf(spellcasting).map((e) => [e.label, e.sizeFt])).toEqual([['Fireball', 20]])
  })

  it('also finds Library Spells, which replace SRD spells of the same name', () => {
    const library: Spell[] = [
      { id: 'acid-wave', name: 'Acid Wave', shape: 'line', size: 60, damageType: 'acid' },
      { id: 'fb', name: 'Fireball', shape: 'sphere', size: 30, damageType: 'fire' },
    ]
    expect(areaEffectsOf(spellcasting, library).map((e) => [e.label, e.sizeFt])).toEqual([
      ['Acid Wave', 60],
      ['Fireball', 30],
    ])
  })
})

describe('spellKey', () => {
  it('makes names that differ only in case or surrounding spaces the same Spell', () => {
    expect(spellKey('  Fireball ')).toBe(spellKey('fireball'))
    expect(spellKey('Fireball')).not.toBe(spellKey('Fire Ball'))
  })
})

describe('Spells that share a name (#124)', () => {
  const library: Spell[] = [
    { id: 'fireball', name: 'Fireball', shape: 'sphere', size: 20, damageType: 'fire', source: 'XPHB · p. 274' },
    { id: 'fireball-2', name: 'Fireball', shape: 'sphere', size: 40, damageType: 'fire', source: 'SRD 5.2 · CC-BY-4.0, via Open5e' },
    { id: 'fireball-3', name: 'fireball', shape: 'sphere', size: 30, damageType: 'fire' },
    { id: 'acid-wave', name: 'Acid Wave', shape: 'line', size: 60, source: 'Homebrew' },
  ]
  const catalogue = spellCatalogue(library)

  it('lists each, showing the source after the name, and the name alone for one without a source or without a clash', () => {
    const fireballs = searchSpells(catalogue, 'fireball').filter((s) => spellKey(s.name) === 'fireball')
    expect(fireballs.map((s) => spellTitle(s, catalogue))).toEqual(expect.arrayContaining(['Fireball · XPHB', 'Fireball · SRD 5.2', 'fireball']))
    expect(fireballs).toHaveLength(3)
    expect(spellTitle(byName('Acid Wave', catalogue)!, catalogue)).toBe('Acid Wave')
  })

  it('matches the source in the fuzzy search', () => {
    expect(searchSpells(catalogue, 'fireball xphb').map((s) => s.id)).toEqual(['fireball'])
    expect(searchSpells(catalogue, 'homebrew').map((s) => s.id)).toEqual(['acid-wave'])
  })
})

describe('Spells without an area (#488)', () => {
  const guidance: Spell = { id: 'guidance', name: 'Guidance', level: 0, castingTime: '1 action', range: 'Touch' }
  const coneOfSparks: Spell = { id: 'sparks', name: 'Cone of Sparks', shape: 'cone', size: 15, damageType: 'lightning' }
  const spells = [coneOfSparks, guidance]

  it('are in the catalogue and the Spell search beside the others', () => {
    const catalogue = spellCatalogue(spells)
    expect(byName('Guidance', catalogue)).toEqual({ ...guidance, kind: 'library' })
    expect(names(searchSpells(catalogue, 'guid'))[0]).toBe('Guidance')
  })

  it('are not among the shapes to filter by, and no picked shape shows them', () => {
    expect(spellFilterOptions(spells).shapes).toEqual([{ value: 'cone', count: 1 }])
    expect(names(filterSpells(spells, { ...NO_SPELL_FILTERS, shapes: ['cone'] }))).toEqual(['Cone of Sparks'])
    expect(names(filterSpells(spells, NO_SPELL_FILTERS))).toEqual(['Cone of Sparks', 'Guidance'])
  })

  it('come after as good a match with an area, so that Enter still places; the one whose whole name is typed stays first', () => {
    const fire: Spell[] = [
      { id: 'dart', name: 'Fire Dart' },
      { id: 'ring', name: 'Fire Ring', shape: 'sphere', size: 10 },
      { id: 'bonfire', name: 'Bonfire', shape: 'cube', size: 5 },
    ]
    expect(names(searchSpells(fire, 'fire'))).toEqual(['Fire Ring', 'Fire Dart', 'Bonfire'])
    const ward: Spell[] = [{ id: 'storm', name: 'Ward Storm', shape: 'sphere', size: 10 }, { id: 'ward', name: 'Ward' }]
    expect(names(searchSpells(ward, 'WARD'))).toEqual(['Ward', 'Ward Storm'])
    expect(names(searchSpells(ward, 'war'))).toEqual(['Ward Storm', 'Ward'])
  })

  it('stand among the others by name without a search, after the Recent Spells; of two with one name the one with an area is first', () => {
    const zap: Spell[] = [{ id: 'zap-2', name: 'Zap', source: 'XPHB' }, { id: 'zap', name: 'Zap', source: 'PHB', shape: 'line', size: 30 }, guidance, coneOfSparks]
    expect(searchSpells(zap, '').map((s) => s.id)).toEqual(['sparks', 'guidance', 'zap', 'zap-2'])
    expect(searchSpells(zap, '', ['Zap']).map((s) => s.id)).toEqual(['zap', 'zap-2', 'sparks', 'guidance'])
    expect(searchSpells(zap, 'zap').map((s) => s.id)).toEqual(['zap', 'zap-2'])
  })

  it('can be left out, or shown alone, by a filter of their own, beside the one by level', () => {
    const shown = (filters: Partial<SpellFilters>) => names(filterSpells(spells, { ...NO_SPELL_FILTERS, ...filters }))
    expect(shown({ areas: [true] })).toEqual(['Cone of Sparks'])
    expect(shown({ areas: [false] })).toEqual(['Guidance'])
    expect(shown({ areas: [true, false] })).toEqual(['Cone of Sparks', 'Guidance'])
    expect(shown({ levels: [0, 3] })).toEqual(['Guidance'])
    expect(shown({ levels: [null] })).toEqual(['Cone of Sparks'])
    expect(shown({ areas: [true], levels: [0] })).toEqual([])
    expect(activeSpellFilterCount({ ...NO_SPELL_FILTERS, areas: [true], levels: [0, 1] })).toBe(2)
  })

  it('are counted in what those two filters offer: those with an area first, and the levels up from a cantrip, unknown last', () => {
    const more: Spell[] = [{ id: 'a', name: 'A', level: 3 }, { id: 'b', name: 'B', level: 1 }, { id: 'c', name: 'C', level: 3 }]
    expect(spellFilterOptions([guidance, coneOfSparks, ...more]).areas).toEqual([{ value: true, count: 1 }, { value: false, count: 4 }])
    expect(spellFilterOptions([coneOfSparks, ...more, guidance]).levels).toEqual([{ value: 0, count: 1 }, { value: 1, count: 1 }, { value: 3, count: 2 }, { value: null, count: 1 }])
    // Only what is there: the built-in ones all have an area and no level.
    expect(spellFilterOptions(spellCatalogue())).toMatchObject({ areas: [{ value: true }], levels: [{ value: null }] })
  })

  describe('in a Stat Block’s Spellcasting', () => {
    const placed = (text: string, library: Spell[]) => areaEffectsOf({ name: 'Spellcasting', text }, library).map((e) => [e.label, e.sizeFt])

    it('give nothing to place', () => {
      expect(placed('guidance, cone of sparks', spells)).toEqual([['Cone of Sparks', 15]])
    })

    it('hide a built-in one of their name, as any Library Spell does', () => {
      expect(placed('fireball', [{ id: 'mine', name: 'Fireball' }])).toEqual([])
    })

    it('are not taken for a Spell whose name is part of theirs', () => {
      expect(placed('greater fireball', [{ id: 'greater', name: 'Greater Fireball' }])).toEqual([])
    })

    it('leave the place to another of their name that has an area', () => {
      const noArea: Spell = { id: 'old', name: 'Fireball', source: 'PHB' }
      const withArea: Spell = { id: 'new', name: 'Fireball', source: 'XPHB', shape: 'sphere', size: 25 }
      expect(placed('fireball', [noArea, withArea])).toEqual([['Fireball', 25]])
    })
  })

  it('can’t be placed, by type', () => {
    // @ts-expect-error -- a Spell may have no area; `hasArea` tells
    const place = (spell: Spell) => areaEffectOfSpell(spell)
    const placeIfIt = (spell: Spell) => (hasArea(spell) ? areaEffectOfSpell(spell) : null)
    expect(place(coneOfSparks)).toEqual(placeIfIt(coneOfSparks))
    expect(placeIfIt(guidance)).toBeNull()
  })

  it('are left out of the Spells to place', () => {
    const placeable = placeableSpells(spells)
    expect(names(placeable)).toContain('Cone of Sparks')
    expect(names(placeable)).toContain('Fireball')
    expect(names(placeable)).not.toContain('Guidance')
  })
})

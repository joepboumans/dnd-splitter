import { describe, expect, it } from 'vitest'
import type { CharacterSheetData, KnownSheetSpell, SheetAction, SheetLimitedFeature } from './characterSheet'
import { chargesLine, combatOptions as withLibrary, featureCharges, takesLong } from './combatOptions'
import type { Spell } from './library'
import type { SheetTracking } from './sheetTracking'
import type { SpellDetail } from './spellWording'

/** With a Library without Spells of its own, unless a test gives some. */
const combatOptions = (sheet: { data: CharacterSheetData }, tracking?: SheetTracking, librarySpells: Spell[] = []) => withLibrary(sheet, librarySpells, tracking)

/** An invented PC's sheet with nothing on it but what a test gives. */
const sheet = (data: Partial<CharacterSheetData> = {}): { data: CharacterSheetData } => ({
  data: {
    header: { name: null, classAndLevels: null, level: null, race: null, ac: null, hpMax: null, speed: null, initiative: null, proficiencyBonus: null, passivePerception: null },
    abilities: [],
    skills: [],
    attacks: [],
    classFeatures: null,
    feats: [],
    limitedFeatures: [],
    actionLines: { actions: [], bonusActions: [], reactions: [] },
    spells: { slots: [], known: [], canPrepare: [] },
    ...data,
  },
})
const line = (text: string, ...sources: string[]): SheetAction => ({ text, sources })
const feature = (name: string, ...sources: string[]): SheetLimitedFeature => ({ name, uses: '2', recovery: 'short rest', sources })
/** A 1st level spell the PC knows that takes an action, unless `changes` say otherwise. */
const spell = (name: string, changes: Partial<KnownSheetSpell> = {}): KnownSheetSpell => ({
  name, level: 1, group: 'known', key: name.toLowerCase(), time: '1 a', range: '60 ft', save: null, duration: 'Instantaneous', description: null, ...changes,
})
const mace = { name: 'Mace', toHit: '+5', damage: '1d6+2', damageType: 'Bludgeoning', range: 'Melee', description: 'Heavy' }

/** Each part's rows with the names of the limited-use features on them. */
const parts = (data: Partial<CharacterSheetData>) =>
  combatOptions(sheet(data))?.parts.map((part) => [part.title, part.rows.map((row) => [row.name, ...row.charges.map((c) => c.feature)])])

describe('the parts of the Combat options', () => {
  it('are Actions with the attacks first, Bonus actions, Reactions and Other features, in the sheet’s order', () => {
    const data = {
      attacks: [mace],
      actionLines: { actions: [line('Dodge'), line('Aid')], bonusActions: [line('Dash')], reactions: [line('Parry')] },
      limitedFeatures: [feature('Action Surge')],
    }
    expect(parts(data)).toEqual([
      ['Actions', [['Mace'], ['Dodge'], ['Aid']]],
      ['Bonus actions', [['Dash']]],
      ['Reactions', [['Parry']]],
      ['Other features', [['Action Surge', 'Action Surge']]],
    ])
  })

  it('leave out an empty part', () => {
    expect(parts({ actionLines: { actions: [], bonusActions: [], reactions: [line('Parry')] } })).toEqual([['Reactions', [['Parry']]]])
  })

  it('come with the spell slots', () => {
    expect(combatOptions(sheet({ spells: { slots: [{ level: 1, total: 4 }], known: [], canPrepare: [] } }))).toEqual({ slots: [{ level: 1, total: 4, count: { spent: 0, max: 4 } }], parts: [], needsReimport: false, untimedSpells: 0 })
  })

  it('are nothing at all when the sheet has none', () => {
    expect(combatOptions(sheet())).toBeNull()
  })

  it('say when the sheet was imported before its action lines were read, and hold what it has', () => {
    expect(combatOptions(sheet({ actionLines: null }))).toEqual({ slots: [], parts: [], needsReimport: true, untimedSpells: 0 })
    expect(parts({ actionLines: null, attacks: [mace], limitedFeatures: [feature('Rage')] })).toEqual([['Actions', [['Mace']]], ['Other features', [['Rage', 'Rage']]]])
  })
})

describe('an attack among the Combat options', () => {
  const detail = (changes: Partial<typeof mace> | Record<string, null>) => combatOptions(sheet({ attacks: [{ ...mace, ...changes }] }))!.parts[0].rows[0].detail

  it('is one line with to hit, damage and range', () => {
    expect(detail({})).toBe('+5 to hit · 1d6+2 Bludgeoning · Melee')
    expect(detail({ toHit: 'DC 13' })).toBe('DC 13 · 1d6+2 Bludgeoning · Melee')
  })

  it('leaves out what the sheet leaves blank', () => {
    expect(detail({ toHit: null, damageType: null })).toBe('1d6+2 · Melee')
    expect(detail({ toHit: null, damage: null, damageType: null, range: null })).toBeNull()
  })
})

describe('where a limited-use feature goes', () => {
  const none = { actions: [], bonusActions: [], reactions: [] }

  it('with the action of its name, whatever the case', () => {
    expect(parts({ actionLines: { ...none, bonusActions: [line('Rage')] }, limitedFeatures: [feature('rage')] })).toEqual([['Bonus actions', [['Rage', 'rage']]]])
  })

  it.each([
    ['Second Wind (1d10+2)', 'Second Wind'],
    ['Second Wind', 'Second Wind (1d10+2)'],
    ['Second Wind (1d10+2) (bonus)', 'Second Wind [1d10 (max 12)]'],
    ['Second Wind (1d10 (max 12))', 'Second Wind'],
  ])('compares names without brackets at the end: %s and %s', (action, name) => {
    expect(parts({ actionLines: { ...none, bonusActions: [line(action)] }, limitedFeatures: [feature(name)] })).toEqual([['Bonus actions', [[action, name]]]])
  })

  it('does not drop brackets in the middle of a name', () => {
    expect(parts({ actionLines: { ...none, actions: [line('Form (Bear) of Dread')] }, limitedFeatures: [feature('Form')] })!.map(([title]) => title)).toEqual(['Actions', 'Other features'])
  })

  it('with every action of its name or named "<feature>: …", also of another kind', () => {
    const actions = { actions: [line('Channel Divinity: Turn Undead'), line('Channel Divinity: Radiance (60 ft)')], bonusActions: [line('Channel Divinity')], reactions: [line('Channel Divinities')] }
    expect(parts({ actionLines: actions, limitedFeatures: [feature('Channel Divinity (x2)')] })).toEqual([
      ['Actions', [['Channel Divinity: Turn Undead', 'Channel Divinity (x2)'], ['Channel Divinity: Radiance (60 ft)', 'Channel Divinity (x2)']]],
      ['Bonus actions', [['Channel Divinity', 'Channel Divinity (x2)']]],
      ['Reactions', [['Channel Divinities']]],
    ])
  })

  it('shows the same Charges with each of its actions', () => {
    const [first, second] = combatOptions(sheet({ actionLines: { ...none, actions: [line('Rally: Aid'), line('Rally: Charge')] }, limitedFeatures: [feature('Rally')] }))!.parts[0].rows
    expect(first.charges).toEqual([{ feature: 'Rally', sameName: true, count: { spent: 0, max: 2 }, max: '2', recovery: 'short rest' }])
    expect(second.charges).toEqual(first.charges)
  })

  it('else with the action of the same source, which has another name', () => {
    const data = { actionLines: { ...none, bonusActions: [line('Font of Magic', 'Boots', 'Sorcerer: Font of Magic')] }, limitedFeatures: [feature('Sorcery Points', 'Sorcerer: Font of Magic')] }
    expect(combatOptions(sheet(data))!.parts).toEqual([
      { title: 'Bonus actions', rows: [{ name: 'Font of Magic', detail: null, charges: [{ feature: 'Sorcery Points', sameName: false, count: { spent: 0, max: 2 }, max: '2', recovery: 'short rest' }] }], spells: [] },
    ])
  })

  it('by name rather than by source when both match', () => {
    const actions = { ...none, actions: [line('Bless', 'Cleric: Gift'), line('Smite', 'Paladin: Smite')] }
    expect(parts({ actionLines: actions, limitedFeatures: [feature('Smite', 'Cleric: Gift')] })).toEqual([['Actions', [['Bless'], ['Smite', 'Smite']]]])
  })

  it('under Other features when nothing matches, two without a source included', () => {
    expect(parts({ actionLines: { ...none, actions: [line('Dodge')] }, limitedFeatures: [feature('Action Surge')] })).toEqual([['Actions', [['Dodge']]], ['Other features', [['Action Surge', 'Action Surge']]]])
  })

  it('with the attack of its name or named "<feature>: …"', () => {
    const attacks = [mace, { ...mace, name: 'Radiant Bolt (60 ft)' }, { ...mace, name: 'Radiant Bolt: Burst' }]
    expect(parts({ attacks, limitedFeatures: [feature('Radiant Bolt')] })).toEqual([
      ['Actions', [['Mace'], ['Radiant Bolt (60 ft)', 'Radiant Bolt'], ['Radiant Bolt: Burst', 'Radiant Bolt']]],
    ])
  })

  it('with both an attack and an action line that have its name', () => {
    const data = { attacks: [{ ...mace, name: 'Breath Weapon' }], actionLines: { ...none, bonusActions: [line('Breath Weapon (2d6)')] }, limitedFeatures: [feature('Breath Weapon')] }
    expect(parts(data)).toEqual([['Actions', [['Breath Weapon', 'Breath Weapon']]], ['Bonus actions', [['Breath Weapon (2d6)', 'Breath Weapon']]]])
  })

  it('under Other features when neither an attack nor an action line matches', () => {
    const data = { attacks: [mace], actionLines: { ...none, actions: [line('Dodge')] }, limitedFeatures: [feature('Breath Weapon', 'Dragonborn: Breath Weapon')] }
    expect(parts(data)).toEqual([['Actions', [['Mace'], ['Dodge']]], ['Other features', [['Breath Weapon', 'Breath Weapon']]]])
  })

  it('never by a name that is nothing but brackets', () => {
    expect(parts({ actionLines: { ...none, actions: [line('(see notes)'), line(': x')] }, limitedFeatures: [feature('(any)')] })!.map(([title]) => title)).toEqual(['Actions', 'Other features'])
  })
})

describe('the spells among the Combat options', () => {
  const none = { actions: [], bonusActions: [], reactions: [] }
  const spells = (known: KnownSheetSpell[], canPrepare: KnownSheetSpell[] = []): Partial<CharacterSheetData> => ({ spells: { slots: [], known, canPrepare } })
  /** Each part's spells by level, with the names of the limited-use features on them. */
  const spellParts = (data: Partial<CharacterSheetData>) =>
    combatOptions(sheet(data))?.parts.map((part) => [part.title, part.spells.map(({ level, spells }) => [level, ...spells.map((s) => [s.name, ...s.charges.map((c) => c.feature)].join(' + '))])])

  it.each([
    ['1 a', ['Actions']],
    ['1a', ['Actions']],
    ['1  A ', ['Actions']],
    ['1 bns', ['Bonus actions']],
    ['1 rea', ['Reactions']],
    ['1a/bns', ['Actions', 'Bonus actions']],
    ['1 a / 1 bns', ['Actions', 'Bonus actions']],
    ['1 a/8h', ['Actions']],
    // As a 2024 sheet has them (#488).
    ['Act', ['Actions']],
    ['Bns', ['Bonus actions']],
    ['React', ['Reactions']],
  ])('sit under their casting time: %s', (time, titles) => {
    const options = combatOptions(sheet(spells([spell('Spark', { time })])))!
    expect(options.parts.map((part) => part.title)).toEqual(titles)
    expect(options.untimedSpells).toBe(0)
  })

  it.each(['1 min', '10 min', '10min', '1 h', '8 h', '24 h'])('leave out one that takes a minute or longer, without a word: %s', (time) => {
    expect(combatOptions(sheet(spells([spell('Spark', { time })])))).toBeNull()
  })

  it.each([null, '', 'see book', '2 a', '1 action or more'])('do not guess a casting time that is not there or not known, but count it: %j', (time) => {
    expect(combatOptions(sheet(spells([spell('Spark', { time }), spell('Bolt')])))).toMatchObject({ untimedSpells: 1, parts: [{ title: 'Actions', spells: [{ level: 1, spells: [{ name: 'Bolt' }] }] }] })
    expect(combatOptions(sheet(spells([spell('Spark', { time })])))).toEqual({ slots: [], parts: [], needsReimport: false, untimedSpells: 1 })
  })

  it('do not count one as missing that is there from another source', () => {
    expect(combatOptions(sheet(spells([spell('Spark'), spell('Spark', { group: 'race', time: null })])))!.untimedSpells).toBe(0)
  })

  it('go by level, cantrips first and an unknown level last, in the sheet’s order', () => {
    const known = [spell('Zap', { level: 2 }), spell('Odd', { level: null }), spell('Spark'), spell('Light', { level: 0 }), spell('Bolt')]
    expect(spellParts(spells(known))).toEqual([['Actions', [[0, 'Light'], [1, 'Spark', 'Bolt'], [2, 'Zap'], [null, 'Odd']]]])
  })

  it('are all the PC has, but none it only could prepare', () => {
    const groups = ['cantrip', 'always-prepared', 'race', 'feat', 'item', 'known'] as const
    expect(spellParts(spells(groups.map((group) => spell(group, { group })), [spell('Maybe'), spell('Later', { time: null })]))).toEqual([['Actions', [[1, ...groups]]]])
    expect(combatOptions(sheet(spells([], [spell('Maybe')])))).toBeNull()
  })

  it('show once when two sources give the very same one, and twice when they differ', () => {
    const known = [spell('Spark'), spell('Spark', { group: 'race' }), spell('Bolt', { range: '60 ft' }), spell('Bolt', { range: '120 ft', group: 'item' })]
    expect(spellParts(spells(known))).toEqual([['Actions', [[1, 'Spark', 'Bolt', 'Bolt']]]])
  })

  it('keep the key, and the details in the app\u2019s words', () => {
    const spark = spell('Spark (R)', { key: 'spark-ua', save: 'DEX', description: 'It sparks' })
    expect(combatOptions(sheet(spells([spark])))!.parts[0].spells[0].spells).toMatchObject([
      { key: 'spark-ua', name: 'Spark', listed: 'Spark (R)', details: { castingTime: '1 action', range: '60 ft', save: 'Dex', duration: 'Instantaneous' }, changed: {}, summary: 'It sparks', charges: [] },
    ])
  })

  describe('as the PC casts them (#488)', () => {
    const inLibrary = (changes: Partial<Spell> = {}): Spell => ({ id: 'spark', name: 'Spark', ...changes })
    /** Each part with the range of its spells, for the PC with `known` and a Library with `spark`. */
    const ranges = (known: KnownSheetSpell[], spark: Partial<Spell>, tracking?: SheetTracking) =>
      combatOptions(sheet(spells(known)), tracking, [inLibrary(spark)])?.parts.map((part) => [part.title, ...part.spells.flatMap(({ spells }) => spells.map((s) => s.details.range))])

    it('have the Library\u2019s details, its casting time and level too', () => {
      const known = [spell('Spark')]
      expect(ranges(known, { range: '90 ft' })).toEqual([['Actions', '90 ft']])
      expect(ranges(known, { castingTime: '1 reaction, which you take when a creature hits you' })).toEqual([['Reactions', '60 ft']])
      expect(ranges(known, { castingTime: '10 minutes' })).toBeUndefined()
      expect(combatOptions(sheet(spells(known)), undefined, [inLibrary({ level: 3 })])!.parts[0].spells.map(({ level }) => level)).toEqual([3])
    })

    it('go by the casting time a feature gave them, over the Library\u2019s', () => {
      expect(ranges([spell('Spark', { time: '1 bns', base: { time: '1 action' } })], { castingTime: '1 action' })).toEqual([['Bonus actions', '60 ft']])
      expect(ranges([spell('Spark', { time: '1 a', base: { time: '1 minute' } })], { castingTime: '1 minute' })).toEqual([['Actions', '60 ft']])
    })

    it('are not missing when the Library has the casting time the sheet leaves out', () => {
      const known = [spell('Spark', { time: null })]
      expect(combatOptions(sheet(spells(known)), undefined, [inLibrary({ castingTime: '1 bonus action' })])).toMatchObject({ untimedSpells: 0, parts: [{ title: 'Bonus actions' }] })
      expect(combatOptions(sheet(spells(known)), undefined, [inLibrary()])).toMatchObject({ untimedSpells: 1, parts: [] })
    })

    it('stay two when one source\u2019s is not as the other\u2019s for this PC, though the sheet says the same of both', () => {
      const known = [spell('Spark', { source: 'cleric' }), spell('Spark', { source: 'magic initiate' })]
      const said = { level: 1, castingTime: '1 action', range: '60 ft', duration: 'Instantaneous', concentration: false }
      const keptFor = (...sources: string[]) => ({ spellAnswers: sources.map((source) => ({ source, key: 'spark', said, answer: 'keepBoth' as const, own: ['range' as SpellDetail] })) })
      expect(ranges(known, { range: '90 ft' })).toEqual([['Actions', '90 ft']])
      expect(ranges(known, { range: '90 ft' }, keptFor('magic initiate'))).toEqual([['Actions', '90 ft', '60 ft']])
      expect(ranges(known, { range: '90 ft' }, keptFor('cleric', 'magic initiate'))).toEqual([['Actions', '60 ft']])
    })

    it('show once when two sources say the same in other words', () => {
      expect(ranges([spell('Spark'), spell('Spark', { source: 'feat', time: 'Act', range: '60 feet', duration: 'Inst.' })], {})).toEqual([['Actions', '60 ft']])
    })

    it('stay two when only the features that changed them differ', () => {
      const far = { range: '120 ft', base: { range: '60 ft' } }
      expect(ranges([spell('Spark', far), spell('Spark', { ...far, source: 'feat', changedBy: [{ feature: 'Far Reach', details: ['range'] }] })], {})).toEqual([['Actions', '120 ft', '120 ft']])
    })
  })

  it('ask for a Re-import when the sheet was imported before their details were read, known or to prepare', () => {
    const old = { key: null, time: null }
    expect(combatOptions(sheet(spells([spell('Spark', old)])))).toEqual({ slots: [], parts: [], needsReimport: true, untimedSpells: 0 })
    expect(combatOptions(sheet(spells([], [spell('Spark', old)])))).toMatchObject({ needsReimport: true })
  })

  describe('that the DM ticked as prepared (#440)', () => {
    /** The spells by part, with `prepared` ticked. */
    const withTicks = (data: Partial<CharacterSheetData>, ...prepared: string[]) =>
      combatOptions(sheet(data), { prepared })?.parts.map((part) => [part.title, ...part.spells.flatMap(({ level, spells }) => spells.map((s) => [level, s.name, ...s.charges.map((c) => c.feature)].join(' ')))])

    it('join the others under their casting time and level; what is not ticked stays out', () => {
      const data = spells([spell('Spark')], [spell('Zap', { level: 2 }), spell('Ward', { time: '1a/bns' }), spell('Maybe')])
      expect(withTicks(data)).toEqual([['Actions', '1 Spark']])
      expect(withTicks(data, 'ward', 'zap')).toEqual([['Actions', '1 Spark', '1 Ward', '2 Zap'], ['Bonus actions', '1 Ward']])
    })

    it('stay out when they take a minute or longer, and count as missing without a casting time', () => {
      const data = spells([], [spell('Slow', { time: '10 min' }), spell('Odd', { time: null })])
      expect(combatOptions(sheet(data), { prepared: ['slow'] })).toBeNull()
      expect(combatOptions(sheet(data), { prepared: ['slow', 'odd'] })).toMatchObject({ parts: [], untimedSpells: 1 })
    })

    it('take the limited-use feature of their name with them', () => {
      const data = { ...spells([], [spell('Spark')]), limitedFeatures: [feature('Spark (4d6)')] }
      expect(withTicks(data, 'spark')).toEqual([['Actions', '1 Spark Spark (4d6)']])
    })

    it('leave a race’s Charges with the race’s spell', () => {
      const data = { ...spells([spell('Spark', { group: 'race', range: 'Self' })], [spell('Spark')]), limitedFeatures: [feature('Spark')] }
      expect(withTicks(data, 'spark')).toEqual([['Actions', '1 Spark Spark', '1 Spark']])
    })

    it('show once when two classes can prepare the very same one', () => {
      expect(withTicks(spells([], [spell('Spark'), spell('Spark')]), 'spark')).toEqual([['Actions', '1 Spark']])
    })
  })

  describe('and a limited-use feature', () => {
    it.each([
      ['Burning Hands (4d6)', spell('Burning Hands'), 'Burning Hands'],
      ['burning hands', spell('Burning Hands (R)'), 'Burning Hands'],
      ['Protection from Evil and Good', spell('Prot. from Evil/Good', { key: 'protection from evil and good' }), 'Protection from Evil and Good'],
      ['Arcane Weapon', spell('Arcane Weapon', { key: 'arcane weapon-uaa3' }), 'Arcane Weapon'],
    ])('goes with the spell of its name, in short or in full: %s', (name, known, inFull) => {
      expect(spellParts({ ...spells([known]), limitedFeatures: [feature(name)] })).toEqual([['Actions', [[1, `${inFull} + ${name}`]]]])
    })

    it('goes with the race\'s, feat\'s or item\'s spell when the class gives it too', () => {
      const data = { ...spells([spell('Spark'), spell('Spark', { group: 'race', description: 'At 2nd level' })]), limitedFeatures: [feature('Spark (4d6)')] }
      expect(spellParts(data)).toEqual([['Actions', [[1, 'Spark', 'Spark + Spark (4d6)']]]])
    })

    it('goes with a spell under both its casting times', () => {
      const [first, second] = combatOptions(sheet({ ...spells([spell('Spark', { time: '1a/bns' })]), limitedFeatures: [feature('Spark')] }))!.parts
      expect(first.spells[0].spells[0].charges).toEqual([{ feature: 'Spark', sameName: true, count: { spent: 0, max: 2 }, max: '2', recovery: 'short rest' }])
      expect(second.spells).toEqual(first.spells)
    })

    it('goes with an action of its name or source before a spell', () => {
      const byName = { ...spells([spell('Spark')]), actionLines: { ...none, actions: [line('Spark')] }, limitedFeatures: [feature('Spark')] }
      expect(parts(byName)).toEqual([['Actions', [['Spark', 'Spark']]]])
      expect(spellParts(byName)).toEqual([['Actions', [[1, 'Spark']]]])
      const bySource = { ...spells([spell('Spark')]), actionLines: { ...none, actions: [line('Strike', 'Imp: Fire')] }, limitedFeatures: [feature('Spark', 'Imp: Fire')] }
      expect(parts(bySource)).toEqual([['Actions', [['Strike', 'Spark']]]])
      expect(spellParts(bySource)).toEqual([['Actions', [[1, 'Spark']]]])
    })

    it.each([
      ['takes a minute', spells([spell('Spark', { time: '1 min' })])],
      ['has no casting time', spells([spell('Spark', { time: null })])],
      ['the PC only could prepare', spells([], [spell('Spark')])],
    ])('stays under Other features when its spell %s', (_, data) => {
      expect(parts({ ...data, limitedFeatures: [feature('Spark')] })).toEqual([['Other features', [['Spark', 'Spark']]]])
    })
  })
})

describe('a spell that takes long', () => {
  it.each([['10 min', true], ['1 hour', true], ['1 a', false], ['1 action or 8 hours', false], [undefined, false], ['see book', false]])('is one of a minute or more and nothing shorter: %j is %j', (castingTime, long) => {
    expect(takesLong({ details: { castingTime } })).toBe(long)
  })
})

describe('the line with a feature’s Charges', () => {
  const rally = { feature: 'Rally', sameName: true, count: null, max: '∞', recovery: 'short rest' }

  it('starts with the feature’s name when the option has another', () => {
    expect(chargesLine({ ...rally, sameName: false })).toBe('Rally: Charges: ∞ · back after short rest')
  })

  it.each(['∞', '1d4', '0'])('keeps the sheet’s words, since these are no number to count: %s', (max) => {
    expect(chargesLine({ ...rally, max })).toBe(`Charges: ${max} · back after short rest`)
  })

  it.each([null, ''])('says what the sheet leaves blank: %j', (blank) => {
    expect(chargesLine({ ...rally, max: blank })).toBe('Charges not on the sheet · back after short rest')
    expect(chargesLine({ ...rally, recovery: blank })).toBe('Charges: ∞ · recovery not on the sheet')
    expect(chargesLine({ ...rally, max: blank, recovery: blank })).toBe('Charges not on the sheet · recovery not on the sheet')
  })

  it('says how many are left of those the DM counts', () => {
    expect(chargesLine({ ...rally, count: { spent: 1, max: 3 }, max: '3' })).toBe('Charges: 2 of 3 left · back after short rest')
  })
})

describe('the Charges of one feature', () => {
  it('are its own when another with the same name but for the brackets has a number to count', () => {
    const [endless, counted] = [{ ...feature('Rally (Bard)'), uses: '∞' }, { ...feature('Rally (Fighter)'), uses: '3' }]
    const { data } = sheet({ limitedFeatures: [endless, counted] })
    const tracking = { spentCharges: { rally: 1 } }
    expect(chargesLine(featureCharges(data, tracking, endless, true))).toBe('Charges: ∞ · back after short rest')
    expect(chargesLine(featureCharges(data, tracking, counted, true))).toBe('Charges: 2 of 3 left · back after short rest')
  })
})

import { describe, expect, it } from 'vitest'
import type { CharacterSheetData, SheetAction, SheetLimitedFeature } from './characterSheet'
import { chargesLine, combatOptions } from './combatOptions'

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
    expect(combatOptions(sheet({ spells: { slots: [{ level: 1, total: 4 }], known: [], canPrepare: [] } }))).toEqual({ slots: [{ level: 1, total: 4 }], parts: [], needsReimport: false })
  })

  it('are nothing at all when the sheet has none', () => {
    expect(combatOptions(sheet())).toBeNull()
  })

  it('say when the sheet was imported before its action lines were read, and hold what it has', () => {
    expect(combatOptions(sheet({ actionLines: null }))).toEqual({ slots: [], parts: [], needsReimport: true })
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
    expect(first.charges).toEqual([{ feature: 'Rally', sameName: true, max: '2', recovery: 'short rest' }])
    expect(second.charges).toEqual(first.charges)
  })

  it('else with the action of the same source, which has another name', () => {
    const data = { actionLines: { ...none, bonusActions: [line('Font of Magic', 'Boots', 'Sorcerer: Font of Magic')] }, limitedFeatures: [feature('Sorcery Points', 'Sorcerer: Font of Magic')] }
    expect(combatOptions(sheet(data))!.parts).toEqual([
      { title: 'Bonus actions', rows: [{ name: 'Font of Magic', detail: null, charges: [{ feature: 'Sorcery Points', sameName: false, max: '2', recovery: 'short rest' }] }] },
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

describe('the line with a feature’s Charges', () => {
  const rally = { feature: 'Rally', sameName: true, max: '2', recovery: 'short rest' }

  it('says how many and when they come back', () => {
    expect(chargesLine(rally)).toBe('2 Charges · back after short rest')
    expect(chargesLine({ ...rally, max: '1' })).toBe('1 Charge · back after short rest')
  })

  it('starts with the feature’s name when the option has another', () => {
    expect(chargesLine({ ...rally, sameName: false })).toBe('Rally: 2 Charges · back after short rest')
  })

  it.each(['∞', '1d4'])('keeps the sheet’s words when they are no plain number: %s', (max) => {
    expect(chargesLine({ ...rally, max })).toBe(`Charges: ${max} · back after short rest`)
  })

  it.each([null, ''])('says what the sheet leaves blank: %j', (blank) => {
    expect(chargesLine({ ...rally, max: blank })).toBe('Charges not on the sheet · back after short rest')
    expect(chargesLine({ ...rally, recovery: blank })).toBe('2 Charges · recovery not on the sheet')
    expect(chargesLine({ ...rally, max: blank, recovery: blank })).toBe('Charges not on the sheet · recovery not on the sheet')
  })
})

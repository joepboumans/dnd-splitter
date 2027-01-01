import { describe, expect, it } from 'vitest'
import { inAppWords, sameDetail, turnPartsOf, type SpellDetail, type WrittenDetails } from './spellWording'

/** One detail as the app words it. */
const words = (detail: 'castingTime' | 'range' | 'save' | 'duration', written: string) => inAppWords({ [detail]: written })[detail]
const same = (detail: SpellDetail, a: WrittenDetails, b: WrittenDetails) => [sameDetail(detail, a, b), sameDetail(detail, b, a)]

describe('a casting time in the app’s words', () => {
  it.each([
    // Sheets of 2014 and 2024, and their tooltips.
    ['1 a', '1 action'],
    ['1  A ', '1 action'],
    ['Act', '1 action'],
    ['1 bns', '1 bonus action'],
    ['Bns', '1 bonus action'],
    ['1 rea', '1 reaction'],
    ['React', '1 reaction'],
    ['10 min', '10 minutes'],
    ['1 h', '1 hour'],
    ['1a/bns', '1 action or 1 bonus action'],
    ['Act/8h', '1 action or 8 hours'],
    ['Bonus Action', '1 bonus action'],
    ['1 minute or Ritual', '1 minute'],
    // Open5e and Improved Initiative.
    ['action', '1 action'],
    ['bonus-action', '1 bonus action'],
    ['10minutes', '10 minutes'],
    ['1 action or 8 hours', '1 action or 8 hours'],
    ['1 reaction, which you take when a creature hits you', '1 reaction, which you take when a creature hits you'],
    ['Reaction, which you take when you fall or jump', '1 reaction, which you take when you fall or jump'],
    ['Bonus Action, which you take immediately after hitting a creature', '1 bonus action, which you take immediately after hitting a creature'],
    ['Action (Bloom) or 8 hour (Harvest)', '1 action (Bloom) or 8 hours (Harvest)'],
  ])('%s is %s', (written, app) => {
    expect(words('castingTime', written)).toBe(app)
    expect(words('castingTime', app)).toBe(app)
  })

  it.each(['1 action or more', 'see book', '2 a', '1 action, 1 bonus action'])('stays as written when it can’t be read: %s', (written) => {
    expect(words('castingTime', ` ${written} `)).toBe(written)
  })
})

describe('what of a turn a casting time takes', () => {
  it.each([
    ['1 a', ['action']],
    ['1 action', ['action']],
    ['Act', ['action']],
    ['React', ['reaction']],
    ['1 reaction, which you take when you fall', ['reaction']],
    ['Bonus Action, which you take immediately after hitting a creature', ['bonus action']],
    ['Action (Bloom) or 8 hour (Harvest)', ['action']],
    ['1 action or 1 bonus action', ['action', 'bonus action']],
    ['Act/bns', ['action', 'bonus action']],
    ['1 a/8h', ['action']],
    ['10 minutes', []],
    ['24 h', []],
    ['1 action or more', null],
    ['2 a', null],
    ['see book', null],
    ['', null],
    [undefined, null],
    [null, null],
  ])('%j is %j', (written, parts) => {
    expect(turnPartsOf(written)).toEqual(parts)
  })
})

describe('two casting times', () => {
  it.each([
    ['1 a', '1 action'],
    ['Act', '1 a'],
    ['60 min', '1 hour'],
    ['1a/bns', '1 bonus action or 1 action'],
    ['1 rea', '1 reaction, which you take when a creature hits you'],
    ['Bns', 'Bonus Action, which you take immediately after hitting a creature'],
    ['Act/8h', 'Action (Bloom) or 8 hour (Harvest)'],
    ['SEE  book', 'see book'],
  ])('say the same: %s and %s', (a, b) => {
    expect(same('castingTime', { castingTime: a }, { castingTime: b })).toEqual([true, true])
  })

  it.each([
    ['1 a', '1 bns'],
    ['1 min', '10 min'],
    ['1a/bns', '1 a'],
    ['see book', 'special'],
  ])('differ: %s and %s', (a, b) => {
    expect(same('castingTime', { castingTime: a }, { castingTime: b })).toEqual([false, false])
  })

  it('are not compared when one is blank', () => {
    for (const blank of [undefined, null, '', ' ', '–', '—']) expect(same('castingTime', { castingTime: '1 a' }, { castingTime: blank })).toEqual([null, null])
  })
})

describe('a range in the app’s words', () => {
  it.each([
    ['120 ft', '120 ft'],
    ['120 feet', '120 ft'],
    ['5 foot', '5 ft'],
    ['1,000 ft', '1,000 ft'],
    ['1000 feet', '1,000 ft'],
    ['1 mile', '1 mile'],
    ['500 mi', '500 miles'],
    ['self', 'Self'],
    ['Touch', 'Touch'],
    ['sight', 'Sight'],
    ['Special', 'Special'],
    ['Unlimited', 'Unlimited'],
    // An area that starts at the one who casts it.
    ['S:15-ft cone', 'Self (15-ft cone)'],
    ['S:15ft cube', 'Self (15-ft cube)'],
    ['S:30-ft rad', 'Self (30-ft radius)'],
    ['S:5-mile rad', 'Self (5-mile radius)'],
    ['S:100-ft line', 'Self (100-ft line)'],
    ['S:30 ft', 'Self (30 ft)'],
    ['5-ft rad', 'Self (5-ft radius)'],
    ['30-ft line', 'Self (30-ft line)'],
    ['Self (15-foot cone)', 'Self (15-ft cone)'],
    ['Self (10-foot radius)', 'Self (10-ft radius)'],
    ['Self (10-foot-radius hemisphere)', 'Self (10-ft radius)'],
    ['Self (30-foot-radius sphere)', 'Self (30-ft radius)'],
    ['Self (30-foot Emanation)', 'Self (30-ft radius)'],
    // A metric sheet: 5 ft is 1.5 m, and a hair space may come before a shape cut short.
    ['18 m', '60 ft'],
    ['300 m', '1,000 ft'],
    ['1,5 m', '5 ft'],
    ['S:4.5m con', 'Self (15-ft cone)'],
    ['S:4,5m\u2009cub', 'Self (15-ft cube)'],
    // A mile is 1.6 km there, rounded to the half.
    ['1.5 km', '1 mile'],
    ['1,5 km', '1 mile'],
    ['800 km', '500 miles'],
    ['S:8-km rad', 'Self (5-mile radius)'],
  ])('%s is %s', (written, app) => {
    expect(words('range', written)).toBe(app)
    expect(words('range', app)).toBe(app)
  })

  it.each(['30 ft spd', 'in cube', 'Self/20 ft', 'Each 10 ft', '60 ft or Touch', '0.2 km'])('stays as written when it can’t be read: %s', (written) => {
    expect(words('range', written)).toBe(written)
  })
})

describe('two ranges', () => {
  it.each([
    ['120 feet', '120 ft'],
    ['18 m', '60 feet'],
    ['S:15-ft cone', 'Self (15-foot cone)'],
    // The 2024 books leave the area out of the range.
    ['S:15-ft cone', 'Self'],
    ['in cube', 'In  cube'],
  ])('say the same: %s and %s', (a, b) => {
    expect(same('range', { range: a }, { range: b })).toEqual([true, true])
  })

  it.each([
    ['30 ft', '60 ft'],
    ['1 ft', '1 mile'],
    ['Touch', 'Self'],
    ['S:15-ft cone', 'S:30-ft cone'],
    ['S:15-ft cone', 'S:15-ft cube'],
    ['30 ft', '30-ft line'],
  ])('differ: %s and %s', (a, b) => {
    expect(same('range', { range: a }, { range: b })).toEqual([false, false])
  })
})

describe('a save in the app’s words', () => {
  it.each([
    ['Dex', 'Dex'],
    ['DEX', 'Dex'],
    ['dexterity', 'Dex'],
    ['Wisdom save', 'Wis'],
    ['Con saving throw', 'Con'],
    ['Str/Dex', 'Str/Dex'],
    ['Strength or Dexterity', 'Str/Dex'],
    ['strength, dexterity', 'Str/Dex'],
    // A sheet has two by their first letters.
    ['W/I', 'Wis/Int'],
    ['D/S', 'Dex/Str'],
    ['Var', 'Varies'],
    ['sp', 'Special'],
  ])('%s is %s', (written, app) => {
    expect(words('save', written)).toBe(app)
    expect(words('save', app)).toBe(app)
  })

  it('stays as written where a C may be Con or Cha', () => {
    expect(words('save', 'C/D')).toBe('C/D')
  })

  it.each(['None', 'see text'])('stays as written when it can’t be read: %s', (written) => {
    expect(words('save', written)).toBe(written)
  })
})

describe('two saves', () => {
  it.each([
    ['Dex', 'Dexterity'],
    ['W/I', 'Int/Wis'],
    ['C/D', 'Dex/Con'],
    ['C/D', 'Dex/Cha'],
  ])('say the same: %s and %s', (a, b) => {
    expect(same('save', { save: a }, { save: b })).toEqual([true, true])
  })

  it.each([
    ['Dex', 'Con'],
    ['Con', 'Cha'],
    ['Con/Dex', 'Cha/Dex'],
    ['Dex', 'Dex/Str'],
    ['C/D', 'W/I'],
  ])('differ: %s and %s', (a, b) => {
    expect(same('save', { save: a }, { save: b })).toEqual([false, false])
  })

  it('are not compared when one is blank', () => {
    expect(same('save', { save: 'Dex' }, { save: '–' })).toEqual([null, null])
  })
})

describe('a duration in the app’s words', () => {
  it.each([
    ['Instantaneous', 'Instantaneous'],
    ['instant.', 'Instantaneous'],
    ['1 rnd', '1 round'],
    ['6 rnds', '6 rounds'],
    ['10 min', '10 minutes'],
    ['8 h', '8 hours'],
    ['7 day', '7 days'],
    ['1 min (D)', '1 minute'],
    ['Till dispelled', 'Until dispelled'],
    ['Until dispelled (D)', 'Until dispelled'],
    ['8 hours (dismiss as 1 action)', '8 hours'],
    ['Special (dismiss as 1 action)', 'Special'],
    ['Till triggered', 'Until triggered'],
    ['Dispel/trigger', 'Until dispelled or triggered'],
    ['until the next dawn', 'Until the next dawn'],
    ['Special', 'Special'],
    ['Instant. or 1 h', 'Instantaneous or 1 hour'],
    ['Up to 8 h', 'Up to 8 hours'],
    // Not taken apart: kept as the sheet has them.
    ['Instant, 1 min', 'Instant, 1 min'],
    ['8 h, till trigger', '8 h, till trigger'],
    ['1 h + 1 h/SL', '1 h + 1 h/SL'],
    ['1 min/recast', '1 min/recast'],
    ['½ druid lvl h', '½ druid lvl h'],
  ])('%s is %s', (written, app) => {
    expect(words('duration', written)).toBe(app)
    expect(words('duration', app)).toBe(app)
  })

  it.each([
    ['Conc, 1 min', 'Up to 1 minute'],
    ['Conc, 6 rnd', 'Up to 6 rounds'],
    ['Conc, 1 h (D)', 'Up to 1 hour'],
    ['Conc*, 1 min', 'Up to 1 minute'],
    ['Conc,24h', 'Up to 24 hours'],
    ['Concentration, up to 10 minutes', 'Up to 10 minutes'],
    ['Conc, till dispelled', 'Until dispelled'],
    ['Concentration, up to 1 minute (dismiss as 1 action)', 'Up to 1 minute'],
  ])('%s is %s with concentration', (duration, app) => {
    expect(inAppWords({ duration })).toEqual({ duration: app, concentration: true })
    expect(inAppWords({ duration: app, concentration: true })).toEqual({ duration: app, concentration: true })
  })

  it('has “Up to” before a span that takes concentration, which a source may say apart', () => {
    expect(inAppWords({ duration: '1 minute', concentration: true })).toEqual({ duration: 'Up to 1 minute', concentration: true })
    expect(inAppWords({ duration: '1 hour (see text)', concentration: true })).toEqual({ duration: 'Up to 1 hour (see text)', concentration: true })
    expect(inAppWords({ duration: 'Special', concentration: true })).toEqual({ duration: 'Special', concentration: true })
  })

  it.each(['1m | Conc, 1h', '1min/conc,1h', 'Conc,1h/1min', 'Conc, 1h | 1h'])('leaves open whether a choice takes concentration: %s', (duration) => {
    expect(inAppWords({ duration })).toEqual({ duration })
  })

  it('says no concentration where the duration says none, and nothing where it may', () => {
    expect(inAppWords({ duration: '1 min' })).toEqual({ duration: '1 minute', concentration: false })
    expect(inAppWords({ duration: 'Instant.' })).toEqual({ duration: 'Instantaneous', concentration: false })
    expect(inAppWords({ duration: 'Up to 1 min' })).toEqual({ duration: 'Up to 1 minute' })
    expect(inAppWords({ duration: 'Up to 1 min', concentration: false })).toEqual({ duration: 'Up to 1 minute', concentration: false })
    expect(inAppWords({ concentration: true })).toEqual({ concentration: true })
    expect(inAppWords({ duration: '–', concentration: null })).toEqual({})
  })
})

describe('two durations', () => {
  it.each([
    ['Conc, 1 min', 'Up to 1 minute'],
    ['24 h', '1 day'],
    ['8 h (D)', '8 hours'],
    ['Instant.', 'Instantaneous'],
    ['Up to 8 h', '8 hours'],
    ['Dispel/trigger', 'Until dispelled or triggered'],
    ['1 h or Instant.', 'Instantaneous or 1 hour'],
    ['8 h (D)', '8 hours (dismiss as 1 action)'],
    // Words that are not taken apart, in short and in full.
    ['Instant, 1 min', 'Instant, 1 minute'],
    ['8 h, till trigger', '8 hours, till trigger'],
    // How it grows with the slot, which a book says in its text.
    ['1 h + 1 h/SL', '1 hour + 1 hours/SL'],
    ['1 h + 1 h/SL', '1 hour'],
  ])('say the same: %s and %s', (a, b) => {
    expect(same('duration', { duration: a }, { duration: b })).toEqual([true, true])
  })

  it.each([
    ['1 min', '10 min'],
    ['Till dispelled', 'Dispel/trigger'],
    ['Instantaneous', 'Special'],
    ['8 h, till trigger', '1 h, till trigger'],
    ['10 min', '1 h + 1 h/SL'],
    ['1 h + 1 h/SL', '1 h + 2 h/SL'],
  ])('differ: %s and %s', (a, b) => {
    expect(same('duration', { duration: a }, { duration: b })).toEqual([false, false])
  })
})

describe('whether two take concentration', () => {
  it.each<[WrittenDetails, WrittenDetails, boolean | null]>([
    [{ duration: 'Conc, 1 min' }, { duration: 'Up to 1 minute', concentration: true }, true],
    [{ duration: '1 min' }, { duration: '1 minute', concentration: false }, true],
    [{ duration: '1 min' }, { duration: 'Instantaneous' }, true],
    [{ duration: 'Conc, 1 min' }, { duration: '1 minute' }, false],
    [{ duration: 'Conc, 1 min' }, { duration: 'Up to 1 minute', concentration: false }, false],
    [{ duration: 'Conc, 1 min' }, { duration: 'Up to 1 minute' }, null],
    [{ duration: 'Conc, 1 min' }, {}, null],
    [{ duration: '1m | Conc, 1h' }, { duration: '1 minute' }, null],
  ])('%j and %j: %j', (a, b, expected) => {
    expect(same('concentration', a, b)).toEqual([expected, expected])
  })
})

describe('the level', () => {
  it('is a number, 0 for a cantrip', () => {
    expect(inAppWords({ level: 0 })).toEqual({ level: 0 })
    expect(same('level', { level: 0 }, { level: 0 })).toEqual([true, true])
    expect(same('level', { level: 0 }, { level: 1 })).toEqual([false, false])
    expect(same('level', { level: 0 }, {})).toEqual([null, null])
  })
})

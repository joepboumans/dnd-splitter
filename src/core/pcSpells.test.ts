// A PC's version of a spell (ADR-0041): the Library's Spell with what that PC's features changed. All spells are invented, but
// for the names of the built-in ones.
import { describe, expect, it } from 'vitest'
import type { KnownSheetSpell } from './characterSheet'
import type { Spell } from './library'
import { pcSpells } from './pcSpells'
import type { SpellDetail, SpellDetails } from './spellWording'
import { sheetSpell, sheetWithSpells } from './testing'

const lance = (changes: Partial<KnownSheetSpell> = {}) =>
  sheetSpell('Cinder Lance', { level: 0, time: '1 a', range: '120 ft', duration: 'Instantaneous', description: 'Spell attack for 1d10 Fire dmg', ...changes })
const inLibrary = (changes: Partial<Spell> = {}): Spell => ({ id: 'cinder-lance', name: 'Cinder Lance', level: 0, castingTime: '1 action', range: '120 ft', duration: 'Instantaneous', text: 'You throw a lance of cinders.', ...changes })
const versionOf = (spell: KnownSheetSpell, library: Spell[] = [inLibrary()], others: KnownSheetSpell[] = []) => pcSpells(sheetWithSpells([spell, ...others]), library)(spell)
/** With the DM's answer that these details are the PC's own, given when the sheet said what `lance()` says. */
const keptOwn = (spell: KnownSheetSpell, library: Spell[], own: SpellDetail[], said: SpellDetails = { level: 0, castingTime: '1 action', range: '120 ft', duration: 'Instantaneous', concentration: false }) =>
  pcSpells(sheetWithSpells([spell]), library, { spellAnswers: [{ source: 'warlock', key: 'cinder lance', said, answer: 'keepBoth', own }] })(spell)

describe('a PC\u2019s version of a spell (#488)', () => {
  it('is the Library\u2019s Spell, in the Library\u2019s words, for a PC that changes nothing', () => {
    expect(versionOf(lance({ name: 'Cin. Lance' }), [inLibrary({ castingTime: '1 Action' })])).toEqual({
      name: 'Cinder Lance',
      spell: expect.objectContaining({ id: 'cinder-lance', kind: 'library' }),
      details: { level: 0, castingTime: '1 Action', range: '120 ft', duration: 'Instantaneous', concentration: false },
      changed: {},
      summary: 'Spell attack for 1d10 Fire dmg',
      summaryChangedBy: [],
      text: 'You throw a lance of cinders.',
    })
  })

  it('has the sheet\u2019s words, in the app\u2019s, where the Library\u2019s Spell leaves a detail blank', () => {
    const bare: Spell = { id: 'moth', name: 'Moth Cloak', range: 'Touch', duration: 'Up to 1 hour' }
    const row = sheetSpell('Moth Cloak', { level: 1, time: '1 bns', range: 'Touch', save: 'Wis', duration: 'Conc, 1 h' })
    expect(versionOf(row, [bare])).toMatchObject({ details: { level: 1, castingTime: '1 bonus action', range: 'Touch', save: 'Wis', duration: 'Up to 1 hour', concentration: true }, changed: {}, text: null })
  })

  it('is the sheet\u2019s alone for a spell the Library lacks', () => {
    expect(versionOf(lance({ name: 'Cin. Lance', range: '300 ft', base: { range: '120 ft' } }), [])).toMatchObject({
      name: 'Cinder Lance',
      spell: null,
      details: { level: 0, castingTime: '1 action', range: '300 ft', duration: 'Instantaneous' },
      changed: { range: 'this PC' },
      text: null,
    })
  })

  it('has the details a feature changed as the sheet has them, with the feature beside them; the others are the Library\u2019s', () => {
    const row = lance({ time: '1 bns', range: '300 ft', base: { time: '1 action', range: '120 ft' }, changedBy: [{ feature: 'Spell Sniper', details: ['range'] }, { feature: 'Warlock: Long Lance', details: ['time', 'range'] }] })
    const version = versionOf(row, [inLibrary({ castingTime: '1 minute', range: '90 ft', duration: '1 round' })])
    expect(version.details).toEqual({ level: 0, castingTime: '1 bonus action', range: '300 ft', duration: '1 round', concentration: false })
    expect(version.changed).toEqual({ castingTime: 'Warlock: Long Lance', range: 'Spell Sniper, Warlock: Long Lance' })
  })

  it('says "this PC" of a change that no feature claims, and names the other features with the summary', () => {
    const row = lance({ range: '300 ft', base: { range: '120 ft' }, changedBy: [{ feature: 'Warlock: Searing Lance', details: [] }] })
    expect(versionOf(row)).toMatchObject({ details: { range: '300 ft' }, changed: { range: 'this PC' }, summaryChangedBy: ['Warlock: Searing Lance'] })
  })

  it('takes a duration and its concentration together', () => {
    const concentrating = inLibrary({ duration: 'Up to 1 minute', concentration: true })
    const changedBy = [{ feature: 'War God\u2019s Blessing', details: ['duration' as const] }]
    const freed = versionOf(lance({ duration: '1 min', base: { duration: 'Concentration, up to 1 minute' }, changedBy }), [concentrating])
    expect(freed.details).toMatchObject({ duration: '1 minute', concentration: false })
    expect(freed.changed).toEqual({ duration: 'War God\u2019s Blessing', concentration: 'War God\u2019s Blessing' })
  })

  it('keeps a changed duration the app cannot read as the sheet words it', () => {
    const version = versionOf(lance({ duration: '1m | Conc, 1h', base: { duration: 'Concentration, up to 1 hour' } }), [inLibrary({ duration: 'Up to 1 hour', concentration: true })])
    expect(version).toMatchObject({ details: { duration: '1m | Conc, 1h', concentration: true }, changed: { duration: 'this PC' } })
  })

  it('has no change where the sheet\u2019s row is only blank', () => {
    expect(versionOf(lance({ range: null, base: { range: '120 ft' } }), [inLibrary({ range: undefined })])).toMatchObject({ details: { range: '120 ft' }, changed: {} })
  })

  it('goes by another row of the spell for one from a magic item, which cuts it down', () => {
    const wand = lance({ group: 'item', source: 'ember wand', time: '1 bns', range: '60 ft', base: undefined })
    const own = lance({ group: 'cantrip', source: 'warlock' })
    expect(versionOf(wand, [inLibrary()], [own])).toMatchObject({ details: { castingTime: '1 bonus action', range: '60 ft' }, changed: { castingTime: 'this PC', range: 'this PC' } })
    expect(versionOf(wand, [inLibrary()])).toMatchObject({ details: { castingTime: '1 action', range: '120 ft' }, changed: {} })
  })

  it('follows, of several Library Spells of its name, the first that says the same as its base version', () => {
    const xphb = inLibrary({ id: 'xphb', source: 'XPHB', castingTime: '1 bonus action' })
    expect(versionOf(lance({ time: '1 a', base: { time: '1 bonus action' } }), [inLibrary(), xphb])).toMatchObject({ spell: { id: 'xphb' }, changed: { castingTime: 'this PC' } })
  })

  it('has the built-in Spell of its name when the Library has none', () => {
    expect(versionOf(sheetSpell('Darkness', { time: '1 a', range: '60 ft', duration: 'Conc, 10 min' }), [])).toMatchObject({
      spell: { id: 'srd:darkness', kind: 'srd' },
      details: { castingTime: '1 action', range: '60 ft', duration: 'Up to 10 minutes', concentration: true },
    })
  })

  it('has the Library\u2019s text only when it says more than the summary does with other numbers', () => {
    const text = (ofLibrary: string, summary: string | null) => versionOf(lance({ description: summary }), [inLibrary({ text: ofLibrary })]).text
    expect(text('Spell attack for 1d10 Fire dmg', 'Spell attack for 2d10+3 Fire dmg')).toBeNull()
    expect(text('heals 1d8+1d8/SL +3 (Wis) HP', 'heals 1d8+1d8/SL + 4 (Wis) HP')).toBeNull()
    expect(text('Spell attack for 1d10 Cold dmg', 'Spell attack for 1d10 Fire dmg')).toBe('Spell attack for 1d10 Cold dmg')
    expect(text('You throw a lance.', null)).toBe('You throw a lance.')
  })

  it('has the details the DM kept as the PC\u2019s own, of the spell from that source', () => {
    const shorter = inLibrary({ castingTime: '1 reaction', range: '60 ft' })
    const ofWarlock = lance({ source: 'warlock' })
    expect(keptOwn(ofWarlock, [shorter], ['range'])).toMatchObject({ details: { castingTime: '1 reaction', range: '120 ft' }, changed: { range: 'this PC' } })
    expect(keptOwn(ofWarlock, [shorter], [])).toMatchObject({ details: { range: '60 ft' }, changed: {} })
    expect(keptOwn(lance({ source: 'magic initiate' }), [shorter], ['range'])).toMatchObject({ details: { range: '60 ft' }, changed: {} })
  })

  it('no longer has them once the sheet says something else than when the DM was asked', () => {
    const answered = { level: 0, castingTime: '1 action', range: '90 ft', duration: 'Instantaneous', concentration: false }
    expect(keptOwn(lance({ source: 'warlock' }), [inLibrary({ range: '60 ft' })], ['range'], answered)).toMatchObject({ details: { range: '60 ft' }, changed: {} })
  })

  it('calls a detail the DM kept no longer this PC\u2019s once the Library says the same', () => {
    expect(keptOwn(lance({ source: 'warlock' }), [inLibrary({ range: '120 feet' })], ['range'])).toMatchObject({ details: { range: '120 feet' }, changed: {} })
  })

  it('has the feature beside a detail that is the PC\u2019s own by both', () => {
    const row = lance({ source: 'warlock', range: '240 ft', base: { range: '120 ft' }, changedBy: [{ feature: 'Spell Sniper', details: ['range'] }] })
    expect(keptOwn(row, [inLibrary({ range: '60 ft' })], ['range'])).toMatchObject({ details: { range: '240 ft' }, changed: { range: 'Spell Sniper' } })
  })
})

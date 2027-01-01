// What importing a Character Sheet asks about its spells (ADR-0041), and what the answers do. All spells are invented, but for the names of
// the built-in ones.
import { describe, expect, it } from 'vitest'
import type { KnownSheetSpell, SheetSpell } from './characterSheet'
import { parseLibrary, type Spell } from './library'
import { pcSpells } from './pcSpells'
import { answerSheetSpells, settleSheetSpells, sheetSpellQuestions } from './sheetSpellIntake'
import { withSpellAnswers, type SpellAnswer, type SpellChoice } from './spellAnswers'
import { sheetSpell, sheetWithSpells } from './testing'

const ashfall = (changes: Partial<KnownSheetSpell> = {}) =>
  sheetSpell('Ashfall', { source: 'warlock', level: 3, time: '1 a', range: '150 ft', save: 'Dex', duration: 'Conc, 1 min', description: '20-ft rad 40-ft high; 3d6 Fire dmg; save halves', ...changes })
const ashfallInLibrary = (changes: Partial<Spell> = {}): Spell => ({
  id: 'ashfall', name: 'Ashfall', shape: 'cylinder', size: 20, level: 3, castingTime: '1 action', range: '150 ft', save: 'Dex', duration: 'Up to 1 minute', concentration: true, text: 'Ash rains down.', ...changes,
})
const moonbeam = (says: Partial<KnownSheetSpell> = {}) => sheetSpell('Moonbeam', { level: 2, time: '1 a', range: '120 ft', duration: 'Conc, 1 min', description: '5-ft rad of pale light', ...says })
const darkness = (changes: Partial<KnownSheetSpell> = {}) =>
  sheetSpell('Darkness', { source: 'warlock', level: 2, time: '1 a', range: '60 ft', duration: 'Conc, 10 min', description: '15-ft rad of darkness', ...changes })

const libraryJson = (spells: object[]) => JSON.stringify({ schemaVersion: 1, statBlocks: [], spells })
const spellsIn = (json: string): Spell[] => {
  const parsed = parseLibrary(json)
  if (!parsed.ok || parsed.spellErrors.length) throw new Error('Not a Library the app can read')
  return parsed.spells
}

/** A sheet with these spells, imported beside this Library. */
function imported(known: KnownSheetSpell[], { library = [], texts = {}, canPrepare = [], json = libraryJson(library) }: { library?: Spell[]; json?: string; texts?: Record<string, string>; canPrepare?: SheetSpell[] } = {}) {
  const sheet = sheetWithSpells(known, canPrepare)
  const ask = (answered?: SpellAnswer[], of = json) => sheetSpellQuestions({ sheet, texts: new Map(Object.entries(texts)), answered }, spellsIn(of))
  const questions = ask()
  return {
    questions,
    offered: questions.offers.map(({ kind, spell }) => `${kind} ${spell.name}`),
    /** Answers every question with `choose`, then imports the same sheet again. */
    answered(choose: (question: { spell: string; kind: 'new' | 'fillIn' | 'clash' }) => SpellChoice | undefined) {
      const choices = Object.fromEntries([
        ...questions.offers.map(({ id, kind, spell }) => [id, choose({ spell: spell.name, kind })] as const),
        ...questions.clashes.map(({ id, library }) => [id, choose({ spell: library.name, kind: 'clash' })] as const),
      ].filter((pick): pick is [string, SpellChoice] => pick[1] !== undefined))
      const { json: after, answers } = answerSheetSpells(json, questions, choices)
      const remembered = withSpellAnswers(sheet.data, [], answers)
      const version = pcSpells(sheet, spellsIn(after), { spellAnswers: remembered })
      return { json: after, library: spellsIn(after), answers, again: ask(remembered, after), version }
    },
  }
}
const NOTHING = { offers: [], clashes: [], nameOnly: [] }

describe('what importing a sheet asks about its spells (#488)', () => {
  it('offers a spell that neither the Library nor the built-in table has, as its base version', () => {
    const { questions } = imported([ashfall({ name: 'Ash. (R)', time: '1 bns', base: { time: '1 action' } })], { texts: { ashfall: 'Ash rains down. Each creature takes 3d6 fire damage.' } })
    expect(questions.clashes).toEqual([])
    expect(questions.offers).toMatchObject([
      {
        kind: 'new',
        library: null,
        spell: {
          name: 'Ashfall', shape: 'cylinder', size: 20, damageType: 'fire', level: 3, castingTime: '1 action', range: '150 ft', save: 'Dex', duration: 'Up to 1 minute', concentration: true,
          text: 'Ash rains down. Each creature takes 3d6 fire damage.', source: 'Character Sheet \u00B7 Maelis Crane',
        },
      },
    ])
  })

  it('offers one without an area too, with the sheet\u2019s line when there is no full text', () => {
    const { questions } = imported([sheetSpell('Far Ember', { level: 0, time: 'Act', range: 'Touch', duration: 'Instantaneous', description: 'Obj sheds 10-ft rad bright light' })])
    expect(questions.offers.map(({ spell }) => spell)).toEqual([
      { name: 'Far Ember', level: 0, castingTime: '1 action', range: 'Touch', duration: 'Instantaneous', text: 'Obj sheds 10-ft rad bright light', source: 'Character Sheet \u00B7 Maelis Crane' },
    ])
  })

  it('asks nothing about one that says the same as the Library\u2019s, whatever its text', () => {
    expect(imported([ashfall()], { library: [ashfallInLibrary()] }).questions).toEqual(NOTHING)
    expect(imported([ashfall({ time: 'Act', duration: 'Concentration, up to 1 minute' })], { library: [ashfallInLibrary()], texts: { ashfall: 'Another text.' } }).questions).toEqual(NOTHING)
  })

  it('goes by the base version: a feature\u2019s change is no difference', () => {
    expect(imported([ashfall({ range: '300 ft', base: { range: '150 ft' } })], { library: [ashfallInLibrary()] }).questions).toEqual(NOTHING)
  })

  it('offers to fill in the Library\u2019s Spell that is the same but lacks details or a text', () => {
    const bare: Spell = { id: 'ashfall', name: 'Ashfall', shape: 'sphere', size: 15, range: '150 ft', source: 'DM' }
    const { questions } = imported([ashfall()], { library: [bare] })
    expect(questions).toMatchObject({ clashes: [], offers: [{ kind: 'fillIn', library: { id: 'ashfall' }, filled: ['level', 'castingTime', 'save', 'duration', 'concentration', 'text'] }] })
    expect(questions.offers[0].spell).toEqual({
      name: 'Ashfall', shape: 'sphere', size: 15, level: 3, castingTime: '1 action', range: '150 ft', save: 'Dex', duration: 'Up to 1 minute', concentration: true, text: '20-ft rad 40-ft high; 3d6 Fire dmg; save halves', source: 'DM',
    })
  })

  it('offers to tick the concentration of a Library Spell that has it unticked: that says nothing, so it is no difference', () => {
    const row = ashfall()
    for (const concentration of [undefined, false]) {
      const { questions, answered } = imported([row], { library: [ashfallInLibrary({ duration: '1 minute', concentration })] })
      expect(questions).toMatchObject({ clashes: [], offers: [{ kind: 'fillIn', filled: ['concentration'] }] })
      expect(answered(() => 'yes')).toMatchObject({ library: [{ duration: '1 minute', concentration: true }], again: NOTHING })
      const no = answered(() => 'no')
      expect(no.library).toEqual([ashfallInLibrary({ duration: '1 minute', concentration })])
      expect(no.again).toEqual(NOTHING)
      expect(no.version(row)).toMatchObject({ details: { duration: '1 minute', concentration: true }, changed: {} })
    }
    expect(imported([ashfall({ duration: '1 min' })], { library: [ashfallInLibrary()] }).questions).toMatchObject({ offers: [], clashes: [{ differs: ['concentration'] }] })
  })

  it('asks the DM to resolve one that says something else, and nothing more about it', () => {
    const { questions } = imported([ashfall({ range: '90 ft' })], { library: [ashfallInLibrary({ castingTime: undefined, save: 'Con' })], texts: { ashfall: 'Ash falls.' } })
    expect(questions).toMatchObject({ offers: [], clashes: [{ library: { id: 'ashfall', range: '150 ft' }, differs: ['range', 'save'] }] })
    expect(questions.clashes[0].sheet).toEqual({
      name: 'Ashfall', level: 3, castingTime: '1 action', range: '90 ft', save: 'Dex', duration: 'Up to 1 minute', concentration: true, text: 'Ash falls.', source: 'Character Sheet \u00B7 Maelis Crane',
    })
  })

  it('offers to fill in a built-in Spell, which has only its area and duration', () => {
    expect(imported([darkness()]).questions).toMatchObject({
      clashes: [],
      offers: [{ kind: 'fillIn', library: { id: 'srd:darkness', kind: 'srd' }, filled: ['level', 'castingTime', 'range', 'text'], spell: { name: 'Darkness', shape: 'sphere', size: 15, source: 'Character Sheet \u00B7 Maelis Crane' } }],
    })
  })

  it('compares with the Library Spell of its name that says the same, when there are several', () => {
    const library = [ashfallInLibrary({ source: 'PHB', range: '90 ft' }), ashfallInLibrary({ id: 'ashfall-2', source: 'XPHB' })]
    expect(imported([ashfall()], { library }).questions).toEqual(NOTHING)
    expect(imported([ashfall({ range: '60 ft' })], { library }).questions.clashes).toMatchObject([{ library: { id: 'ashfall', range: '90 ft' } }])
  })

  it('asks once about a spell that the PC has from several sources, and compares what it can prepare too', () => {
    const { questions, offered } = imported([ashfall(), ashfall({ source: 'magic initiate', group: 'feat' })], { canPrepare: [sheetSpell('Hollow Bell', { time: '1 bns' }), ashfall({ source: 'wizard' })] })
    expect(offered).toEqual(['new Ashfall', 'new Hollow Bell'])
    expect(questions.offers[0].asks.map(({ source }) => source)).toEqual(['warlock', 'magic initiate', 'wizard'])
  })

  it('goes by another row than a magic item\u2019s, which cuts the spell down', () => {
    const wand = ashfall({ source: 'ember wand', group: 'item', time: '1 bns', save: null, description: '3d6 Fire dmg' })
    expect(imported([wand, ashfall()]).questions.offers).toMatchObject([{ spell: { castingTime: '1 action', save: 'Dex', shape: 'cylinder', text: '20-ft rad 40-ft high; 3d6 Fire dmg; save halves' } }])
    expect(imported([wand, ashfall()], { library: [ashfallInLibrary()] }).questions).toEqual(NOTHING)
    expect(imported([wand]).questions.offers).toMatchObject([{ spell: { castingTime: '1 bonus action' } }])
  })

  it('makes a new Spell of rows that say the same, never of two that differ', () => {
    const touch = sheetSpell('Moth Cloak', { source: 'sorcerer', range: 'Touch' })
    const spellOf = (other: Partial<KnownSheetSpell>) => imported([touch, sheetSpell('Moth Cloak', { source: 'warlock', time: '1 bns', ...other })]).questions.offers[0].spell
    expect(spellOf({ range: 'Touch' })).toMatchObject({ range: 'Touch', castingTime: '1 bonus action' })
    expect(spellOf({ range: 'Self' })).toEqual({ name: 'Moth Cloak', range: 'Touch', source: 'Character Sheet \u00B7 Maelis Crane' })
  })

  it('leaves out a new spell of which the sheet has only the name and level, and says so', () => {
    const sheet = [sheetSpell('Hollow Bell', { level: 1 }), sheetSpell('Hollow Bell', { level: 1, source: 'bard' }), sheetSpell('Far Ember'), sheetSpell('Darkness'), ashfall()]
    const { questions, answered } = imported(sheet)
    expect(questions).toMatchObject({ offers: [{ spell: { name: 'Ashfall' } }], clashes: [], nameOnly: ['Far Ember', 'Hollow Bell'] })
    expect(answered(() => 'yes').again).toEqual({ ...NOTHING, nameOnly: ['Far Ember', 'Hollow Bell'] })
  })
})

describe('answering what an import asks (#488)', () => {
  it('adds the new Spells the DM said yes to, and none else', () => {
    const { library, again, json } = imported([ashfall(), sheetSpell('Hollow Bell', { time: '1 bns' })]).answered(({ spell }) => (spell === 'Ashfall' ? 'yes' : 'no'))
    expect(library).toMatchObject([{ id: 'ashfall', name: 'Ashfall', castingTime: '1 action', source: 'Character Sheet \u00B7 Maelis Crane' }])
    expect(json).not.toContain('Hollow')
    expect(again).toEqual(NOTHING)
  })

  it('changes nothing, not even the file\u2019s layout, when nothing is a yes', () => {
    const json = '{"schemaVersion":1,"statBlocks":[],   "mine": 3}'
    const none = imported([ashfall()], { json }).answered(() => 'no')
    expect(none.json).toBe(json)
    expect(none.again).toEqual(NOTHING)
  })

  it('decides nothing about a question closed without an answer, which is asked again', () => {
    const { json, answers, again } = imported([ashfall(), darkness()]).answered(({ spell }) => (spell === 'Ashfall' ? 'no' : undefined))
    expect(spellsIn(json)).toEqual([])
    expect(answers).toMatchObject([{ key: 'ashfall', answer: 'no' }])
    expect(again.offers.map(({ spell }) => spell.name)).toEqual(['Darkness'])
  })

  it.each([
    ['Darkness', darkness(), { shape: 'sphere', size: 15, duration: 'Up to 10 minutes', concentration: true, texture: { builtIn: 'darkness' }, range: '60 ft' }],
    ['Fog Cloud', sheetSpell('Fog Cloud', { level: 1, time: '1 a', range: '120 ft', duration: 'Conc, 1 h', description: '20-ft+20-ft/SL rad of fog' }), { shape: 'sphere', size: 20, texture: { builtIn: 'smoke' }, range: '120 ft' }],
    ['Moonbeam', moonbeam(), { shape: 'cylinder', size: 5, damageType: 'radiant', duration: 'Up to 1 minute', concentration: true, range: '120 ft' }],
  ])('fills in the built-in %s as a Library Spell that keeps its area and its look', (name, row, kept) => {
    const { library, again, version } = imported([row]).answered(() => 'yes')
    expect(library).toMatchObject([{ id: name.toLowerCase().replace(' ', '-'), name, castingTime: '1 action', ...kept }])
    expect(again).toEqual(NOTHING)
    expect(version(row).spell?.id).toBe(library[0].id)
  })

  it('fills in a Library Spell as it is written, with its area, look, own text and fields the app does not know', () => {
    const own = { id: 'ash', name: 'Ashfall', shape: 'cube', size: 10, range: '150 feet', text: 'Mine.', texture: { default: true }, colour: 'grey' }
    const { json } = imported([ashfall()], { json: libraryJson([own]) }).answered(() => 'yes')
    expect(JSON.parse(json).spells).toEqual([{ ...own, level: 3, castingTime: '1 action', save: 'Dex', duration: 'Up to 1 minute', concentration: true }])
  })

  it('Keep both leaves the Library alone, and what differs is the PC\u2019s own', () => {
    const row = ashfall({ range: '90 ft' })
    const { library, answers, again, version } = imported([row], { library: [ashfallInLibrary({ level: undefined })] }).answered(() => 'keepBoth')
    expect(library).toEqual([ashfallInLibrary({ level: undefined })])
    expect(answers).toMatchObject([{ answer: 'keepBoth', own: ['range'] }])
    expect(version(row)).toMatchObject({ details: { range: '90 ft', level: 3 }, changed: { range: 'this PC' } })
    expect(again).toEqual(NOTHING)
  })

  it('Skip leaves the Library alone, and has its version for the PC too', () => {
    const row = ashfall({ range: '90 ft' })
    const { library, answers, again, version } = imported([row], { library: [ashfallInLibrary()] }).answered(() => 'skip')
    expect(library).toEqual([ashfallInLibrary()])
    expect(answers[0]).not.toHaveProperty('own')
    expect(version(row)).toMatchObject({ details: { range: '150 ft' }, changed: {} })
    expect(again).toEqual(NOTHING)
  })

  it('Replace takes the sheet\u2019s details and leaves the Spell\u2019s id, name, area, look, text and Source', () => {
    const own = { ...ashfallInLibrary({ id: 'ash', name: 'ASHFALL', save: 'Con', source: 'DM' }), texture: { builtIn: 'smoke' }, colour: 'grey' }
    const row = ashfall({ range: '90 ft', save: null, duration: '1 h' })
    const { json, again, version } = imported([row], { json: libraryJson([own]), texts: { ashfall: 'The book\u2019s text.' } }).answered(() => 'replace')
    const { concentration: _gone, ...rest } = own
    expect(JSON.parse(json).spells).toEqual([{ ...rest, range: '90 ft', duration: '1 hour' }])
    expect(again).toEqual(NOTHING)
    expect(version(row).changed).toEqual({})
  })

  it('Replace puts a Library Spell in the place of a built-in one, with its area and its look', () => {
    const { library, again } = imported([darkness({ duration: 'Conc, 1 h' })]).answered(() => 'replace')
    expect(library).toMatchObject([{ id: 'darkness', name: 'Darkness', shape: 'sphere', size: 15, duration: 'Up to 1 hour', texture: { builtIn: 'darkness' }, range: '60 ft', text: '15-ft rad of darkness' }])
    expect(again).toEqual(NOTHING)
    expect(imported([moonbeam({ duration: 'Conc, 10 min' })]).answered(() => 'replace').library).toMatchObject([{ shape: 'cylinder', size: 5, damageType: 'radiant', duration: 'Up to 10 minutes' }])
  })

  it('has one answer for a spell from two sources that say different things: the Library gets the first, the other is that PC\u2019s own', () => {
    const touch = sheetSpell('Moth Cloak', { source: 'sorcerer', time: '1 a', range: 'Touch' })
    const self = sheetSpell('Moth Cloak', { source: 'warlock', time: '1 a', range: 'Self' })
    const { library, again, version } = imported([touch, self]).answered(() => 'yes')
    expect(library).toMatchObject([{ name: 'Moth Cloak', range: 'Touch' }])
    expect(version(touch)).toMatchObject({ details: { range: 'Touch' }, changed: {} })
    expect(version(self)).toMatchObject({ details: { range: 'Self' }, changed: { range: 'this PC' } })
    expect(again).toEqual(NOTHING)
  })

  it('tells apart two rows of one source that say different things, and asks once about two that say the same', () => {
    const library: Spell[] = [{ id: 'cloak', name: 'Moth Cloak', range: 'Touch', castingTime: '1 action', text: 'Moths.' }]
    const row = (range: string) => sheetSpell('Moth Cloak', { source: 'warlock', time: '1 a', range })
    const { questions, answered } = imported([row('Self'), row('60 ft'), row('Self')], { library })
    expect(questions.clashes.map(({ sheet, asks }) => [sheet.range, asks.length])).toEqual([['Self', 1], ['60 ft', 1]])
    const { again, version } = answered(() => 'keepBoth')
    expect([version(row('Self')).details.range, version(row('60 ft')).details.range]).toEqual(['Self', '60 ft'])
    expect(again).toEqual(NOTHING)
  })

  it('Replace by one source\u2019s version leaves another source\u2019s, which said the same as the Library, as the PC\u2019s own', () => {
    const library: Spell[] = [{ id: 'cloak', name: 'Moth Cloak', range: 'Touch', castingTime: '1 action', text: 'Moths.' }]
    const touch = sheetSpell('Moth Cloak', { source: 'sorcerer', time: '1 a', range: 'Touch' })
    const { library: after, again, version } = imported([touch, sheetSpell('Moth Cloak', { source: 'warlock', time: '1 a', range: 'Self' })], { library }).answered(() => 'replace')
    expect(after).toMatchObject([{ range: 'Self' }])
    expect(version(touch)).toMatchObject({ details: { range: 'Touch' }, changed: { range: 'this PC' } })
    expect(again).toEqual(NOTHING)
  })

  it('fills in a Spell from one source and resolves it with another in the same write', () => {
    const library: Spell[] = [{ id: 'cloak', name: 'Moth Cloak', range: 'Touch' }]
    const rows = [sheetSpell('Moth Cloak', { source: 'sorcerer', time: '1 a', range: 'Touch' }), sheetSpell('Moth Cloak', { source: 'warlock', time: '1 bns', range: 'Self' })]
    const { library: after, answers, again } = imported(rows, { library }).answered(({ kind }) => (kind === 'clash' ? 'keepBoth' : 'yes'))
    expect(after).toEqual([{ id: 'cloak', name: 'Moth Cloak', range: 'Touch', castingTime: '1 action' }])
    expect(answers).toMatchObject([{ source: 'sorcerer', answer: 'yes' }, { source: 'warlock', own: ['castingTime', 'range'] }])
    expect(again).toEqual(NOTHING)
  })

  describe('of a spell from two sources, one that could fill in the Library\u2019s and one that replaces it', () => {
    const library: Spell[] = [{ id: 'cloak', name: 'Moth Cloak', range: 'Touch' }]
    const fills = sheetSpell('Moth Cloak', { source: 'sorcerer', time: '1 a', range: 'Touch' })
    const differs = sheetSpell('Moth Cloak', { source: 'warlock', time: '1 bns', range: 'Self' })

    it.each([['no', 'no'], ['no answer', undefined]] as const)('keeps what the first says as the PC\u2019s own after %s to filling in', (_, choice) => {
      const { library: after, again, version } = imported([fills, differs], { library }).answered(({ kind }) => (kind === 'clash' ? 'replace' : choice))
      expect(after).toEqual([{ id: 'cloak', name: 'Moth Cloak', castingTime: '1 bonus action', range: 'Self' }])
      expect(version(fills)).toMatchObject({ details: { castingTime: '1 action', range: 'Touch' }, changed: { castingTime: 'this PC', range: 'this PC' } })
      expect(version(differs)).toMatchObject({ details: { castingTime: '1 bonus action', range: 'Self' }, changed: {} })
      expect(again).toEqual(NOTHING)
    })

    it('keeps it also when the first was answered at an earlier import', () => {
      const first = imported([fills], { library }).answered(() => 'yes')
      const sheet = sheetWithSpells([fills, differs])
      const questions = sheetSpellQuestions({ sheet, texts: new Map(), answered: first.answers }, first.library)
      const { json, answers } = answerSheetSpells(first.json, questions, { [questions.clashes[0].id]: 'replace' })
      const spellAnswers = withSpellAnswers(sheet.data, first.answers, answers)
      expect(pcSpells(sheet, spellsIn(json), { spellAnswers })(fills)).toMatchObject({ details: { range: 'Touch' }, changed: { range: 'this PC' } })
      expect(sheetSpellQuestions({ sheet, texts: new Map(), answered: spellAnswers }, spellsIn(json))).toEqual(NOTHING)
    })
  })

  it('fills in and replaces a Spell beside another of its name and Source, as a file import can leave them', () => {
    const cloak = { name: 'Moth Cloak', range: 'Touch' }
    const library: Spell[] = [{ ...cloak, id: 'dex', save: 'Dex' }, { ...cloak, id: 'con', save: 'Con' }]
    const row = (says: Partial<KnownSheetSpell>) => sheetSpell('Moth Cloak', { time: '1 a', range: 'Touch', ...says })
    expect(imported([row({ save: 'Con' })], { library }).answered(() => 'yes').library).toEqual([library[0], { ...library[1], castingTime: '1 action' }])
    expect(imported([row({ save: 'Con', range: 'Self' })], { library }).answered(() => 'replace').library).toMatchObject([library[0], { id: 'con', range: 'Self' }])
  })

  it('Replace leaves another source\u2019s version as it was when that one now follows another Library Spell of the name', () => {
    const cloak = { name: 'Moth Cloak', level: 2, castingTime: '1 action', range: 'Touch' }
    const library: Spell[] = [{ ...cloak, id: 'dex', save: 'Dex', source: 'PHB' }, { ...cloak, id: 'con', save: 'Con', source: 'XPHB' }]
    const row = (says: Partial<KnownSheetSpell>) => sheetSpell('Moth Cloak', { level: 2, time: '1 a', range: 'Touch', save: 'Dex', ...says })
    const follows = row({ source: 'sorcerer' })
    const { library: after, again, version } = imported([follows, row({ source: 'warlock', time: '1 rea', range: 'Self' })], { library }).answered(() => 'replace')
    expect(after).toMatchObject([{ id: 'dex', castingTime: '1 reaction', range: 'Self' }, { id: 'con' }])
    expect(version(follows)).toMatchObject({ spell: { id: 'con' }, details: { castingTime: '1 action', range: 'Touch', save: 'Dex' }, changed: { save: 'this PC' } })
    expect(again).toEqual(NOTHING)
  })

  it('Replace leaves another source\u2019s version as it was when that one had details of its own, or followed an edit in the Library', () => {
    const library: Spell[] = [{ id: 'cloak', name: 'Moth Cloak', castingTime: '1 action', range: 'Touch', save: 'Dex', text: 'Moths.' }]
    const before = sheetSpell('Moth Cloak', { source: 'sorcerer', time: '1 a', range: '30 ft', save: 'Dex' })
    const first = imported([before], { library }).answered(() => 'keepBoth')
    const edited = libraryJson([{ ...library[0], save: 'Con' }])
    const sheet = sheetWithSpells([before, sheetSpell('Moth Cloak', { source: 'warlock', time: '1 bns', range: 'Touch', save: 'Con' })])
    expect(pcSpells(sheet, spellsIn(edited), { spellAnswers: first.answers })(before).details).toMatchObject({ castingTime: '1 action', range: '30 ft', save: 'Con' })

    const questions = sheetSpellQuestions({ sheet, texts: new Map(), answered: first.answers }, spellsIn(edited))
    const { json, answers } = answerSheetSpells(edited, questions, { [questions.clashes[0].id]: 'replace' })
    const spellAnswers = withSpellAnswers(sheet.data, first.answers, answers)
    expect(spellsIn(json)).toMatchObject([{ castingTime: '1 bonus action', range: 'Touch', save: 'Con' }])
    expect(pcSpells(sheet, spellsIn(json), { spellAnswers })(before)).toMatchObject({ details: { castingTime: '1 action', range: '30 ft', save: 'Con' }, changed: { castingTime: 'this PC', range: 'this PC' } })
    expect(sheetSpellQuestions({ sheet, texts: new Map(), answered: spellAnswers }, spellsIn(json))).toEqual(NOTHING)
  })

  it('makes one Library Spell of a built-in one that it both fills in and replaces', () => {
    const rows = [darkness({ source: 'sorcerer' }), darkness({ source: 'warlock', duration: 'Conc, 1 h' })]
    const { library, again } = imported(rows).answered(({ kind }) => (kind === 'clash' ? 'replace' : 'yes'))
    expect(library).toMatchObject([{ id: 'darkness', range: '60 ft', duration: 'Up to 1 hour', concentration: true }])
    expect(again).toEqual(NOTHING)
  })

  it('asks again only about what the sheet says else than it did, whatever became of the Library', () => {
    const { answers } = imported([ashfall(), darkness()]).answered(() => 'yes')
    const edited = [ashfallInLibrary({ range: '30 ft' }), { ...ashfallInLibrary(), id: 'darkness', name: 'Darkness', castingTime: '1 hour' }]
    const reimported = (...rows: KnownSheetSpell[]) => sheetSpellQuestions({ sheet: sheetWithSpells(rows), texts: new Map(), answered: answers }, edited)
    expect(reimported(ashfall(), darkness())).toEqual(NOTHING)
    expect(reimported(ashfall({ range: '300 ft', base: { range: '150 ft' } }), darkness())).toEqual(NOTHING)
    expect(reimported(ashfall({ range: '120 ft' }), darkness()).clashes).toMatchObject([{ library: { id: 'ashfall' }, differs: ['range'] }])
    expect(reimported(ashfall({ source: 'wizard' })).clashes).toHaveLength(1)
    expect(reimported(ashfall(), darkness({ save: 'Wis' })).clashes).toMatchObject([{ library: { id: 'darkness' } }])
  })

  it('throws, with nothing to write, when a Spell it is about is gone from the Library', () => {
    const { questions } = imported([ashfall({ range: '90 ft' }), darkness()], { library: [ashfallInLibrary()] })
    const choices = { [questions.clashes[0].id]: 'replace', [questions.offers[0].id]: 'yes' } as const
    expect(() => answerSheetSpells(libraryJson([]), questions, choices)).toThrow('No Spell')
  })

  it('takes only a choice that the question has', () => {
    const { questions } = imported([ashfall({ range: '90 ft' }), darkness()], { library: [ashfallInLibrary()] })
    const wrong = { [questions.clashes[0].id]: 'yes', [questions.offers[0].id]: 'replace', constructor: 'yes' } as Record<string, SpellChoice>
    expect(answerSheetSpells(libraryJson([ashfallInLibrary()]), questions, wrong)).toEqual({ json: libraryJson([ashfallInLibrary()]), answers: [] })
  })
})

describe('answers about a Library that changed since it was asked (#488)', () => {
  /** A sheet with these spells, asked about beside `before`, and answered with one choice for all once the Library is `after`. */
  function answeredLate(known: KnownSheetSpell[], { before, after, choose }: { before: object[]; after: object[]; choose: (name: string) => SpellChoice | undefined }) {
    const of = { sheet: sheetWithSpells(known), texts: new Map<string, string>() }
    const questions = sheetSpellQuestions(of, spellsIn(libraryJson(before)))
    const choices = Object.fromEntries([...questions.offers, ...questions.clashes].flatMap(({ id, library, ...q }) => {
      const choice = choose(library?.name ?? (q as { spell: { name: string } }).spell.name)
      return choice ? [[id, choice]] : []
    }))
    const json = libraryJson(after)
    const { json: written, answers, again } = settleSheetSpells(json, of, questions, choices)
    return { untouched: written === json, library: spellsIn(written), answered: answers.map(({ key, answer }) => `${key}: ${answer}`), again }
  }

  it('does what the DM chose, and asks nothing again, when nothing changed that it is about', () => {
    const other = { id: 'bell', name: 'Hollow Bell', range: '5 ft' }
    const { library, answered, again } = answeredLate([ashfall(), moonbeam({ duration: '1 h' })], { before: [], after: [other], choose: (name) => (name === 'Ashfall' ? 'yes' : 'replace') })
    expect(library.map(({ name }) => name)).toEqual(['Hollow Bell', 'Ashfall', 'Moonbeam'])
    expect(answered).toEqual(['ashfall: yes', 'moonbeam: replace'])
    expect(again).toEqual(NOTHING)
  })

  it('leaves a Spell alone that the DM made meanwhile, and asks about that one', () => {
    const made = ashfallInLibrary({ range: '30 ft' })
    const { untouched, answered, again } = answeredLate([ashfall()], { before: [], after: [made], choose: () => 'yes' })
    expect([untouched, answered]).toEqual([true, []])
    expect(again).toMatchObject({ offers: [], clashes: [{ library: { range: '30 ft' }, differs: ['range'] }] })
  })

  it('never replaces or fills in what the DM edited meanwhile, but does the rest', () => {
    const edited = ashfallInLibrary({ save: 'Wis' })
    const { library, answered, again } = answeredLate([ashfall({ range: '90 ft' }), sheetSpell('Hollow Bell', { time: '1 bns' })], {
      before: [ashfallInLibrary()], after: [edited], choose: (name) => (name === 'Ashfall' ? 'replace' : 'yes'),
    })
    expect(library).toMatchObject([edited, { name: 'Hollow Bell' }])
    expect(answered).toEqual(['hollow bell: yes'])
    expect(again).toMatchObject({ offers: [], clashes: [{ library: { save: 'Wis' }, differs: ['range', 'save'] }] })

    const bare = { id: 'ashfall', name: 'Ashfall', range: '150 ft' }
    const filledIn = answeredLate([ashfall()], { before: [bare], after: [{ ...bare, text: 'Mine.' }], choose: () => 'yes' })
    expect(filledIn.untouched).toBe(true)
    expect(filledIn.again).toMatchObject({ clashes: [], offers: [{ kind: 'fillIn', spell: { text: 'Mine.' } }] })
  })

  it('offers a Spell that was deleted meanwhile as a new one', () => {
    const { untouched, again } = answeredLate([ashfall({ range: '90 ft' })], { before: [ashfallInLibrary()], after: [], choose: () => 'replace' })
    expect(untouched).toBe(true)
    expect(again).toMatchObject({ clashes: [], offers: [{ kind: 'new', spell: { range: '90 ft' } }] })
  })

  it('asks nothing again about one that now says the same, nor about one the DM gave no answer', () => {
    expect(answeredLate([ashfall()], { before: [], after: [ashfallInLibrary()], choose: () => 'yes' })).toMatchObject({ untouched: true, answered: [], again: NOTHING })
    expect(answeredLate([ashfall()], { before: [], after: [ashfallInLibrary({ range: '30 ft' })], choose: () => undefined })).toMatchObject({ untouched: true, answered: [], again: NOTHING })
  })
})

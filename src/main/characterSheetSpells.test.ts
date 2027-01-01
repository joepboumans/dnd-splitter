// What the tooltips of a sheet's spell rows say beside the rows (#488). All spells and features here are invented.
import { describe, expect, it } from 'vitest'
import { fullSpellName } from '../core/characterSheet'
import { characterSheetPdf, DRUID_2024, mathsLetters, spellRows, spellRowTooltips, spellTooltip, stringifiedSpells, type SheetPdfOptions, type SpellRowDetails, type SpellRowFixture, WARLOCK_2014 } from './characterSheetFixtures'
import { readCharacterSheet } from './characterSheetReader'

/** A sheet with only these spell rows, and no memory of where they come from. */
const onlySpells = (...rows: SpellRowFixture[]): SheetPdfOptions => ({
  omit: [/^P\d+\.SS/],
  fields: { 'CurrentSpells.Stringified': stringifiedSpells('{}'), ...spellRows('P4.SSfront', rows) },
  tooltips: spellRowTooltips('P4.SSfront', rows),
})
const readSpells = async (...rows: SpellRowFixture[]) => {
  const { data, unreadFields } = await readCharacterSheet(await characterSheetPdf(onlySpells(...rows)))
  expect(unreadFields).toEqual([])
  return data.spells.known
}

describe('readCharacterSheet: a spell\u2019s full name (#488)', () => {
  const tooltip = (name: string) => spellTooltip({ name, level: 'Evocation cantrip (0-level)', time: '1 action', range: '120 ft', duration: 'Instantaneous', text: 'A lance of cinders.' })
  const fullName = async (...row: SpellRowFixture) => fullSpellName((await readSpells(row))[0])

  it.each<[string, SpellRowFixture, string]>([
    ['the name\u2019s tooltip, which has its accents', ['Syl. Viper', 'sylune\'s viper##', { fullName: 'Sylun\u00E9\u2019s Viper' }], 'Sylun\u00E9\u2019s Viper'],
    ['the name\u2019s tooltip, where the sheet prints another name', ['Arcane Claw', 'morvane\'s claw##', { fullName: 'Morvane\'s Claw' }], 'Morvane\'s Claw'],
    ['the description\u2019s tooltip', ['Mor. Claw', 'morvanes claw##', { tooltip: tooltip('Morvane\'s Claw') }], 'Morvane\'s Claw'],
    ['the description\u2019s tooltip, where the player typed a short name', ['Cin. Lance', 'cin lance##', { tooltip: tooltip('Cinder Lance') }], 'Cinder Lance'],
    ['the description\u2019s tooltip, where only that has its accents', ['Sylunes Viper', 'sylunes viper##', { tooltip: tooltip('Sylun\u00E9\u2019s Viper') }], 'Sylun\u00E9\u2019s Viper'],
    ['the description\u2019s tooltip, where the short name is only its start', ['Call Ash Imp', 'call ash imp##', { tooltip: tooltip('Call Ash Imps') }], 'Call Ash Imps'],
    ['the printed name, when a tooltip only has more behind it', ['Cinder Lance', 'cinder lance##', { tooltip: tooltip('Cinder Lance (Invented Book 12)') }], 'Cinder Lance'],
    ['a tooltip in maths letters', ['Cin. Lance', 'cinder lance##', { fullName: mathsLetters('Cinder Lance') }], 'Cinder Lance'],
    ['a tooltip in italic maths letters', ['Ash. Whisper', 'ash whisper##', { tooltip: tooltip(mathsLetters('Ash Whisper', 'italic')) }], 'Ash Whisper'],
    ['the printed name, when the key says the same', ['Blink of an Eye (R)', 'blink of an eye##'], 'Blink of an Eye'],
    ['the key, when nothing else has it in full', ['Prot. from Evil/Good', 'protection from evil and good##'], 'Protection from Evil and Good'],
    ['the key without the ending of a playtest version', ['Arc. Weapon', 'arcane weapon-uaa3##'], 'Arcane Weapon'],
    ['the key without its other endings', ['Moon. Ward', 'moonlit ward-ua_frnw##'], 'Moonlit Ward'],
    ['a key whose hyphens are its own', ['A-D Horrid Wilting', 'abi-dalzim\'s horrid wilting##'], 'Abi-Dalzim\'s Horrid Wilting'],
    ['the spell, for a row a feature renamed', ['Cinder Lance (7th level)', 'cinder lance##'], 'Cinder Lance'],
    ['what the player typed', ['zap', 'zap##'], 'zap'],
    ['the printed name, when a tooltip has it in capitals', ['Cinder Lance', 'cinder lance##', { tooltip: tooltip('CINDER LANCE') }], 'Cinder Lance'],
    ['a tooltip in capitals, in title case', ['Syl. Viper', 'syl viper##', { tooltip: tooltip('SYLUN\u00C9\u2019S VIPER OF ASH') }], 'Sylun\u00E9\u2019s Viper of Ash'],
  ])('comes from %s', async (_, row, name) => {
    expect(await fullName(...row)).toBe(name)
  })

  it('never comes from a tooltip that is about something else', async () => {
    expect(await fullName('Cinder Lance', 'cinder lance##', { fullName: 'Type a spell name here.', tooltip: 'Right-click for more.' })).toBe('Cinder Lance')
  })
})

describe('readCharacterSheet: the spell rows of a 2024 sheet (#488)', () => {
  it('takes the mark for a target the caster must see off the name, and keeps the one for a ritual', async () => {
    const spells = await readSpells(['Ashen Gaze \u25C9', 'ashen gaze##'], ['Far Ember \u25C9 \u00AE', 'far ember##'])
    expect(spells.map((spell) => spell.name)).toEqual(['Ashen Gaze', 'Far Ember (R)'])
    expect(spells.map(fullSpellName)).toEqual(['Ashen Gaze', 'Far Ember'])
  })

  it('reads a name in maths letters', async () => {
    expect((await readSpells([mathsLetters('Ashen Gaze', 'italic'), 'ashen gaze##']))[0].name).toBe('Ashen Gaze')
  })

  it('leaves out the rows that explain the spell above them', async () => {
    const spells = await readSpells(
      ['Muddled Mind', 'muddled mind##', { time: 'Act', range: '90 ft' }],
      ['1: Wanders', 'muddled mind-1-d10 roll##', { range: 'Each 10 ft' }],
      ['2-6: Nothing', 'muddled mind-2-6##'],
      ['Claw', 'morvane\'s claw-2-grasping claw##'],
      ['Abi\'s Wilting', 'abi-dalzim\'s wilting##'],
    )
    expect(spells.map((spell) => spell.name)).toEqual(['Muddled Mind', 'Abi\'s Wilting'])
  })

  it('leaves the ending of a playtest version out of the name of a spell that is only in its memory', async () => {
    const memory = stringifiedSpells('{wizard:{name:"Wizard", level:3, typeSp:"known", selectSp:["cinder lance-uass"]}}')
    const { data } = await readCharacterSheet(await characterSheetPdf({ omit: [/^P\d+\.SS/], fields: { 'CurrentSpells.Stringified': memory } }))
    expect(data.spells.known).toMatchObject([{ name: 'Cinder Lance', key: 'cinder lance-uass' }])
  })
})

describe('readCharacterSheet: where a spell row comes from (#488)', () => {
  const memory = (sources: string) => ({ 'CurrentSpells.Stringified': stringifiedSpells(sources) })
  const rows = (...rows: SpellRowFixture[]): SheetPdfOptions => ({
    omit: [/^P\d+\.SS/],
    fields: {
      ...memory('{sorcerer:{name:"Sorcerer", level:3, typeSp:"known", selectSp:["moth cloak", "far ember"]}, "magic initiate":{name:"Magic Initiate", typeSp:"feat", selectSp:["moth cloak"]}, monk:{name:"Monk", level:3, typeSp:"list", known:{prepared:true, spells:"list"}}}'),
      ...spellRows('P4.SSfront', rows),
    },
  })
  const sources = async (options: SheetPdfOptions) => {
    const { known, canPrepare } = (await readCharacterSheet(await characterSheetPdf(options))).data.spells
    return [...known, ...canPrepare].map(({ name, source }) => [name, source])
  }

  it('keeps the source of each row, so the same spell of two sources can be told apart', async () => {
    expect(await sources(rows(['Moth Cloak', 'moth cloak####sorcerer'], ['Moth Cloak', 'moth cloak##oncelr##magic initiate'], ['Far Ember', 'far ember####sorcerer##isduplicate'], ['Ember Step', 'ember step##checkbox##monk']))).toEqual([
      ['Moth Cloak', 'sorcerer'],
      ['Moth Cloak', 'magic initiate'],
      ['Far Ember', 'sorcerer'],
      ['Ember Step', 'monk'],
    ])
  })

  it('finds the source of a row that does not say it, and of a spell that is only in the sheet\u2019s memory', async () => {
    expect(await sources(rows(['Far Ember', 'far ember##']))).toEqual([['Far Ember', 'sorcerer'], ['Moth Cloak', 'sorcerer'], ['Moth Cloak', 'magic initiate']])
  })

  it('has none for a spell of which the sheet does not say', async () => {
    expect((await readSpells(['Far Ember', 'far ember##']))[0]).not.toHaveProperty('source')
  })
})

describe('readCharacterSheet: the spell before a feature changed its row (#488)', () => {
  const book = { name: 'Cinder Lance', level: 'Evocation cantrip (0-level)', time: '1 action', range: '120 ft', duration: 'Instantaneous', text: 'You throw a lance of cinders.' }
  const row = { time: '1 a', range: '120 ft', duration: 'Instantaneous', description: '1 crea takes 1d10 Fire dmg' }
  const read = async (changed: SpellRowDetails, told: Partial<typeof book> = {}) => (await readSpells(['Cinder Lance', 'cinder lance##', { ...row, tooltip: spellTooltip({ ...book, ...told }), ...changed }]))[0]

  it('is kept in the tooltip\u2019s words, only where the row says something else', async () => {
    const spell = await read({ time: '1 bns', range: '300 ft' })
    expect(spell).toMatchObject({ time: '1 bns', range: '300 ft', duration: 'Instantaneous' })
    expect(spell.base).toEqual({ time: '1 action', range: '120 ft' })
  })

  it('has the detail a row leaves blank', async () => {
    expect((await read({ duration: '' })).base).toEqual({ duration: 'Instantaneous' })
  })

  it.each<[string, SpellRowDetails, Partial<typeof book>]>([
    ['1 a, 120 ft', {}, {}],
    ['1 bns, S:15-ft cone, Conc, 1 min', { time: '1 bns', range: 'S:15-ft cone', duration: 'Conc, 1 min' }, { time: '1 bonus action', range: 'Self (15-ft cone)', duration: 'Concentration, up to 1 minute' }],
    ['1 rea, S:10-ft rad, 8 h (D)', { time: '1 rea', range: 'S:10-ft rad', duration: '8 h (D)' }, { time: '1 reaction, which you take when you are hit, or fall', range: 'Self (10-ft radius)', duration: '8 hours (dismiss as 1 action)' }],
    ['Conc, 1 min (D)', { duration: 'Conc, 1 min (D)' }, { duration: 'Concentration, up to 1 minute (dismiss as 1 action)' }],
    ['Bns', { time: 'Bns' }, { time: 'Bonus Action, which you take immediately after hitting a creature' }],
    ['Act, Touch, Till dispelled', { time: 'Act', range: 'Touch', duration: 'Till dispelled' }, { time: 'Action', range: 'Touch', duration: 'Until dispelled' }],
    ['React, 1,000 ft, 7 day', { time: 'React', range: '1,000 ft', duration: '7 day' }, { time: 'Reaction', range: '1,000 ft', duration: '7 day' }],
    ['10 min, 5 miles, Instant.', { time: '10 min', range: '5 miles', duration: 'Instant.' }, { time: '10 minutes or Ritual', range: '5 miles', duration: 'Instantaneous' }],
    ['1 a, 36 m, Conc*, 1 h, on a metric sheet', { range: '36 m', duration: 'Conc*, 1 h' }, { duration: 'Concentration, up to 1 hour' }],
    ['1.5 km, on a metric sheet', { range: '1.5 km' }, { range: '1 mile' }],
    ['S:4.5m con, on a metric sheet', { range: 'S:4.5m\u2009con' }, { range: 'Self (15-ft cone)' }],
    ['Act/8h, Self, Conc, 1 h', { time: 'Act/8h', range: 'Self', duration: 'Conc, 1 h' }, { time: 'Action (Bloom) or 8 hour (Harvest)', range: 'Self', duration: 'Concentration, up to 1 hour' }],
  ])('has nothing when the row says the same in short: %s', async (_, short, told) => {
    expect(await read(short, told)).not.toHaveProperty('base')
  })

  it('has the duration of a spell that no longer takes concentration', async () => {
    expect((await read({ duration: '1 min' }, { duration: 'Concentration, up to 1 minute' })).base).toEqual({ duration: 'Concentration, up to 1 minute' })
  })

  it('has a detail whose row says it in words the app does not know', async () => {
    expect((await read({ duration: '\u00BD druid lvl h' }, { duration: '1 hour' })).base).toEqual({ duration: '1 hour' })
  })

  it.each([
    ['Evocation cantrip (0-level)', 0],
    ['Cantrip (0-level)', 0],
    ['1st-level evocation', 1],
    ['3rd-level divination (ritual)', 3],
    ['evocation Cantrip (0-level)', 0],
    ['Level 9 evocation', 9],
  ])('tells the level of a row that stands under none: %s', async (level, number) => {
    const spell = await read({}, { level })
    expect(spell.level).toBe(number)
    expect(spell).not.toHaveProperty('base')
  })

  it('has the spell\u2019s own level when the row stands under another', async () => {
    const [spell] = await readSpells(['', 'setdivider##7##0'], ['Cinder Lance (7th level)', 'cinder lance##', { ...row, tooltip: spellTooltip({ ...book, level: '3rd-level evocation' }) }])
    expect(spell).toMatchObject({ level: 7, base: { level: 3 } })
  })
})

describe('readCharacterSheet: the features that changed a spell\u2019s row (#488)', () => {
  const read = async (changes: [feature: string, words: string][], row: SpellRowDetails = {}, heading?: (text: string) => string) => {
    const tooltip = spellTooltip({ name: 'Cinder Lance', level: 'Evocation cantrip (0-level)', time: '1 action', range: '120 ft', duration: 'Instantaneous', text: 'You throw a lance.\rChanges by the DM are fine.', changes }, heading)
    return (await readSpells(['Cinder Lance', 'cinder lance##', { time: '1 a', range: '300 ft', duration: 'Instantaneous', tooltip, ...row }]))[0].changedBy
  }

  it('are named as the sheet has them, with the changed details their words speak of', async () => {
    const searing: [string, string] = ['Warlock: Searing Lance', 'I add my Charisma modifier to the damage, and can use it as often as an action allows.']
    expect(await read([['Warlock: Long Lance', 'My Cinder Lance has a range of 300 ft.'], searing])).toEqual([
      { feature: 'Warlock: Long Lance', details: ['range'] },
      { feature: 'Warlock: Searing Lance', details: [] },
    ])
  })

  it.each<[string, string, SpellRowDetails, string[]]>([
    ['a casting time', 'I can cast it as a bonus action.', { time: '1 bns' }, ['time']],
    ['a ritual\u2019s time', 'I can only cast it as a ritual, which takes 10 minutes longer.', { time: '10 min' }, ['time']],
    ['a duration', 'It needs no concentration, but then lasts shorter.', { duration: '1m | Conc, 1h' }, ['duration']],
    ['a range that is now the caster', 'I can cast it on myself without a spell slot.', { range: 'Self' }, ['range']],
    ['several', 'Its range and duration are doubled.', { duration: '2 h' }, ['range', 'duration']],
    ['none, when it does not say what it does', 'See page 12.', {}, []],
  ])('speak of %s', async (_, words, row, details) => {
    expect(await read([['Moth Pact', words]], row)).toEqual([{ feature: 'Moth Pact', details }])
  })

  it('are read from headings in maths letters, and once when one is there twice', async () => {
    expect(await read([['Moth Pact', 'Its range grows.'], ['Moth Pact', 'It burns.']], {}, mathsLetters)).toEqual([{ feature: 'Moth Pact', details: ['range'] }])
  })

  it('are not what the sheet remarks by itself, and its words are no feature\u2019s', async () => {
    const changes: [string, string][] = [['Magic Item', 'It needs no components.'], ['Moth Pact', 'It burns.'], ['Innate Spellcasting', 'Its range and casting time stay as they are.']]
    expect(await read(changes, { time: '1 bns' })).toEqual([{ feature: 'Moth Pact', details: [] }])
  })

  it('are none on a spell nothing changed', async () => {
    expect(await read([])).toBeUndefined()
  })
})

describe('readCharacterSheet: the full rules text of a spell (#488)', () => {
  const described = (text: string, changes: [string, string][] = []) =>
    spellTooltip({ name: 'Cinder Lance', level: '1st-level evocation', time: '1 action', range: '120 ft', duration: 'Instantaneous', text, changes })
  const read = async (options: SheetPdfOptions) => (await readCharacterSheet(await characterSheetPdf(options))).spellTexts

  it('comes beside the sheet, by the spell\u2019s key, without what features changed', async () => {
    const text = 'You throw a lance of cinders.\rAt Higher Levels. \u00BD more for each slot level.'
    const texts = await read(onlySpells(['Cinder Lance', 'cinder lance##', { tooltip: described(text, [['Moth Pact', 'Its range grows.']]) }], ['Far Ember', 'far ember##']))
    expect([...texts]).toEqual([['cinder lance', 'You throw a lance of cinders.\nAt Higher Levels. \u00BD more for each slot level.']])
  })

  it('is no part of the sheet itself, which the Project keeps', async () => {
    const { spellTexts, ...sheet } = await readCharacterSheet(await characterSheetPdf(onlySpells(['Cinder Lance', 'cinder lance##', { tooltip: described('You throw a lance of cinders.') }])))
    expect(spellTexts.size).toBe(1)
    expect(JSON.stringify(sheet)).not.toContain('You throw')
  })

  it('is that of a class before that of a magic item, which may have its own', async () => {
    const rows: SpellRowFixture[] = [
      ['Cinder Lance', 'cinder lance##atwill##ember wand', { tooltip: described('The wand throws a small lance.') }],
      ['Cinder Lance', 'cinder lance##checkbox##wizard', { tooltip: described('You throw a lance of cinders.') }],
      ['Far Ember', 'far ember##atwill##ember wand', { tooltip: described('The wand glows.') }],
    ]
    const { fields, ...options } = onlySpells(...rows)
    const memory = stringifiedSpells('{"ember wand":{name:"Ember Wand", typeSp:"item"}, wizard:{name:"Wizard", level:3, typeSp:"known"}}')
    expect(Object.fromEntries(await read({ ...options, fields: { ...fields, 'CurrentSpells.Stringified': memory } }))).toEqual({ 'cinder lance': 'You throw a lance of cinders.', 'far ember': 'The wand glows.' })
  })

  it('is not there for a sheet without such tooltips', async () => {
    expect((await read({})).size).toBe(0)
  })
})

describe('readCharacterSheet: whole sheets with tooltips on their spells (#488)', () => {
  const read = async (options: SheetPdfOptions) => {
    const { data, unreadFields, spellTexts } = await readCharacterSheet(await characterSheetPdf(options))
    expect(unreadFields).toEqual([])
    const { known, canPrepare } = data.spells
    return { spellTexts, spells: [...known, ...canPrepare].map((spell) => [fullSpellName(spell), spell.source, spell.level, spell.base, spell.changedBy]) }
  }

  it('reads one of 2014', async () => {
    const { spells, spellTexts } = await read(WARLOCK_2014)
    expect(spells).toEqual([
      // What changed the range is not named; what is named changed only the description.
      ['Cinder Lance', 'warlock', 0, { range: '120 ft' }, [{ feature: 'Warlock: Searing Lance', details: [] }]],
      ['Moth Cloak', 'warlock', 1, { range: 'Touch' }, [{ feature: 'Warlock: Cloak of Moths', details: ['range'] }]],
      ['Ashfall', 'warlock', 3, undefined, undefined],
      ['Veskar\u00EDn\u2019s Grasping Hollow', 'warlock', 3, undefined, undefined],
      ['Hollow Bell', 'warlock', 3, undefined, undefined],
      ['grandmother\'s curse', 'warlock', 3, undefined, undefined],
      ['Moth Cloak', 'magic initiate', 1, undefined, undefined],
      ['Ashfall', 'ember wand', 3, { time: '1 action' }, [{ feature: 'Ember Wand', details: ['time'] }]],
    ])
    expect([...spellTexts.keys()]).toEqual(['ashfall', 'cinder lance', 'moth cloak', 'veskarin\'s grasping hollow', 'hollow bell-uaa3'])
  })

  it('reads one of 2024', async () => {
    const { spells, spellTexts } = await read(DRUID_2024)
    expect(spells).toEqual([
      ['Cinder Lance', 'druid', 0, { range: '120 ft' }, [{ feature: 'Druid: Far-Flung Cantrips', details: ['range'] }]],
      ['Muddled Mind', 'druid', 3, undefined, undefined],
      ['Call Hedge Sprite', 'druid', 1, { time: '1 hour or Ritual', duration: 'Instantaneous' }, [{ feature: 'Druid: Hedge Friend', details: ['time', 'duration'] }]],
      ['Thorn Parry', 'druid', 1, undefined, undefined],
    ])
    expect(spellTexts.get('thorn parry')).toBe('Thorns lash out at whoever hits you.')
  })
})

describe('readCharacterSheet: odd and hostile tooltips on a spell\u2019s row (#488)', () => {
  const good = { name: 'Cinder Lance', level: 'Evocation cantrip (0-level)', time: '1 action', range: '120 ft', duration: 'Instantaneous', text: 'You throw a lance.' }
  const read = async (tooltip: string, fullName?: string) => {
    const { data, spellTexts } = await readCharacterSheet(await characterSheetPdf(onlySpells(['Cinder Lance', 'cinder lance##', { time: '1 a', range: '300 ft', duration: 'Instantaneous', tooltip, fullName }])))
    return { spell: data.spells.known[0], spellTexts }
  }
  const asTheRowSays = { name: 'Cinder Lance', level: null, key: 'cinder lance', group: 'known', time: '1 a', range: '300 ft', save: null, duration: 'Instantaneous', description: null }

  it.each([
    ['other words', 'Right-click for a list of spells. Range: see the book.'],
    ['a heading and nothing else', 'Casting Time: 1 action'],
    ['headings in another order', 'Duration: 1 hour\rRange: 60 ft\rCasting Time: 1 action'],
    ['far too much', spellTooltip({ ...good, text: 'ash '.repeat(10_000) })],
    ['only line breaks', '\r'.repeat(5_000)],
  ])('reads the row as it is beside a tooltip of %s', async (_, tooltip) => {
    const { spell, spellTexts } = await read(tooltip)
    expect(spell).toEqual(asTheRowSays)
    expect(spellTexts.size).toBe(0)
  })

  it('leaves out what is blank or too long to be a detail, and reads the rest', async () => {
    const { spell } = await read(spellTooltip({ ...good, level: 'no school at all', time: '\u2014', duration: 'an hour '.repeat(40) }))
    expect(spell).toEqual({ ...asTheRowSays, base: { range: '120 ft' } })
  })

  it('reads headings without colons, on one line, and with other spaces and marks', async () => {
    expect((await read('Cinder Lance\nEvocation cantrip\n\u2022 Casting\u00A0Time\t1 action\n\u2022 Range  120 ft\n\u2022 Duration Instantaneous\nYou throw a lance.')).spell).toMatchObject({ level: 0, base: { range: '120 ft' } })
    expect((await read('Cinder Lance\r\nEvocation cantrip\r\nCasting Time: 1 action; Range: 120 ft; Components: V; Duration: Instantaneous\r\nYou throw a lance.')).spell).toMatchObject({ level: 0, base: { range: '120 ft' } })
  })

  it('takes a range or duration named in the rules text for no heading', async () => {
    const { spell, spellTexts } = await read(spellTooltip({ ...good, text: 'Range is halved underwater.\rDuration: see above.' }))
    expect(spell.base).toEqual({ range: '120 ft' })
    expect(spellTexts.get('cinder lance')).toBe('Range is halved underwater.\nDuration: see above.')
  })

  it('takes features with odd names as plain names, and leaves out those without one', async () => {
    const { spell } = await read(spellTooltip({ ...good, changes: [['__proto__', 'Its range grows.'], ['Moth Pact', 'It burns.'], ['', 'Its range shrinks.'], ['x'.repeat(300), 'Its range is gone.']] }))
    expect(spell.changedBy).toEqual([{ feature: '__proto__', details: ['range'] }, { feature: 'Moth Pact', details: [] }])
  })

  it('is done soon with a row made to take long beside its tooltip', async () => {
    const long = ' '.repeat(60_000)
    const bytes = await characterSheetPdf(onlySpells(['Cinder Lance', 'cinder lance##', { time: `1${long}a`, range: `S:${long}1`, duration: `1 min${long}(D`, tooltip: spellTooltip(good) }]))
    const start = performance.now()
    const { data } = await readCharacterSheet(bytes)
    expect(performance.now() - start).toBeLessThan(3_000)
    expect(data.spells.known[0].base).toEqual({ time: '1 action', range: '120 ft', duration: 'Instantaneous' })
  })

  it('is done soon with tooltips made to take long', async () => {
    const rows = [' ', '\r', ' \r', ':', ' ;', '\u2022', 'changes by ', '\rChanges by x', 'range ', 'a '].map((filler): SpellRowFixture => {
      const long = filler.repeat(Math.floor(9_000 / filler.length))
      return ['Cinder Lance', 'cinder lance##', { tooltip: `Cinder Lance${long}\rCasting Time: 1 action${long}\rRange: 1 ft\rCHANGES BY FEATURES\rx`, fullName: long }]
    })
    const bytes = await characterSheetPdf(onlySpells(...rows))
    const start = performance.now()
    await readCharacterSheet(bytes)
    expect(performance.now() - start).toBeLessThan(3_000)
  })
})

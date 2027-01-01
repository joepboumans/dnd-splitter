// Test fixtures: PDFs with More Purple More Better's field names, for unit and e2e tests. The characters are invented.
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName } from 'pdf-lib'

export interface SheetPdfOptions {
  /** Added to the default character's fields, or replacing them. `true` and `false` make checkboxes. */
  fields?: Record<string, string | boolean>
  /** Default fields to leave out: exact names, or a pattern. */
  omit?: (string | RegExp)[]
  /** Tooltips (`TU`), by field name; added to the default character's, or replacing them. */
  tooltips?: Record<string, string>
  /** The document info that marks an MPMB sheet; null leaves it out. */
  info?: Record<string, string> | null
}

export const SHEET_INFO = {
  Title: "MorePurpleMoreBetter's Character Record Sheet",
  SheetVersion: '13.2.3',
  SheetVersionBuild: '241220',
  SheetType: 'Printer Friendly - Letter',
}

const SKILL_NAMES =
  'Acrobatics (Dex)\r\rAnimal Handling (Wis)\r\rArcana (Int)\r\rAthletics (Str)\r\rDeception (Cha)\r\rHistory (Int)\r\r' +
  'Insight (Wis)\r\rIntimidation (Cha)\r\rInvestigation (Int)\r\rMedicine (Wis)\r\rNature (Int)\r\rPerception (Wis)\r\r' +
  'Performance (Cha)\r\rPersuasion (Cha)\r\rReligion (Int)\r\rSleight of Hand (Dex)\r\rStealth (Dex)\r\rSurvival (Wis)\r\r'

/** `CurrentSpells.Stringified` as the sheet writes it: the spell sources, then the sheet's own settings. */
export function stringifiedSpells(sources: string): string {
  return `(${sources})##########({incl:["cleric"], excl:[], glossary:false})`
}

/** What a spell row says besides its name; left out is blank. */
export interface SpellRowDetails {
  time?: string
  save?: string
  range?: string
  duration?: string
  description?: string
  /** The tooltip of its name, which the sheet has when it prints another name than the full one. */
  fullName?: string
  /** The tooltip of its description (`spellTooltip`). */
  tooltip?: string
}

/** The cells of a spell row beside its name, with what the sheet prints above them. */
const SPELL_CAPTIONS = { time: 'TIME', save: 'SAVE', range: 'RANGE', components: 'COMP', duration: 'DURATION', description: 'DESCRIPTION' }

export type SpellRowFixture = [name: string, remember: string, details?: SpellRowDetails]

/** A page of spell rows: each `[name, remember, details]`, where `remember` is the sheet's own note on what the row is. */
export function spellRows(page: string, rows: SpellRowFixture[]): Record<string, string> {
  return Object.fromEntries(
    rows.flatMap(([name, remember, { fullName: _, tooltip: __, ...details } = {}], row) => {
      const cells: Record<string, string | undefined> = remember.includes('setcaptions') ? SPELL_CAPTIONS : { ...details }
      return [
        [`${page}.spells.name.${row}`, name],
        [`${page}.spells.remember.${row}`, remember],
        ...Object.keys(SPELL_CAPTIONS).map((cell) => [`${page}.spells.${cell}.${row}`, cells[cell] ?? '']),
      ]
    }),
  )
}

/** The tooltips of the same rows. */
export function spellRowTooltips(page: string, rows: SpellRowFixture[]): Record<string, string> {
  return Object.fromEntries(
    rows.flatMap(([, , { fullName, tooltip } = {}], row) => [
      ...(fullName === undefined ? [] : [[`${page}.spells.name.${row}`, fullName]]),
      ...(tooltip === undefined ? [] : [[`${page}.spells.description.${row}`, tooltip]]),
    ]),
  )
}

/** The letters of Unicode's maths letters that the sheet writes in: where its capitals start, and its small letters. */
const MATHS_LETTERS = { bold: [0x1d400, 0x1d41a], italic: [0x1d434, 0x1d44e], 'bold italic': [0x1d468, 0x1d482] } as const

/** Letters as the sheet's setting for it writes names and headings: in the bold, italic or both of Unicode's maths letters. */
export function mathsLetters(text: string, style: keyof typeof MATHS_LETTERS = 'bold'): string {
  const [upper, lower] = MATHS_LETTERS[style]
  // Unicode has the italic h elsewhere.
  return text.replace(/[A-Za-z]/g, (l) => (style === 'italic' && l === 'h' ? '\u210E' : String.fromCodePoint(l <= 'Z' ? upper + l.charCodeAt(0) - 65 : lower + l.charCodeAt(0) - 97)))
}

/** What the sheet remarks among the changes by itself, without naming a feature. */
const REMARKS = ['Magic Item', 'Innate Spellcasting']

/**
 * The tooltip of a spell's description: the spell before any feature changed it, and then the features that did. Laid out as
 * the sheet of both editions does it, by its public source: the name and its level on one line, a detail on each line after it, the
 * paragraphs of the text indented, and the words under a feature's heading behind a dot.
 */
export function spellTooltip(
  { name, level, time, range, duration, text, changes = [] }: {
    name: string
    /** Its level and school: "1st-level evocation (ritual)" and "Evocation cantrip (0-level)" in 2014, "Level 1 evocation" and "evocation Cantrip (0-level)" in 2024. */
    level: string
    /** "1 action" and "1 bonus action" in 2014, "Action" and "Bonus Action" in 2024, where "or Ritual" may follow. */
    time: string
    range: string
    /** In full, and "(dismiss as 1 action)" for a row's "(D)". */
    duration: string
    /** The full rules text, its paragraphs on lines of their own. */
    text: string
    changes?: [feature: string, words: string][]
  },
  letters: (text: string, style: 'bold' | 'bold italic') => string = (text) => text,
): string {
  return [
    `${letters(name, 'bold')} \u2014 ${level}`,
    `  Casting Time:  ${time}`,
    `  Range:  ${range}`,
    '  Components:  V,S',
    `  Duration:  ${duration}`,
    '',
    text.replace(/\r(?=\S)/g, '\r   '),
    ...(changes.length ? ['', '> > CHANGES BY FEATURES < <', 'The above original has been changed as follows:'] : []),
    ...changes.flatMap(([feature, words]) => ['', letters(REMARKS.includes(feature) ? feature : `Changes by ${feature}`, 'bold italic'), ` \u2022 ${words}`]),
  ].join('\r')
}

/** Brannor Vale, an invented level 6 cleric on a 2014 printer-friendly sheet. */
export const CLERIC_FIELDS: Record<string, string | boolean> = {
  'PC Name': 'Brannor Vale',
  'Class and Levels': 'Cleric (Light Domain) 6',
  'Character Level': '6',
  Race: 'Tiefling',
  AC: '18',
  'HP Max': '45',
  Speed: '30 ft',
  'Initiative bonus': '-1',
  'Proficiency Bonus': '3',
  'Passive Perception': '17',

  Str: '14', 'Str Mod': '2', 'Str ST Mod': '2', 'Str ST Prof': false,
  Dex: '8', 'Dex Mod': '-1', 'Dex ST Mod': '-1', 'Dex ST Prof': false,
  Con: '14', 'Con Mod': '2', 'Con ST Mod': '2', 'Con ST Prof': false,
  Int: '10', 'Int Mod': '0', 'Int ST Mod': '0', 'Int ST Prof': false,
  Wis: '18', 'Wis Mod': '4', 'Wis ST Mod': '7', 'Wis ST Prof': true,
  Cha: '12', 'Cha Mod': '1', 'Cha ST Mod': '4', 'Cha ST Prof': true,

  'Text.SkillsNames': SKILL_NAMES,
  Acr: '-1', 'Acr Prof': false, 'Acr Exp': false,
  Ani: '4', 'Ani Prof': false, 'Ani Exp': false,
  Arc: '0', 'Arc Prof': false, 'Arc Exp': false,
  Ath: '2', 'Ath Prof': false, 'Ath Exp': false,
  Dec: '1', 'Dec Prof': false, 'Dec Exp': false,
  His: '6', 'His Prof': true, 'His Exp': true,
  Ins: '7', 'Ins Prof': true, 'Ins Exp': false,
  Inti: '1', 'Inti Prof': false, 'Inti Exp': false,
  Inv: '0', 'Inv Prof': false, 'Inv Exp': false,
  Med: '4', 'Med Prof': false, 'Med Exp': false,
  Nat: '0', 'Nat Prof': false, 'Nat Exp': false,
  Perc: '7', 'Perc Prof': true, 'Perc Exp': false,
  Perf: '1', 'Perf Prof': false, 'Perf Exp': false,
  Pers: '1', 'Pers Prof': false, 'Pers Exp': false,
  Rel: '3', 'Rel Prof': true, 'Rel Exp': false,
  Sle: '-1', 'Sle Prof': false, 'Sle Exp': false,
  Ste: '-1', 'Ste Prof': false, 'Ste Exp': false,
  Sur: '4', 'Sur Prof': false, 'Sur Exp': false,

  'Attack.1.Weapon Selection': 'Mace',
  'Attack.1.To Hit': '+5',
  'Attack.1.Damage': '1d6+2',
  'Attack.1.Damage Type': 'Bludgeoning',
  'Attack.1.Range': 'Melee',
  'Attack.1.Description': '',
  'Attack.2.Weapon Selection': 'Sacred Flame',
  'Attack.2.To Hit': 'DC 15',
  'Attack.2.Damage': '2d8',
  'Attack.2.Damage Type': 'Radiant',
  'Attack.2.Range': '60 ft',
  'Attack.2.Description': 'Dex save, success - no damage',
  'Attack.3.Weapon Selection': '',
  'Attack.3.To Hit': '',
  'Attack.3.Damage': '',
  'Attack.3.Damage Type': '',
  'Attack.3.Range': '',
  'Attack.3.Description': '',

  'Class Features': 'Cleric (Light Domain), level 6:\r\r\u25C6 Channel Divinity (Cleric 2, PHB 58)\r   Turn Undead or Radiance of the Dawn',

  'Feat Name 1': 'War Caster',
  'Feat Note 1': 'PHB 170',
  'Feat Description 1': 'Advantage on Constitution saves to keep Concentration.',
  'Feat Name 2': '',
  'Feat Note 2': '',
  'Feat Description 2': '',

  'Action 1': 'Channel Divinity: Turn Undead',
  'Action 2': 'Channel Divinity: Radiance of the Dawn',
  'Action 3': '',
  'Bonus Action 1': '',
  'Reaction 1': 'Warding Flare (impose disadvantage)',
  'Reaction 2': '',

  'Limited Feature 1': 'Channel Divinity',
  'Limited Feature Max Usages 1': '2',
  'Limited Feature Recovery 1': 'short rest',
  'Limited Feature 2': 'Hellish Rebuke',
  'Limited Feature Max Usages 2': '1',
  'Limited Feature Recovery 2': 'long rest',
  'Limited Feature 3': '',
  'Limited Feature Max Usages 3': '',
  'Limited Feature Recovery 3': '',

  'SpellSlots.CheckboxesSet.lvl1': '4',
  'SpellSlots.CheckboxesSet.lvl2': '3',
  'SpellSlots.CheckboxesSet.lvl3': '3',
  'SpellSlots.CheckboxesSet.lvl4': '0',
  'SpellSlots.CheckboxesSet.lvl5': '0',
  'SpellSlots.CheckboxesSet.lvl6': '0',
  'SpellSlots.CheckboxesSet.lvl7': '0',
  'SpellSlots.CheckboxesSet.lvl8': '0',
  'SpellSlots.CheckboxesSet.lvl9': '',

  'CurrentSpells.Stringified': stringifiedSpells(
    '{cleric:{name:"Cleric (Light Domain)", shortname:"Cleric", level:6, typeSp:"list", typeList:1, ability:5, ' +
      'known:{cantrips:[3, 3, 3, 4], spells:"list", prepared:true}, selectCa:["guidance", "sacred flame"], ' +
      'extra:["burning hands", "fireball", "flame strike"], selectBo:[], selectSp:[]}, ' +
      'tiefling:{name:"Tiefling", typeSp:"race", ability:6, selectBo:["thaumaturgy", "hellish rebuke"]}}',
  ),
  ...spellRows('P6.SSfront', [
    ['', 'setheader##cleric##0'],
    ['', 'hidethisline'],
    ['', 'setdivider##0##0'],
    ['', 'hidethisline'],
    ['SPELL', 'setcaptions##kn'],
    ['Guidance', 'guidance##atwill##cleric', { time: '1 a', save: '—', range: 'Touch', duration: 'Conc, 1 min', description: '1 willing crea adds 1d4 to one ability check' }],
    ['Sacred Flame', 'sacred flame##atwill##cleric', { time: '1 a', save: 'Dex', range: '60 ft', duration: 'Instantaneous', description: '1 crea save or 2d8 Radiant dmg; no bonus from cover' }],
    ['', 'setdivider##1##1'],
    ['', 'hidethisline'],
    ['SPELL', 'setcaptions##pr'],
    ['Burning Hands', 'burning hands##markedbox##cleric', { time: '1 a', save: 'Dex', range: 'S:15-ft cone', duration: 'Instantaneous', description: '3d6 Fire dmg; save halves; +1d6/SL' }],
    ['Detect Magic (R)', 'detect magic##checkbox##cleric', { time: '1 a', save: '—', range: 'S:30-ft rad', duration: 'Conc, 10 min', description: 'Sense magic; 1 a to see its aura and school' }],
    ['Prot. from Evil/Good', 'protection from evil and good##checkbox##cleric', { time: '1 a', save: '—', range: 'Touch', duration: 'Conc, 10 min', description: '1 willing crea is warded against six kinds of crea' }],
  ]),
  // The last page before the race's: its first spell still belongs to the level begun on the page before.
  ...spellRows('P7.SSmore', [
    ['Shield of Faith', 'shield of faith##checkbox##cleric', { time: '1 bns', save: '—', range: '60 ft', duration: 'Conc, 10 min', description: '1 crea gets +2 AC' }],
    ['', 'setdivider##3##0'],
    ['', 'hidethisline'],
    ['SPELL', 'setcaptions##pr'],
    ['Fireball', 'fireball##markedbox##cleric', { time: '1 a', save: 'Dex', range: '150 ft', duration: 'Instantaneous', description: '20-ft rad; 8d6 Fire dmg; save halves; +1d6/SL' }],
    ['Spirit Guardians', 'spirit guardians##checkbox##cleric', { time: '1 a', save: 'Wis', range: 'S:15-ft rad', duration: 'Conc, 10 min', description: '3d8 Radiant dmg to enemies; save halves; +1d8/SL' }],
  ]),
  ...spellRows('P10.SSmore', [
    ['', 'setheader##tiefling##0'],
    ['', 'hidethisline'],
    ['', 'setdivider##0##0'],
    ['', 'hidethisline'],
    ['SPELL', 'setcaptions##kn'],
    ['Thaumaturgy', 'thaumaturgy##atwill##tiefling', { time: '1 a', save: '—', range: '30 ft', duration: '1 min', description: 'A small wonder, such as a booming voice or a tremor' }],
    ['', 'setdivider##1##1'],
    ['', 'hidethisline'],
    ['SPELL', 'setcaptions##kn'],
    ['Hellish Rebuke', 'hellish rebuke##oncelr##tiefling', { time: '1 rea', save: 'Dex', range: '60 ft', duration: 'Instantaneous', description: '1 crea that damaged me takes 3d10 Fire dmg; save halves' }],
  ]),
}

/** Their tooltips, worded as MPMB does: where each row came from. */
export const CLERIC_TOOLTIPS: Record<string, string> = {
  'Action 1': 'The "Channel Divinity: Turn Undead" action was gained from:\r \u2022 Cleric: Channel Divinity: Turn Undead',
  'Action 2': 'The "Channel Divinity: Radiance of the Dawn" action was gained from:\r \u2022 Light Domain: Channel Divinity: Radiance of the Dawn',
  'Reaction 1': 'The "Warding Flare" reaction was gained from:\r \u2022 Light Domain: Warding Flare',
  'Limited Feature 1': 'The feature "Channel Divinity" was gained from Cleric: Channel Divinity .',
  'Limited Feature 2': 'The feature "Hellish Rebuke" was gained from Tiefling: Infernal Legacy .',
}

/** What changes Brannor into Tamsin Reed, an invented fighter 2/sorcerer 2: each kind of action, and uses that match by name or by source. */
export const FIGHTER_SORCERER: SheetPdfOptions = {
  fields: {
    'PC Name': 'Tamsin Reed',
    'Class and Levels': 'Fighter 2, Sorcerer 2',
    'Character Level': '4',
    'Action 1': 'Grapple or shove (replaces one attack)',
    'Action 2': '',
    'Bonus Action 1': 'Second Wind (1d10+2)',
    'Bonus Action 2': 'Font of Magic',
    'Reaction 1': '',
    'Limited Feature 1': 'Second Wind (1d10+2)',
    'Limited Feature Max Usages 1': '1',
    'Limited Feature Recovery 1': 'short rest',
    'Limited Feature 2': 'Sorcery Points',
    'Limited Feature Max Usages 2': '2',
    'Limited Feature Recovery 2': 'long rest',
    'Limited Feature 3': 'Action Surge',
    'Limited Feature Max Usages 3': '1',
    'Limited Feature Recovery 3': 'short rest',
  },
  tooltips: {
    'Bonus Action 1': 'The "Second Wind" bonus action was gained from: \u2022 Fighter: Second Wind',
    'Bonus Action 2': 'The "Font of Magic" bonus action was gained from: \u2022 Sorcerer: Font of Magic',
    'Limited Feature 1': 'The feature "Second Wind" was gained from Fighter: Second Wind .',
    'Limited Feature 2': 'The feature "Sorcery Points" was gained from Sorcerer: Font of Magic .',
    'Limited Feature 3': 'The feature "Action Surge" was gained from Fighter: Action Surge .',
  },
}

/**
 * What changes Brannor into Odile Marsh, an invented bard 9 who does not prepare: over 20 spells of every casting time, one
 * her race gives with uses of its own, and one, Silence, that is only in the sheet's memory.
 */
export const BARD: SheetPdfOptions = {
  omit: [/^P\d+\.SS/, /^(Bonus )?Action \d/, /^Reaction \d/, /^Limited Feature/, /^Attack\.[23]\./],
  fields: {
    'PC Name': 'Odile Marsh',
    'Class and Levels': 'Bard 9',
    'Character Level': '9',
    Race: 'Ember Gnome',
    'Action 1': 'Countercharm (30 ft)',
    'Bonus Action 1': 'Bardic Inspiration (d8)',
    'Reaction 1': '',
    'Class Features': 'Bard, level 9:\r\r\u25C6 Countercharm (Bard 6, PHB 54)',
    'Limited Feature 1': 'Bardic Inspiration',
    'Limited Feature Max Usages 1': '4',
    'Limited Feature Recovery 1': 'short rest',
    'Limited Feature 2': 'Burning Hands (4d6)',
    'Limited Feature Max Usages 2': '1',
    'Limited Feature Recovery 2': 'long rest',
    'Limited Feature 3': 'Mending',
    'Limited Feature Max Usages 3': '3',
    'Limited Feature Recovery 3': 'dawn',
    'SpellSlots.CheckboxesSet.lvl4': '3',
    'SpellSlots.CheckboxesSet.lvl5': '1',
    'CurrentSpells.Stringified': stringifiedSpells(
      '{bard:{name:"Bard", shortname:"Bard", level:9, typeSp:"known", ability:6, known:{cantrips:[2, 3, 4], spells:[4, 5, 6]}, ' +
        'selectCa:["dancing lights", "mage hand", "mending", "minor illusion", "prestidigitation", "vicious mockery"], ' +
        'selectSp:["charm person", "faerie fire", "feather fall", "healing word", "hideous laughter", "identify", "thunderwave", "enhance ability", "hold person", "invisibility", "see invisibility", "shatter", "spark step", "suggestion", "counterspell", "dispel magic", "fear", "hypnotic pattern", "plant growth", "tiny hut", "dimension door", "freedom of movement", "greater invisibility", "polymorph", "animate objects", "mass cure wounds", "planar binding", "silence"]}, ' +
        '"ember gnome":{name:"Ember Gnome", typeSp:"race", ability:6, selectBo:["burning hands"]}}',
    ),
    ...spellRows('P6.SSfront', [
      ['', 'setheader##bard##0'],
      ['', 'setdivider##0##0'],
      ['SPELL', 'setcaptions##kn'],
      ['Dancing Lights', 'dancing lights####bard', { time: '1 a', save: '—', range: '120 ft', duration: 'Conc, 1 min', description: 'Up to 4 lights, or 1 glowing Medium form' }],
      ['Mage Hand', 'mage hand####bard', { time: '1 a', save: '—', range: '30 ft', duration: '1 min', description: 'A hand that moves things up to 10 lb' }],
      ['Mending', 'mending####bard', { time: '1 min', save: '—', range: 'Touch', duration: 'Instantaneous', description: 'Mends 1 break or tear up to 1 ft' }],
      ['Minor Illusion', 'minor illusion####bard', { time: '1 a', save: '—', range: '30 ft', duration: '1 min', description: '1 sound or image; Int (Investigation) check to see through it' }],
      ['Prestidigitation', 'prestidigitation####bard', { time: '1 a', save: '—', range: '10 ft', duration: 'Up to 1 h', description: 'A minor trick' }],
      ['Vicious Mockery', 'vicious mockery####bard', { time: '1 a', save: 'Wis', range: '60 ft', duration: 'Instantaneous', description: '1 crea that hears me save or 2d4 Psychic dmg and disadv. on its next attack' }],
      ['', 'setdivider##1##1'],
      ['SPELL', 'setcaptions##kn'],
      ['Charm Person', 'charm person####bard', { time: '1 a', save: 'Wis', range: '30 ft', duration: '1 h', description: '1 humanoid save or Charmed; +1 crea/SL' }],
      ['Faerie Fire', 'faerie fire####bard', { time: '1 a', save: 'Dex', range: '60 ft', duration: 'Conc, 1 min', description: '20-ft cube; save or lit up; attacks against them have adv.' }],
      ['Feather Fall', 'feather fall####bard', { time: '1 rea', save: '—', range: '60 ft', duration: '1 min', description: '5 falling crea fall 60 ft per round' }],
      ['Healing Word', 'healing word####bard', { time: '1 bns', save: '—', range: '60 ft', duration: 'Instantaneous', description: '1 crea heals 1d4+4 HP; +1d4/SL' }],
      ['Hideous Laughter', 'hideous laughter####bard', { time: '1 a', save: 'Wis', range: '30 ft', duration: 'Conc, 1 min', description: '1 crea save or Prone and Incapacitated' }],
      ['Identify (R)', 'identify####bard', { time: '1 min', save: '—', range: 'Touch', duration: 'Instantaneous', description: 'Learn what 1 magic item does' }],
      ['Thunderwave', 'thunderwave####bard', { time: '1 a', save: 'Con', range: 'S:15-ft cube', duration: 'Instantaneous', description: '2d8 Thunder dmg and pushed 10 ft; save halves; +1d8/SL' }],
      ['', 'setdivider##2##2'],
      ['SPELL', 'setcaptions##kn'],
      ['Enhance Ability', 'enhance ability####bard', { time: '1 a', save: '—', range: 'Touch', duration: 'Conc, 1 h', description: '1 crea has adv. on checks with one ability' }],
      ['Hold Person', 'hold person####bard', { time: '1 a', save: 'Wis', range: '60 ft', duration: 'Conc, 1 min', description: '1 humanoid save or Paralyzed; +1 crea/SL' }],
      ['Invisibility', 'invisibility####bard', { time: '1 a', save: '—', range: 'Touch', duration: 'Conc, 1 h', description: '1 crea is Invisible until it attacks or casts' }],
      ['See Invisibility', 'see invisibility####bard', { time: '1 a', save: '—', range: 'Self', duration: '1 h', description: 'See Invisible crea and into the Ethereal Plane' }],
      ['Shatter', 'shatter####bard', { time: '1 a', save: 'Con', range: '60 ft', duration: 'Instantaneous', description: '10-ft rad; 3d8 Thunder dmg; save halves; +1d8/SL' }],
      ['Spark Step', 'spark step####bard', { time: '1a/bns', save: '—', range: 'S:30 ft', duration: 'Instantaneous', description: 'Teleport to a flame I can see' }],
      ['Suggestion', 'suggestion####bard', { time: '1 a', save: 'Wis', range: '30 ft', duration: 'Conc, 8 h', description: '1 crea save or does what I suggest' }],
    ]),
    ...spellRows('P7.SSmore', [
      ['', 'setdivider##3##3'],
      ['SPELL', 'setcaptions##kn'],
      ['Counterspell', 'counterspell####bard', { time: '1 rea', save: '—', range: '60 ft', duration: 'Instantaneous', description: 'Stop 1 spell of up to 3rd level; higher needs a check' }],
      ['Dispel Magic', 'dispel magic####bard', { time: '1  a', save: '—', range: '120 ft', duration: 'Instantaneous', description: 'End spells of up to 3rd level on 1 target' }],
      ['Fear', 'fear####bard', { time: '1 a', save: 'Wis', range: 'S:30-ft cone', duration: 'Conc, 1 min', description: 'Save or drop what is held and Frightened' }],
      ['Hypnotic Pattern', 'hypnotic pattern####bard', { time: '1 a', save: 'Wis', range: '120 ft', duration: 'Conc, 1 min', description: '30-ft cube; save or Charmed and Incapacitated' }],
      ['Plant Growth', 'plant growth####bard', { time: '1 a/8h', save: '—', range: '150 ft', duration: 'Instantaneous', description: '100-ft rad; plants slow all, or enrich the land' }],
      ['Tiny Hut (R)', 'tiny hut####bard', { time: '1 min', save: '—', range: 'S:10-ft rad', duration: '8 h', description: 'A dome that keeps weather and foes out' }],
      ['', 'setdivider##4##4'],
      ['SPELL', 'setcaptions##kn'],
      ['Dimension Door', 'dimension door####bard', { time: '1 a', save: '—', range: '500 ft', duration: 'Instantaneous', description: 'Teleport with 1 willing crea' }],
      ['Freedom of Movement', 'freedom of movement####bard', { time: '1 a', save: '—', range: 'Touch', duration: '1 h', description: '1 willing crea ignores difficult terrain and grapples' }],
      ['Greater Invisibility', 'greater invisibility####bard', { time: '1 a', save: '—', range: 'Touch', duration: 'Conc, 1 min', description: '1 crea is Invisible' }],
      ['Polymorph', 'polymorph####bard', { time: '1 a', save: 'Wis', range: '60 ft', duration: 'Conc, 1 h', description: '1 crea becomes a beast of its CR or lower' }],
      ['', 'setdivider##5##5'],
      ['SPELL', 'setcaptions##kn'],
      ['Animate Objects', 'animate objects####bard', { time: '1 a', save: '—', range: '120 ft', duration: 'Conc, 1 min', description: 'Up to 10 objects fight for me' }],
      ['Mass Cure Wounds', 'mass cure wounds####bard', { time: '1 a', save: '—', range: '60 ft', duration: 'Instantaneous', description: '6 crea in a 30-ft rad heal 3d8+4 HP; +1d8/SL' }],
      ['Planar Binding', 'planar binding####bard', { time: '1 h', save: 'Cha', range: '60 ft', duration: '24 h', description: '1 celestial, elemental, fey or fiend save or serves me' }],
    ]),
    ...spellRows('P8.SSmore', [
      ['', 'setheader##ember gnome##0'],
      ['', 'setdivider##1##0'],
      ['SPELL', 'setcaptions##kn'],
      ['Burning Hands', 'burning hands##oncelr##ember gnome', { time: '1 a', save: 'Dex', range: 'S:15-ft cone', duration: 'Instantaneous', description: '4d6 Fire dmg; save halves' }],
    ]),
  },
  tooltips: {
    'Limited Feature 1': 'The feature "Bardic Inspiration" was gained from Bard: Bardic Inspiration .',
    'Limited Feature 2': 'The feature "Burning Hands (4d6)" was gained from Ember Gnome: Cinder Gift .',
  },
}

/** How the sheet's memory writes a class that gives spell slots; `table` is for one with a slot table of its own. */
const caster = (name: string, level: number, factor: string, table = 'false') =>
  `${name.toLowerCase()}:{name:"${name}", shortname:"${name}", level:${level}, typeSp:"known", ability:6, known:{cantrips:[2], spells:[2]}, factor:${factor}, spellsTable:${table}, selectCa:[], selectSp:[]}`

/** What changes Brannor into Ysolde Fenn, an invented caster of these classes, whose race gives a spell too. */
const casterOf = (classAndLevels: string, level: number, classes: string[]): SheetPdfOptions => ({
  omit: [/^P\d+\.SS/, /^(Bonus )?Action \d/, /^Reaction \d/, /^SpellSlots/],
  fields: {
    'PC Name': 'Ysolde Fenn',
    'Class and Levels': classAndLevels,
    'Character Level': String(level),
    'Action 1': 'Fey Presence',
    'Bonus Action 1': '',
    'Reaction 1': '',
    'Limited Feature 1': 'Fey Presence',
    'Limited Feature Max Usages 1': '1',
    'Limited Feature Recovery 1': 'SR',
    'SpellSlots.CheckboxesSet.lvl1': '0',
    'SpellSlots.CheckboxesSet.lvl2': '2',
    'CurrentSpells.Stringified': stringifiedSpells(`{${[...classes, 'tiefling:{name:"Tiefling", typeSp:"race", ability:6, selectBo:["hellish rebuke"]}'].join(', ')}}`),
  },
})
export const WARLOCK = casterOf('Warlock 3', 3, [caster('Warlock', 3, '[1, "warlock"]')])
/** The fighter gives no slots, so the sheet's memory does not have it. */
export const FIGHTER_WARLOCK = casterOf('Fighter 2, Warlock 3', 5, [caster('Warlock', 3, '[1, "warlock"]')])
export const WARLOCK_SORCERER = casterOf('Warlock 3, Sorcerer 1', 4, [caster('Warlock', 3, '[1, "warlock"]'), caster('Sorcerer', 1, '[1, "default"]')])
/** Its other class has a slot table of its own, as an added class can. */
export const WARLOCK_OWN_TABLE = casterOf('Warlock 3, Runecaller 1', 4, [caster('Warlock', 3, '[1, "warlock"]'), caster('Runecaller', 1, '[1, "runecaller"]', '[[0], [2]]')])

const CINDER_LANCE = { name: 'Cinder Lance', time: '1 action', range: '120 ft', duration: 'Instantaneous', text: 'You hurl a lance of glowing cinders at a creature you can see. It takes 1d10 fire damage.' }
const MOTH_CLOAK = { name: 'Moth Cloak', time: '1 action', range: 'Touch', duration: '8 hours (dismiss as 1 action)', text: 'Pale moths settle on a willing creature. Its AC becomes 13 + its Dexterity modifier.' }
const ASHFALL = { name: 'Ashfall', time: '1 action', range: '150 ft', duration: 'Concentration, up to 1 minute', text: 'Hot ash rains down in a 20-foot-radius cylinder. Each creature in it makes a Dexterity saving throw.\rAt Higher Levels. The damage increases by 1d6 for each slot level above 3rd.' }

const WARLOCK_2014_ROWS: SpellRowFixture[] = [
  ['', 'setheader##warlock##0'],
  ['', 'setdivider##0##0'],
  ['SPELL', 'setcaptions##kn'],
  // Long Lance makes its range 300 ft, and the tooltip does not name it.
  ['Cinder Lance', 'cinder lance####warlock', { time: '1 a', save: '\u2014', range: '300 ft', duration: 'Instantaneous', description: 'Spell attack for 2 lance(s), each 1d10+3 Fire dmg', tooltip: spellTooltip({ ...CINDER_LANCE, level: 'Evocation cantrip (0-level)', changes: [['Warlock: Searing Lance', 'I add my Charisma modifier to the damage of every lance.']] }) }],
  ['', 'setdivider##1##1'],
  ['SPELL', 'setcaptions##kn'],
  ['Moth Cloak', 'moth cloak##atwill##warlock', { time: '1 a', save: '\u2014', range: 'Self', duration: '8 h (D)', description: 'My AC becomes 13+Dex modifier', tooltip: spellTooltip({ ...MOTH_CLOAK, level: '1st-level abjuration', changes: [['Warlock: Cloak of Moths', 'I can cast it on myself without a spell slot.']] }) }],
  ['', 'setdivider##3##2'],
  ['SPELL', 'setcaptions##kn'],
  ['Ashfall', 'ashfall####warlock', { time: '1 a', save: 'Dex', range: '150 ft', duration: 'Conc, 1 min', description: '20-ft rad 40-ft high; 3d6 Fire dmg; save halves; +1d6/SL', tooltip: spellTooltip({ ...ASHFALL, level: '3rd-level evocation' }) }],
  ['Vesk. Hollow (R)', 'veskarin\'s grasping hollow####warlock', { time: '1 min', save: 'Str', range: 'S:15-ft cone', duration: '1 h', description: 'Crea in it save or Restrained', fullName: 'Veskar\u00EDn\u2019s Grasping Hollow', tooltip: spellTooltip({ name: 'Veskar\u00EDn\u2019s Grasping Hollow', level: '3rd-level necromancy (ritual)', time: '1 minute', range: 'Self (15-ft cone)', duration: '1 hour', text: 'The ground opens like a hand.' }) }],
  // A playtest version, and a spell the player typed in, which has no tooltip.
  ['Hollow Bell', 'hollow bell-uaa3####warlock', { time: '1 bns', save: '\u2014', range: '60 ft', duration: '1 rnd', description: 'A toll that deafens 1 crea', tooltip: spellTooltip({ name: 'Hollow Bell', level: '3rd-level illusion', time: '1 bonus action', range: '60 ft', duration: '1 round', text: 'A bell tolls that only one creature hears.' }) }],
  ['grandmother\'s curse', 'grandmother\'s curse####warlock', { time: '1 a', save: 'Wis', range: '30 ft', duration: 'Special', description: 'Ask the DM' }],
  ['', 'setheader##magic initiate##1'],
  ['', 'setdivider##1##3'],
  ['SPELL', 'setcaptions##kn'],
  ['Moth Cloak', 'moth cloak##oncelr##magic initiate', { time: '1 a', save: '\u2014', range: 'Touch', duration: '8 h (D)', description: '1 willing crea has AC 13+Dex modifier', tooltip: spellTooltip({ ...MOTH_CLOAK, level: '1st-level abjuration' }) }],
  ['', 'setheader##ember wand##1'],
  ['', 'setdivider##3##4'],
  ['SPELL', 'setcaptions##kn'],
  ['Ashfall', 'ashfall##oncelr##ember wand', { time: '1 bns', save: 'Dex', range: '150 ft', duration: 'Conc, 1 min', description: '20-ft rad 40-ft high; 3d6 Fire dmg; save halves', tooltip: spellTooltip({ ...ASHFALL, level: '3rd-level evocation', changes: [['Ember Wand', 'The wand casts it as a bonus action.'], ['Innate Spellcasting', 'A spell of a magic item is cast at its own level only.']] }) }],
]

/**
 * What changes Brannor into Maelis Crane, an invented warlock 5 on a 2014 sheet, with tooltips on the spell rows: features that changed a
 * row with and without being named, one spell from two sources with other details, and one from a magic item.
 */
export const WARLOCK_2014: SheetPdfOptions = {
  omit: [/^P\d+\.SS/, /^SpellSlots/],
  fields: {
    'PC Name': 'Maelis Crane',
    'Class and Levels': 'Warlock 5',
    'Character Level': '5',
    'SpellSlots.CheckboxesSet.lvl3': '2',
    'CurrentSpells.Stringified': stringifiedSpells(
      '{warlock:{name:"Warlock", shortname:"Warlock", level:5, typeSp:"known", ability:6, known:{cantrips:[2], spells:[2]}, factor:[1, "warlock"], ' +
        'selectCa:["cinder lance"], selectSp:["ashfall", "veskarin\'s grasping hollow", "hollow bell-uaa3"], selectBo:["moth cloak"]}, ' +
        '"magic initiate":{name:"Magic Initiate", typeSp:"feat", ability:6, selectSp:["moth cloak"]}, "ember wand":{name:"Ember Wand", typeSp:"item", selectBo:["ashfall"]}}',
    ),
    ...spellRows('P6.SSfront', WARLOCK_2014_ROWS),
  },
  tooltips: spellRowTooltips('P6.SSfront', WARLOCK_2014_ROWS),
}

const DRUID_2024_ROWS: SpellRowFixture[] = [
  ['', 'setheader##druid##0'],
  ['', 'setdivider##0##0'],
  ['CANTRIP', 'setcaptions##kn'],
  ['Cinder Lance \u25C9', 'cinder lance##atwill##druid', { time: 'Act', save: '\u2014', range: '300 ft', duration: 'Instantaneous', description: '2 lance(s), each spell atk for 1d10 Fire dmg', tooltip: spellTooltip({ ...CINDER_LANCE, level: 'evocation Cantrip (0-level)', time: 'Action', changes: [['Druid: Far-Flung Cantrips', 'My druid cantrips with a range of 10 ft or more have a range of 300 ft.']] }, mathsLetters) }],
  ['', 'setdivider##1##1'],
  ['SPELL', 'setcaptions##pr'],
  ['Call Hedge Sprite \u00AE', 'call hedge sprite##checkbox##druid', { time: 'Act', save: '\u2014', range: '10 ft', duration: 'Instant., till LR', description: 'A sprite serves me', tooltip: spellTooltip({ name: 'Call Hedge Sprite', level: 'Level 1 conjuration', time: '1 hour or Ritual', range: '10 ft', duration: 'Instantaneous', text: 'A sprite of twigs comes to your call.', changes: [['Druid: Hedge Friend', 'I can cast it as a Magic action, and it lasts until I finish a long rest: its duration changes.']] }, mathsLetters) }],
  ['Thorn Parry', 'thorn parry##checkbox##druid', { time: 'React', save: 'Con', range: '60 ft', duration: '1 rnd', description: '1 crea that hits me save or 2d6 Piercing dmg', tooltip: spellTooltip({ name: 'Thorn Parry', level: 'Level 1 abjuration', time: 'Reaction, which you take when a creature hits you', range: '60 ft', duration: '1 round', text: 'Thorns lash out at whoever hits you.' }, mathsLetters) }],
  ['', 'setdivider##3##2'],
  ['SPELL', 'setcaptions##pr'],
  // The sheet explains it in two rows of its own, which are no spells.
  ['Muddled Mind', 'muddled mind##markedbox##druid', { time: 'Bns', save: 'W/I', range: '90 ft', duration: 'Conc, 1 min', description: '10-ft rad; save or roll 1d10 each turn', tooltip: spellTooltip({ name: 'Muddled Mind', level: 'Level 3 enchantment', time: 'Bonus Action', range: '90 ft', duration: 'Concentration, up to 1 minute', text: 'Each creature in the area loses its way.' }, mathsLetters) }],
  ['   1: wanders off', 'muddled mind-1-d10 roll####druid', { time: 'Move', range: 'Each 10 ft', duration: 'Till escapes', description: 'Moves in a random direction' }],
  ['   2-6: stands still', 'muddled mind-2-d10 roll####druid', { time: 'SoT', description: 'Does nothing' }],
]

/** What changes Brannor into Orrin Tallow, an invented druid 5 on a 2024 sheet: its wordings, its marks, its names and headings in maths letters and the rows that explain a spell. */
export const DRUID_2024: SheetPdfOptions = {
  omit: [/^P\d+\.SS/, /^SpellSlots/],
  info: { ...SHEET_INFO, SheetVersion: '24.0.1', SheetVersionType: 'beta2', SheetVersionBuild: '250101' },
  fields: {
    'PC Name': 'Orrin Tallow',
    'Class and Levels': 'Druid 5',
    'Character Level': '5',
    'SpellSlots.CheckboxesSet.lvl1': '4',
    'SpellSlots.CheckboxesSet.lvl2': '3',
    'SpellSlots.CheckboxesSet.lvl3': '2',
    'CurrentSpells.Stringified': stringifiedSpells(
      '{druid:{name:"Druid", shortname:"Druid", level:5, typeSp:"list", typeList:1, ability:5, known:{cantrips:[2], spells:"list", prepared:true}, factor:[1, "default"], ' +
        'selectCa:["cinder lance"], extra:["muddled mind"], selectBo:[], selectSp:[]}}',
    ),
    ...spellRows('P6.SSfront', DRUID_2024_ROWS),
  },
  tooltips: spellRowTooltips('P6.SSfront', DRUID_2024_ROWS),
}

/** The bytes of an MPMB-like sheet: Brannor Vale's, unless the options say otherwise. */
export async function characterSheetPdf({ fields = {}, omit = [], tooltips = {}, info = SHEET_INFO }: SheetPdfOptions = {}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  pdf.addPage()
  const allTooltips = { ...CLERIC_TOOLTIPS, ...tooltips }
  const omitted = (name: string) => omit.some((o) => (typeof o === 'string' ? o === name : o.test(name)))
  const all = { ...Object.fromEntries(Object.entries(CLERIC_FIELDS).filter(([name]) => !omitted(name))), ...fields }

  // The field tree is built by hand: pdf-lib's form API is slow with this many fields and refuses some characters.
  const { context } = pdf
  const top = context.obj([])
  const nodes = new Map<string, PDFDict>()
  const node = (name: string): PDFDict => {
    const known = nodes.get(name)
    if (known) return known
    const dot = name.lastIndexOf('.')
    const dict = context.obj({ T: PDFHexString.fromText(name.slice(dot + 1)) })
    nodes.set(name, dict)
    const ref = context.register(dict)
    if (dot < 0) {
      top.push(ref)
      return dict
    }
    const parent = node(name.slice(0, dot))
    if (!parent.has(PDFName.of('Kids'))) parent.set(PDFName.of('Kids'), context.obj([]))
    parent.lookup(PDFName.of('Kids'), PDFArray).push(ref)
    return dict
  }
  for (const [name, value] of Object.entries(all)) {
    const dict = node(name)
    dict.set(PDFName.of('FT'), PDFName.of(typeof value === 'boolean' ? 'Btn' : 'Tx'))
    dict.set(PDFName.of('V'), typeof value === 'boolean' ? PDFName.of(value ? 'Yes' : 'Off') : PDFHexString.fromText(value))
    if (allTooltips[name] !== undefined) dict.set(PDFName.of('TU'), PDFHexString.fromText(allTooltips[name]))
  }
  pdf.catalog.set(PDFName.of('AcroForm'), context.obj({ Fields: top }))

  if (info) {
    const dict = context.obj({})
    for (const [key, value] of Object.entries(info)) dict.set(PDFName.of(key), PDFHexString.fromText(value))
    context.trailerInfo.Info = context.register(dict)
  }
  return pdf.save({ updateFieldAppearances: false })
}

/** How long this process worked on `body`, in milliseconds. Unlike a clock, it doesn't run on while a busy PC works on something else. */
export async function workTime(body: () => Promise<unknown>): Promise<number> {
  const before = process.cpuUsage()
  await body()
  const { user, system } = process.cpuUsage(before)
  return (user + system) / 1_000
}

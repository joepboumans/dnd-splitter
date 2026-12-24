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
}

/** The cells of a spell row beside its name, with what the sheet prints above them. */
const SPELL_CAPTIONS = { time: 'TIME', save: 'SAVE', range: 'RANGE', components: 'COMP', duration: 'DURATION', description: 'DESCRIPTION' }

/** A page of spell rows: each `[name, remember, details]`, where `remember` is the sheet's own note on what the row is. */
export function spellRows(page: string, rows: [name: string, remember: string, details?: SpellRowDetails][]): Record<string, string> {
  return Object.fromEntries(
    rows.flatMap(([name, remember, details = {}], row) => {
      const cells: Record<string, string | undefined> = remember.includes('setcaptions') ? SPELL_CAPTIONS : { ...details }
      return [
        [`${page}.spells.name.${row}`, name],
        [`${page}.spells.remember.${row}`, remember],
        ...Object.keys(SPELL_CAPTIONS).map((cell) => [`${page}.spells.${cell}.${row}`, cells[cell] ?? '']),
      ]
    }),
  )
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

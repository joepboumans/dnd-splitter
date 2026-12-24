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

/** A page of spell rows: each `[name, remember]`, where `remember` is the sheet's own note on what the row is. */
export function spellRows(page: string, rows: [name: string, remember: string][]): Record<string, string> {
  return Object.fromEntries(
    rows.flatMap(([name, remember], row) => [
      [`${page}.spells.name.${row}`, name],
      [`${page}.spells.remember.${row}`, remember],
    ]),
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
    ['Guidance', 'guidance##atwill##cleric'],
    ['Sacred Flame', 'sacred flame##atwill##cleric'],
    ['', 'setdivider##1##1'],
    ['', 'hidethisline'],
    ['SPELL', 'setcaptions##pr'],
    ['Burning Hands', 'burning hands##markedbox##cleric'],
    ['Detect Magic (R)', 'detect magic##checkbox##cleric'],
    ['Prot. from Evil/Good', 'protection from evil and good##checkbox##cleric'],
  ]),
  // The last page before the race's: its first spell still belongs to the level begun on the page before.
  ...spellRows('P7.SSmore', [
    ['Shield of Faith', 'shield of faith##checkbox##cleric'],
    ['', 'setdivider##3##0'],
    ['', 'hidethisline'],
    ['SPELL', 'setcaptions##pr'],
    ['Fireball', 'fireball##markedbox##cleric'],
    ['Spirit Guardians', 'spirit guardians##checkbox##cleric'],
  ]),
  ...spellRows('P10.SSmore', [
    ['', 'setheader##tiefling##0'],
    ['', 'hidethisline'],
    ['', 'setdivider##0##0'],
    ['', 'hidethisline'],
    ['SPELL', 'setcaptions##kn'],
    ['Thaumaturgy', 'thaumaturgy##atwill##tiefling'],
    ['', 'setdivider##1##1'],
    ['', 'hidethisline'],
    ['SPELL', 'setcaptions##kn'],
    ['Hellish Rebuke', 'hellish rebuke##oncelr##tiefling'],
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

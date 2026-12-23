// Reads a player's More Purple More Better (MPMB) sheet into a Character Sheet (#277). It reads what it can: a field
// that is missing or holds something unexpected goes on the list of unread fields, and the rest is still read.
import type { AbilityKey, CharacterSheetData, CharacterSheetReading, SheetAbility, SheetAttack, SheetFeat, SheetHeader, SheetLimitedFeature, SheetSkill, SheetSpellSlots } from '../core/characterSheet'
import { readPdfForm, type PdfForm } from './pdfFields'

export type CharacterSheetFailure = 'unreadable-pdf' | 'not-an-mpmb-sheet'

/** Why nothing could be read; the message is meant for the DM. */
export class CharacterSheetError extends Error {
  override readonly name = 'CharacterSheetError'

  constructor(
    readonly reason: CharacterSheetFailure,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options)
  }
}

/** Throws a `CharacterSheetError` when the bytes are no readable PDF, or a PDF that is no MPMB sheet. */
export async function readCharacterSheet(bytes: Uint8Array): Promise<CharacterSheetReading> {
  let form: PdfForm
  try {
    form = await readPdfForm(bytes)
  } catch (cause) {
    throw new CharacterSheetError('unreadable-pdf', 'This file could not be read. It is not a PDF, or it is damaged or locked with a password.', { cause })
  }
  checkIsSheet(form)
  const reader = new FieldReader(form)
  const data: CharacterSheetData = {
    header: readHeader(reader),
    abilities: readAbilities(reader),
    skills: readSkills(reader),
    attacks: readAttacks(reader),
    classFeatures: reader.text('Class Features'),
    feats: readFeats(reader),
    limitedFeatures: readLimitedFeatures(reader),
    spells: { slots: readSlots(reader), known: [], canPrepare: [] },
  }
  return { data, sheetVersion: sheetVersion(form), unreadFields: [...reader.unread] }
}

/** Fields other character sheets do not have; one or two missing does not matter. */
const TELLTALE_FIELDS = ['Class and Levels', 'Character Level', 'HP Max', 'Wis ST Prof', 'Class Features', 'Feat Name 1', 'Limited Feature 1', 'CurrentSpells.Stringified']

function checkIsSheet({ fields, info }: PdfForm) {
  if (TELLTALE_FIELDS.filter((name) => fields.has(name)).length >= 3) return
  if (info('SheetVersion') && fields.size === 0) {
    throw new CharacterSheetError('not-an-mpmb-sheet', 'This More Purple More Better sheet has lost its form fields, as happens when it is printed to PDF. Use the original file.')
  }
  throw new CharacterSheetError('not-an-mpmb-sheet', 'This PDF is not a More Purple More Better character sheet.')
}

function sheetVersion({ info }: PdfForm): string | null {
  const version = info('SheetVersion')
  if (!version) return null
  const [type, build] = [info('SheetVersionType'), info('SheetVersionBuild')]
  return version + (type ? `-${type}` : '') + (build ? `+${build}` : '')
}

/** Reads fields by name and remembers which could not be read. A blank field is read: the player left it empty. */
class FieldReader {
  readonly unread = new Set<string>()

  constructor(private readonly form: PdfForm) {}

  text(name: string): string | null {
    const field = this.form.fields.get(name)
    if (!field) this.unread.add(name)
    return field ? clean(field.value) : null
  }

  number(name: string): number | null {
    const text = this.text(name)
    if (text === null) return null
    const number = toNumber(text)
    if (number === null) this.unread.add(name)
    return number
  }

  checked(name: string): boolean {
    const text = this.text(name)
    return text !== null && text !== 'Off'
  }

  tooltip(name: string): string {
    return this.form.fields.get(name)?.tooltip ?? ''
  }

  names(): string[] {
    return [...this.form.fields.keys()]
  }

  /**
   * The filled-in rows of a numbered list, in order. `before` and `after` are what stands around the number in the field
   * with the row's name; a sheet without any such field has the whole list unread.
   */
  rows<T>(before: string, after: string, readRow: (name: string, n: number) => T): T[] {
    const numbers = this.names()
      .filter((field) => field.startsWith(before) && field.endsWith(after))
      .map((field) => field.slice(before.length, field.length - after.length))
      .filter((n) => /^\d+$/.test(n))
      .map(Number)
      .sort((a, b) => a - b)
    if (numbers.length === 0) this.unread.add(`${before}N${after}`)
    return numbers.flatMap((n) => {
      const name = this.text(`${before}${n}${after}`)
      return name === null ? [] : [readRow(name, n)]
    })
  }
}

function clean(value: string): string | null {
  return value.replace(/\r\n?/g, '\n').trim() || null
}

function toNumber(text: string): number | null {
  const plain = text.replace('\u2212', '-')
  return /^[+-]?\d+(\.\d+)?$/.test(plain) ? Number(plain) : null
}

function readHeader(reader: FieldReader): SheetHeader {
  return {
    name: reader.text('PC Name'),
    classAndLevels: reader.text('Class and Levels'),
    level: reader.number('Character Level'),
    race: reader.text('Race'),
    ac: reader.number('AC'),
    hpMax: reader.number('HP Max'),
    speed: reader.text('Speed'),
    initiative: reader.number('Initiative bonus'),
    proficiencyBonus: reader.number('Proficiency Bonus'),
    passivePerception: reader.number('Passive Perception'),
  }
}

const ABILITIES: AbilityKey[] = ['Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha']

function readAbilities(reader: FieldReader): SheetAbility[] {
  return ABILITIES.map((ability) => ({
    ability,
    score: reader.number(ability),
    modifier: reader.number(`${ability} Mod`),
    save: reader.number(`${ability} ST Mod`),
    saveProficient: reader.checked(`${ability} ST Prof`),
  }))
}

/** By name, which is also the order the sheet's skill fields are in on the page. */
const SKILLS: { field: string; name: string; ability: AbilityKey }[] = [
  { field: 'Acr', name: 'Acrobatics', ability: 'Dex' },
  { field: 'Ani', name: 'Animal Handling', ability: 'Wis' },
  { field: 'Arc', name: 'Arcana', ability: 'Int' },
  { field: 'Ath', name: 'Athletics', ability: 'Str' },
  { field: 'Dec', name: 'Deception', ability: 'Cha' },
  { field: 'His', name: 'History', ability: 'Int' },
  { field: 'Ins', name: 'Insight', ability: 'Wis' },
  { field: 'Inti', name: 'Intimidation', ability: 'Cha' },
  { field: 'Inv', name: 'Investigation', ability: 'Int' },
  { field: 'Med', name: 'Medicine', ability: 'Wis' },
  { field: 'Nat', name: 'Nature', ability: 'Int' },
  { field: 'Perc', name: 'Perception', ability: 'Wis' },
  { field: 'Perf', name: 'Performance', ability: 'Cha' },
  { field: 'Pers', name: 'Persuasion', ability: 'Cha' },
  { field: 'Rel', name: 'Religion', ability: 'Int' },
  { field: 'Sle', name: 'Sleight of Hand', ability: 'Dex' },
  { field: 'Ste', name: 'Stealth', ability: 'Dex' },
  { field: 'Sur', name: 'Survival', ability: 'Wis' },
]

/**
 * A skill field is a place on the page, not a skill: on a sheet sorted by ability the first one, `Acr`, holds
 * Athletics. So the fields are read in page order and named after the sheet's own list.
 */
function readSkills(reader: FieldReader): SheetSkill[] {
  const order = skillOrder(reader)
  return SKILLS.map(({ field }, place) => ({
    name: order[place].name,
    ability: order[place].ability,
    modifier: reader.number(field),
    proficient: reader.checked(`${field} Prof`),
    expertise: reader.checked(`${field} Exp`),
  }))
}

function skillOrder(reader: FieldReader) {
  const list = reader.text('Text.SkillsNames') ?? ''
  const listed = SKILLS.map((skill) => ({ skill, at: list.indexOf(skill.name) })).sort((a, b) => a.at - b.at)
  if (listed.every(({ at }) => at >= 0)) return listed.map(({ skill }) => skill)
  const tooltip = reader.tooltip('Text.SkillsNames')
  if (tooltip === 'abilities') return ABILITIES.flatMap((ability) => SKILLS.filter((skill) => skill.ability === ability))
  if (tooltip !== 'alphabeta') reader.unread.add('Text.SkillsNames')
  return SKILLS
}

function readAttacks(reader: FieldReader): SheetAttack[] {
  return reader.rows('Attack.', '.Weapon Selection', (name, n) => ({
    name,
    toHit: reader.text(`Attack.${n}.To Hit`),
    damage: reader.text(`Attack.${n}.Damage`),
    damageType: reader.text(`Attack.${n}.Damage Type`),
    range: reader.text(`Attack.${n}.Range`),
    description: reader.text(`Attack.${n}.Description`),
  }))
}

function readFeats(reader: FieldReader): SheetFeat[] {
  return reader.rows('Feat Name ', '', (name, n) => ({
    name,
    note: reader.text(`Feat Note ${n}`),
    description: reader.text(`Feat Description ${n}`),
  }))
}

function readLimitedFeatures(reader: FieldReader): SheetLimitedFeature[] {
  return reader.rows('Limited Feature ', '', (name, n) => ({
    name,
    uses: reader.text(`Limited Feature Max Usages ${n}`),
    recovery: reader.text(`Limited Feature Recovery ${n}`),
  }))
}

/** A colourful sheet can keep its slots on the spell page, and can number the copies (`.0`, `.1`). */
const SLOTS_FIELD = /^(?:P\d+\.SSfront\.)?SpellSlots\.CheckboxesSet\.lvl([1-9])(?:\.\d)?$/

function readSlots(reader: FieldReader): SheetSpellSlots[] {
  const fields = reader.names().filter((name) => SLOTS_FIELD.test(name))
  if (fields.length === 0) reader.unread.add('SpellSlots.CheckboxesSet.lvlN')
  const totals = new Map<number, number>()
  for (const field of fields) {
    const level = Number(SLOTS_FIELD.exec(field)![1])
    totals.set(level, Math.max(totals.get(level) ?? 0, reader.number(field) ?? 0))
  }
  return [...totals].filter(([, total]) => total > 0).sort(([a], [b]) => a - b).map(([level, total]) => ({ level, total }))
}

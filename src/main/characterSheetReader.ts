// Reads a player's More Purple More Better (MPMB) sheet into a Character Sheet (#277). It reads what it can: a field
// that is missing or holds something unexpected goes on the list of unread fields, and the rest is still read.
import { ABILITY_KEYS, type AbilityKey, type CharacterSheetData, type CharacterSheetReading, type SheetAbility, type SheetAction, type SheetAttack, type SheetFeat, type SheetHeader, type SheetLimitedFeature, type SheetSkill, type SheetSpellSlots, type SpellTexts } from '../core/characterSheet'
import { readSpells } from './characterSheetSpells'
import { FieldReader, readPdfForm, type PdfForm } from './pdfFields'


/** Why nothing could be read; the message is meant for the DM. */
export class CharacterSheetError extends Error {
  override readonly name = 'CharacterSheetError'
}

/** The sheet, and beside it what the Project does not keep. Throws a `CharacterSheetError` when the bytes are no readable PDF, or a PDF that is no MPMB sheet. */
export async function readCharacterSheet(bytes: Uint8Array): Promise<CharacterSheetReading & { spellTexts: SpellTexts }> {
  let form: PdfForm
  try {
    form = await readPdfForm(bytes)
  } catch (cause) {
    throw new CharacterSheetError('This file could not be read. It is not a PDF, or it is damaged or locked with a password.', { cause })
  }
  checkIsSheet(form)
  const reader = new FieldReader(form)
  const slots = readSlots(reader)
  const { spellTexts, ...spells } = readSpells(reader, slots)
  const data: CharacterSheetData = {
    header: readHeader(reader),
    abilities: readAbilities(reader),
    skills: readSkills(reader),
    attacks: readAttacks(reader),
    classFeatures: reader.text('Class Features'),
    feats: readFeats(reader),
    limitedFeatures: readLimitedFeatures(reader),
    actionLines: {
      actions: readActions(reader, 'Action '),
      bonusActions: readActions(reader, 'Bonus Action '),
      reactions: readActions(reader, 'Reaction '),
    },
    spells: { slots, ...spells },
  }
  return { data, sheetVersion: sheetVersion(form), unreadFields: [...reader.unread], spellTexts }
}

/** Fields other character sheets do not have; one or two missing does not matter. */
const TELLTALE_FIELDS = ['Class and Levels', 'Character Level', 'HP Max', 'Wis ST Prof', 'Class Features', 'Feat Name 1', 'Limited Feature 1', 'CurrentSpells.Stringified']

function checkIsSheet({ fields, info }: PdfForm) {
  if (TELLTALE_FIELDS.filter((name) => fields.has(name)).length >= 3) return
  if (info('SheetVersion') && fields.size === 0) {
    throw new CharacterSheetError('This More Purple More Better sheet has lost its form fields, as happens when it is printed to PDF. Use the original file.')
  }
  throw new CharacterSheetError('This PDF is not a More Purple More Better character sheet.')
}

function sheetVersion({ info }: PdfForm): string | null {
  const version = info('SheetVersion')
  if (!version) return null
  const [type, build] = [info('SheetVersionType'), info('SheetVersionBuild')]
  return version + (type ? `-${type}` : '') + (build ? `+${build}` : '')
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


function readAbilities(reader: FieldReader): SheetAbility[] {
  return ABILITY_KEYS.map((ability) => ({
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
  if (tooltip === 'abilities') return ABILITY_KEYS.flatMap((ability) => SKILLS.filter((skill) => skill.ability === ability))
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
    sources: readSources(reader.tooltip(`Limited Feature ${n}`)),
  }))
}

function readActions(reader: FieldReader, field: 'Action ' | 'Bonus Action ' | 'Reaction '): SheetAction[] {
  return reader.rows(field, '', (text, n) => ({ text, sources: readSources(reader.tooltip(`${field}${n}`)) }))
}

/**
 * What a tooltip says its row "was gained from": one source, or a list with bullets. Some end in a full stop. A line the
 * player typed in has no such tooltip, so no source.
 */
function readSources(tooltip: string): string[] {
  const from = /\bwas gained from\b ?:?(.*)$/.exec(tooltip.replace(/\s+/g, ' '))?.[1] ?? ''
  const sources = from.split('\u2022').map((source) => source.trim().replace(/ ?\.$/, ''))
  return [...new Set(sources.filter(Boolean))]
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

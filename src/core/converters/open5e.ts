/**
 * The Open5e converter (ADR-0011, ADR-0021): Open5e monster records to Stat Blocks and back, and spell records
 * (v1 or v2 `/spells/`) to Spells and back (ADR-0028). It reads records in the
 * shape of Open5e's v1 `/monsters/` API and of its v2 `/creatures/` API, also mixed in one file, and writes v1. A
 * file is either a bare list of records or an API page (`{ "results": [...] }`). Every Open5e quirk stays in here:
 * capitalised sizes, ability scores and saves spelt out, speed objects, empty strings and nulls for missing fields,
 * the legendary action intro, and v2's typed actions and nested fields. The web import (`open5eWeb`) downloads v2
 * pages and hands their records to this converter.
 */
import {
  ABILITIES,
  type Ability,
  abilityModifier,
  capitalise,
  CREATURE_SIZES,
  idFromName,
  isRecord,
  type FeatureSection,
  type StatBlock,
  type StatBlockFeature,
  XP_BY_CR,
  type Spell,
} from '../library'
import { AREA_SHAPES, hasArea, type AreaShape } from '../areaEffects'
import { lineWidthNote, misread, printedRange, saveAbilities, spellFromFacts, spellLevel, takenOn } from '../spellImport'
import { inAppWords } from '../spellWording'
import type { ConvertedEntry, ConverterExport, ConverterImport, LibraryConverter } from './converter'

type Json = Record<string, unknown>

const ABILITY_FIELDS: Record<Ability, string> = {
  str: 'strength',
  dex: 'dexterity',
  con: 'constitution',
  int: 'intelligence',
  wis: 'wisdom',
  cha: 'charisma',
}


/** Open5e's feature lists and the Stat Block sections they fill, in stat block order. */
const SECTIONS: readonly (readonly [string, FeatureSection])[] = [
  ['special_abilities', 'traits'],
  ['actions', 'actions'],
  ['bonus_actions', 'bonusActions'],
  ['reactions', 'reactions'],
  ['legendary_actions', 'legendaryActions'],
]

/** Open5e text fields for the detail lines; Open5e writes "" when there is none. */
const DETAILS = [
  ['damage_vulnerabilities', 'damageVulnerabilities'],
  ['damage_resistances', 'damageResistances'],
  ['damage_immunities', 'damageImmunities'],
  ['condition_immunities', 'conditionImmunities'],
  ['senses', 'senses'],
  ['languages', 'languages'],
] as const

// ---------------------------------------------------------------- Import

/** A non-empty, trimmed string, or undefined for Open5e's "" and null. */
function textOf(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

const positiveInteger = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value > 0

function features(list: unknown): StatBlockFeature[] | undefined {
  if (!Array.isArray(list)) return undefined
  const out = list
    .filter(isRecord)
    .map((f) => ({ name: textOf(f.name) ?? '', text: typeof f.desc === 'string' ? f.desc.trim() : '' }))
    .filter((f) => f.name)
  return out.length ? out : undefined
}

function importMonster(monster: unknown, index: number): ConvertedEntry {
  const label = (isRecord(monster) && textOf(monster.name)) || `Entry ${index + 1}`
  const skip = (skipped: string): ConvertedEntry => ({ index, label, kind: 'statBlock', skipped, notes: [] })
  if (!isRecord(monster)) return skip('Is not a monster object')
  if (isV2Record(monster)) return importV2Creature(monster, index, label)
  const name = textOf(monster.name)
  if (!name) return skip('Has no name')
  const size = CREATURE_SIZES.find((s) => s === textOf(monster.size)?.toLowerCase())
  if (!size) return skip('Has no size, or one that is not Tiny, Small, Medium, Large, Huge or Gargantuan')
  if (!positiveInteger(monster.armor_class)) return skip('Has no usable armor_class')
  if (!positiveInteger(monster.hit_points)) return skip('Has no usable hit_points')
  const speed = speedOf(monster.speed)
  if (!speed) return skip('Has no speed')

  const statBlock: StatBlock = { id: idFromName(name), name, size, ac: monster.armor_class, hp: monster.hit_points, speed }
  const type = typeOf(monster)
  if (type) statBlock.type = type
  const acNote = textOf(monster.armor_desc)
  if (acNote) statBlock.acNote = acNote
  const hpFormula = textOf(monster.hit_dice)
  if (hpFormula) statBlock.hpFormula = hpFormula
  if (ABILITIES.every((a) => typeof monster[ABILITY_FIELDS[a]] === 'number')) {
    statBlock.abilities = Object.fromEntries(ABILITIES.map((a) => [a, monster[ABILITY_FIELDS[a]]])) as StatBlock['abilities']
  }
  const saves = Object.fromEntries(
    ABILITIES.filter((a) => typeof monster[`${ABILITY_FIELDS[a]}_save`] === 'number').map((a) => [a, monster[`${ABILITY_FIELDS[a]}_save`] as number]),
  )
  if (Object.keys(saves).length) statBlock.savingThrows = saves
  const skills = skillsOf(monster)
  if (skills) statBlock.skills = skills
  for (const [key, field] of DETAILS) {
    const text = textOf(monster[key])
    if (text) statBlock[field] = text
  }
  const challenge = challengeOf(monster)
  if (challenge) statBlock.challenge = challenge
  // Open5e v1 has no initiative; v2 records carry `initiative_bonus`.
  if (typeof monster.initiative_bonus === 'number' && Number.isInteger(monster.initiative_bonus)) statBlock.initiativeBonus = monster.initiative_bonus
  for (const [key, section] of SECTIONS) {
    const list = features(monster[key])
    if (list) statBlock[section] = list
  }

  const notes: string[] = []
  const folded: string[] = []
  const desc = textOf(monster.desc)
  if (desc) folded.push(desc)
  const intro = textOf(monster.legendary_desc)
  const perRound = intro && statBlock.legendaryActions ? standardIntroCount(intro) : undefined
  if (perRound !== undefined) statBlock.legendaryActionsPerRound = perRound
  else if (intro) {
    folded.push(`Legendary Actions: ${intro}`)
    notes.push('Legendary action intro added to the notes')
  }
  if (folded.length) statBlock.text = folded.join('\n\n')

  if (isWebUrl(monster.img_main)) statBlock.image = monster.img_main
  const source = v1DocumentName(monster)
  if (source) statBlock.source = source
  return { index, label, kind: 'statBlock', statBlock, notes }
}

// ---------------------------------------------------------------- Import: v2 records

/** Where Open5e's v2 API serves its files from; illustration URLs are relative to it. */
export const OPEN5E_SITE = 'https://api.open5e.com'

/**
 * The two SRDs: their v2 document key, the short name a Stat Block's source gives them (as the Library filters group
 * them, ADR-0023), and the v1 `document__slug` of the same document, if v1 has it. The web import lists them first,
 * in this order (ADR-0021).
 */
export const SRD_DOCUMENTS: readonly { key: string; shortName: string; v1Slug?: string }[] = [
  { key: 'srd-2014', shortName: 'SRD 5.1', v1Slug: 'wotc-srd' },
  { key: 'srd-2024', shortName: 'SRD 5.2' },
]

/** A v2 document's name as a Stat Block's source names it: "SRD 5.1" for the SRD, else the document's own name. */
export function open5eDocumentName(open5eDocument: { key?: unknown; name?: unknown }): string | undefined {
  return SRD_DOCUMENTS.find((srd) => srd.key === open5eDocument.key)?.shortName ?? textOf(open5eDocument.name)
}

/** A v1 record's document as its source names it: "SRD 5.1" for the SRD, as on v2, else `document__title`. */
function v1DocumentName(monster: Json): string | undefined {
  return SRD_DOCUMENTS.find((srd) => srd.v1Slug && srd.v1Slug === monster.document__slug)?.shortName ?? textOf(monster.document__title)
}

/** A v2 `/creatures/` record: its size and ability scores are objects, where v1 has a string and six fields. */
const isV2Record = (monster: Json) => isRecord(monster.size) || isRecord(monster.ability_scores)

/** v2 action types and the sections they fill; any other type is an action. */
const V2_ACTION_SECTIONS: Record<string, FeatureSection> = {
  ACTION: 'actions',
  BONUS_ACTION: 'bonusActions',
  REACTION: 'reactions',
  LEGENDARY_ACTION: 'legendaryActions',
}

/** The v2 senses fields, in the order a stat block lists them. */
const V2_SENSES = [
  ['blindsight', 'blindsight_range'],
  ['darkvision', 'darkvision_range'],
  ['tremorsense', 'tremorsense_range'],
  ['truesight', 'truesight_range'],
] as const

const V2_DEFENCES = [
  ['damage_vulnerabilities_display', 'damageVulnerabilities'],
  ['damage_resistances_display', 'damageResistances'],
  ['damage_immunities_display', 'damageImmunities'],
  ['condition_immunities_display', 'conditionImmunities'],
] as const

/** "(3/Day)" or "(Recharge 5-6)" from v2 usage limits; nothing for a type it does not know. */
function usageSuffix(limits: unknown): string | undefined {
  if (!isRecord(limits) || !positiveInteger(limits.param)) return undefined
  if (limits.type === 'PER_DAY') return `(${limits.param}/Day)`
  if (limits.type === 'RECHARGE_ON_ROLL') return limits.param >= 6 ? '(Recharge 6)' : `(Recharge ${limits.param}-6)`
  return undefined
}

/** A v2 action's name, with its usage limit or legendary cost added when the name does not already say it. */
function v2ActionName(action: Json): string | undefined {
  const name = textOf(action.name)
  if (!name || name.includes('(')) return name
  const cost = action.legendary_action_cost
  const suffix = typeof cost === 'number' && cost > 1 ? `(Costs ${cost} Actions)` : usageSuffix(action.usage_limits)
  return suffix ? `${name} ${suffix}` : name
}

function v2Sections(actions: unknown): Partial<Record<FeatureSection, StatBlockFeature[]>> {
  if (!Array.isArray(actions)) return {}
  const order = (a: Json) => (typeof a.order_in_statblock === 'number' ? a.order_in_statblock : Infinity)
  const sections: Partial<Record<FeatureSection, StatBlockFeature[]>> = {}
  for (const action of actions.filter(isRecord).sort((a, b) => order(a) - order(b))) {
    const name = v2ActionName(action)
    if (!name) continue
    const section = V2_ACTION_SECTIONS[String(action.action_type)] ?? 'actions'
    ;(sections[section] ??= []).push({ name, text: typeof action.desc === 'string' ? action.desc.trim() : '' })
  }
  return sections
}

function v2Senses(creature: Json): string | undefined {
  const senses = V2_SENSES.filter(([, field]) => positiveInteger(creature[field])).map(([sense, field]) => `${sense} ${creature[field]} ft.`)
  if (typeof creature.passive_perception === 'number') senses.push(`passive Perception ${creature.passive_perception}`)
  return senses.length ? senses.join(', ') : undefined
}

function importV2Creature(creature: Json, index: number, label: string): ConvertedEntry {
  const skip = (skipped: string): ConvertedEntry => ({ index, label, kind: 'statBlock', skipped, notes: [] })
  const name = textOf(creature.name)
  if (!name) return skip('Has no name')
  const sizeField = isRecord(creature.size) ? creature.size : {}
  const size = CREATURE_SIZES.find((s) => s === (textOf(sizeField.key) ?? textOf(sizeField.name))?.toLowerCase())
  if (!size) return skip('Has no size, or one that is not Tiny, Small, Medium, Large, Huge or Gargantuan')
  if (!positiveInteger(creature.armor_class)) return skip('Has no usable armor_class')
  if (!positiveInteger(creature.hit_points)) return skip('Has no usable hit_points')
  const speed = speedOf(creature.speed)
  if (!speed) return skip('Has no speed')

  const statBlock: StatBlock = { id: idFromName(name), name, size, ac: creature.armor_class, hp: creature.hit_points, speed }
  const kind = isRecord(creature.type) ? textOf(creature.type.name)?.toLowerCase() : undefined
  const type = [kind, textOf(creature.alignment)].filter(Boolean).join(', ')
  if (type) statBlock.type = type
  const acNote = textOf(creature.armor_detail)
  if (acNote) statBlock.acNote = acNote
  const hpFormula = textOf(creature.hit_dice)
  if (hpFormula) statBlock.hpFormula = hpFormula
  const scores = isRecord(creature.ability_scores) ? creature.ability_scores : {}
  if (ABILITIES.every((a) => typeof scores[ABILITY_FIELDS[a]] === 'number')) {
    statBlock.abilities = Object.fromEntries(ABILITIES.map((a) => [a, scores[ABILITY_FIELDS[a]]])) as StatBlock['abilities']
  }
  const saveFields = isRecord(creature.saving_throws) ? creature.saving_throws : {}
  const saves = Object.fromEntries(ABILITIES.filter((a) => typeof saveFields[ABILITY_FIELDS[a]] === 'number').map((a) => [a, saveFields[ABILITY_FIELDS[a]] as number]))
  if (Object.keys(saves).length) statBlock.savingThrows = saves
  const skills = skillsOf({ skills: creature.skill_bonuses })
  if (skills) statBlock.skills = skills
  const defences = isRecord(creature.resistances_and_immunities) ? creature.resistances_and_immunities : {}
  for (const [key, field] of V2_DEFENCES) {
    const text = textOf(defences[key])
    if (text) statBlock[field] = text
  }
  const senses = v2Senses(creature)
  if (senses) statBlock.senses = senses
  const languages = isRecord(creature.languages) ? textOf(creature.languages.as_string) : textOf(creature.languages)
  if (languages) statBlock.languages = languages
  const challenge = typeof creature.challenge_rating === 'number' ? challengeOf({ cr: creature.challenge_rating }) : undefined
  if (challenge) statBlock.challenge = challenge
  // v2 gives every creature an initiative bonus; it only says something when it differs from the Dex modifier.
  const initiative = creature.initiative_bonus
  if (typeof initiative === 'number' && Number.isInteger(initiative) && (!statBlock.abilities || initiative !== abilityModifier(statBlock.abilities.dex)))
    statBlock.initiativeBonus = initiative
  const traits = features(creature.traits)
  if (traits) statBlock.traits = traits
  Object.assign(statBlock, v2Sections(creature.actions))

  const illustration = isRecord(creature.illustration) ? textOf(creature.illustration.file_url) : undefined
  if (illustration) {
    const image = illustration.startsWith('/') ? `${OPEN5E_SITE}${illustration}` : illustration
    if (isWebUrl(image)) statBlock.image = image
  }
  const source = isRecord(creature.document) ? open5eDocumentName(creature.document) : undefined
  if (source) statBlock.source = source
  return { index, label, kind: 'statBlock', statBlock, notes: [] }
}

/**
 * The legendary action intro every Open5e monster with legendary actions carries, with the name and count left
 * open. One in this form says nothing beyond how many legendary actions the monster takes per round.
 */
const STANDARD_INTRO =
  /^The (.+) can take (\d+) legendary actions?, choosing from the options below\. Only one legendary action(?: option)? can be used at a time and only at the end of another creature's turn\. The \1 regains spent legendary actions at the start of its turn\.$/

function standardIntroCount(intro: string): number | undefined {
  const match = STANDARD_INTRO.exec(intro)
  return match ? Number(match[2]) : undefined
}

const isWebUrl = (value: unknown): value is string => typeof value === 'string' && /^https?:\/\//i.test(value)

/** "humanoid (goblinoid), neutral evil" from Open5e's type, subtype and alignment. */
function typeOf(monster: Json): string | undefined {
  const base = textOf(monster.type)
  const subtype = textOf(monster.subtype)
  const kind = base && subtype ? `${base} (${subtype})` : base
  const text = [kind, textOf(monster.alignment)].filter(Boolean).join(', ')
  return text || undefined
}

const SPEED_MODES = ['walk', 'burrow', 'climb', 'fly', 'swim'] as const

function speedOf(speed: unknown): string | undefined {
  if (typeof speed === 'string') return textOf(speed)
  if (!isRecord(speed)) return undefined
  const parts = SPEED_MODES.filter((mode) => typeof speed[mode] === 'number').map(
    (mode) => `${mode === 'walk' ? '' : `${mode} `}${speed[mode]} ft.${mode === 'fly' && speed.hover === true ? ' (hover)' : ''}`,
  )
  return parts.length ? parts.join(', ') : undefined
}

/** Skill names as a stat block prints them, such as "Sleight of Hand" from "sleight_of_hand". */
function skillName(key: string): string {
  return key
    .split(/[_\s]+/)
    .map((word) => (word === 'of' ? word : capitalise(word)))
    .join(' ')
}

function skillsOf(monster: Json): Record<string, number> | undefined {
  const entries = isRecord(monster.skills)
    ? Object.entries(monster.skills).filter((e): e is [string, number] => typeof e[1] === 'number').map(([k, v]) => [skillName(k), v] as const)
    : []
  // Open5e also gives the Perception bonus on its own; it is the same skill.
  if (typeof monster.perception === 'number' && !entries.some(([k]) => k === 'Perception')) entries.push(['Perception', monster.perception])
  return entries.length ? Object.fromEntries(entries) : undefined
}

const FRACTIONS: Record<number, string> = { 0.125: '1/8', 0.25: '1/4', 0.5: '1/2' }

/** "1/4 (50 XP)" from `challenge_rating`, else from the numeric `cr`. */
function challengeOf(monster: Json): string | undefined {
  const cr = typeof monster.cr === 'number' && monster.cr >= 0 ? (FRACTIONS[monster.cr] ?? String(monster.cr)) : undefined
  const code = textOf(monster.challenge_rating) ?? cr
  if (!code) return undefined
  const xp = XP_BY_CR[code]
  return xp === undefined ? code : `${code} (${xp.toLocaleString('en-US')} XP)`
}

function importFile(text: string): ConverterImport {
  let root: unknown
  try {
    root = JSON.parse(text)
  } catch (error) {
    return { ok: false, error: `The file is not valid JSON: ${(error as Error).message}` }
  }
  const list = Array.isArray(root) ? root : isRecord(root) && Array.isArray(root.results) ? root.results : undefined
  if (!list) return { ok: false, error: 'The file is neither a list of monsters nor has a "results" list, so it is not an Open5e monster file' }
  return { ok: true, entries: importOpen5eRecords(list) }
}

// ---------------------------------------------------------------- Spells (ADR-0028)

/** A `/spells/` record, v1 or v2: it has a casting time, which no monster has. */
const isSpellRecord = (record: unknown): record is Json => isRecord(record) && 'casting_time' in record

const FEET_PER: Record<string, number> = { feet: 1, foot: 1, ft: 1, miles: 5280, mile: 5280 }

/** v2's `shape_type`, `shape_size` and `shape_size_unit`, when it gives all three; null for a size of 0, as the export says that it has none. */
function v2Area(spell: Json): { shape: AreaShape; size: number } | null | undefined {
  if (spell.shape_size === 0) return null
  const shape = AREA_SHAPES.find((s) => s === textOf(spell.shape_type)?.toLowerCase())
  const per = FEET_PER[textOf(spell.shape_size_unit)?.toLowerCase() ?? 'feet']
  const size = spell.shape_size
  return shape && per && typeof size === 'number' && size > 0 ? { shape, size: size * per } : undefined
}

/** What the export has in `damage_types` to say that a Spell has none; an empty list says nothing in Open5e. */
const NO_DAMAGE = 'none'

/** v2's `concentration: true`, or v1's `concentration: "yes"` and `requires_concentration: true`. */
const needsConcentration = (spell: Json) => [spell.concentration, spell.requires_concentration].some((c) => c === true || (typeof c === 'string' && /^yes$/i.test(c.trim())))

/** A spell's level: v2's `level` and v1's `level_int` are numbers, v1's `level` is "2nd-level" or "Cantrip". */
function levelOf(spell: Json): number | undefined {
  const words = textOf(spell.level)
  return spellLevel(spell.level) ?? spellLevel(spell.level_int) ?? (words && /^cantrip$/i.test(words) ? 0 : spellLevel(Number(/^(\d)(?:st|nd|rd|th)\b/i.exec(words ?? '')?.[1])))
}

/** v2's "reaction" has what it is taken on apart; v1 has both in one, as the app does. */
function castingTimeOf(spell: Json): string | undefined {
  const [time, on] = [textOf(spell.casting_time), textOf(spell.reaction_condition)]
  return time && on && /^(?:1 )?reaction$/i.test(time) ? `${time}, ${on}` : time
}

/** v2's `range_text`, v1's `range` in words, or v2's `range` as a number, which is 0 for Self, Touch and the like. */
function rangeOf(spell: Json): string | undefined {
  return textOf(spell.range_text) ?? textOf(spell.range) ?? (typeof spell.range === 'number' && spell.range > 0 ? `${spell.range} ${textOf(spell.range_unit) ?? 'feet'}` : undefined)
}

function importSpell(spell: Json, index: number): ConvertedEntry {
  const label = textOf(spell.name) ?? `Entry ${index + 1}`
  const skip = (skipped: string): ConvertedEntry => ({ index, label, kind: 'spell', skipped, notes: [] })
  const name = textOf(spell.name)
  if (!name) return skip('Has no name')
  const damageTypes = Array.isArray(spell.damage_types) ? spell.damage_types.map((t) => (isRecord(t) ? (t.key ?? t.name) : t)) : undefined
  const converted = spellFromFacts({
    name,
    text: [textOf(spell.desc), textOf(spell.higher_level)].filter(Boolean).join('\n'),
    source: isRecord(spell.document) ? open5eDocumentName(spell.document) : v1DocumentName(spell),
    area: v2Area(spell),
    damageTypes: damageTypes?.[0] === NO_DAMAGE ? null : damageTypes,
    level: levelOf(spell),
    castingTime: castingTimeOf(spell),
    range: rangeOf(spell),
    save: textOf(spell.saving_throw_ability),
    duration: textOf(spell.duration),
    concentration: needsConcentration(spell),
  })
  return { index, label, kind: 'spell', spell: converted, notes: [] }
}

/** Open5e records already read, v1 or v2, monsters and spells, such as the pages the web import downloads: one report entry each. */
export function importOpen5eRecords(records: unknown[]): ConvertedEntry[] {
  return records.map((record, index) => (isSpellRecord(record) ? importSpell(record, index) : importMonster(record, index)))
}

// ---------------------------------------------------------------- Export

function legendaryIntro(name: string, count: number): string {
  return `The ${name} can take ${count} legendary action${count === 1 ? '' : 's'}, choosing from the options below. Only one legendary action option can be used at a time and only at the end of another creature's turn. The ${name} regains spent legendary actions at the start of its turn.`
}

/** The type line split back into Open5e's type, subtype and alignment. */
function exportType(text: string | undefined): { type: string; subtype: string; alignment: string } {
  if (!text) return { type: '', subtype: '', alignment: '' }
  const match = /^([^(),]+?)(?: \(([^()]*)\))?(?:, (.+))?$/.exec(text)
  if (!match) return { type: text, subtype: '', alignment: '' }
  return { type: match[1]!, subtype: match[2] ?? '', alignment: match[3] ?? '' }
}

function exportSpeed(speed: string): { speed: Json; note?: string } {
  const out: Json = {}
  const leftOver: string[] = []
  for (const piece of speed.split(/,\s*(?![^()]*\))/)) {
    const match = /^(?:(walk|burrow|climb|fly|swim)\s+)?(\d+)\s*ft\.(?:\s+(\(hover\)))?$/.exec(piece.trim())
    const mode = match?.[1] ?? 'walk'
    if (!match || mode in out || (match[3] && mode !== 'fly')) {
      leftOver.push(piece.trim())
      continue
    }
    out[mode] = Number(match[2])
    if (match[3]) out.hover = true
  }
  if (Object.keys(out).length === 0) return { speed: { walk: 0 }, note: `Its speed "${speed}" is not in feet, so it is written as 0 ft.` }
  return leftOver.length ? { speed: out, note: `Part of its speed, "${leftOver.join(', ')}", is left out` } : { speed: out }
}

const CR_NUMBERS: Record<string, number> = { '1/8': 0.125, '1/4': 0.25, '1/2': 0.5 }

function exportChallenge(challenge: string | undefined): { challenge_rating: string; cr: number | null } {
  if (!challenge) return { challenge_rating: '', cr: null }
  const code = challenge.split(' ')[0]!
  const standard = challengeOf({ challenge_rating: code }) === challenge
  return standard ? { challenge_rating: code, cr: CR_NUMBERS[code] ?? Number(code) } : { challenge_rating: challenge, cr: null }
}

const exportFeatures = (list: StatBlockFeature[] | undefined) => (list?.length ? list.map((f) => ({ name: f.name, desc: f.text })) : [])

function exportMonster(s: StatBlock, notes: ConverterExport['notes']): Json {
  const note = (message: string) => notes.push({ label: s.name, message })
  const speed = exportSpeed(s.speed)
  if (speed.note) note(speed.note)
  const perception = s.skills?.Perception
  const monster: Json = {
    slug: s.id,
    name: s.name,
    desc: s.text ?? '',
    size: capitalise(s.size),
    ...exportType(s.type),
    armor_class: s.ac,
    armor_desc: s.acNote ?? null,
    hit_points: s.hp,
    hit_dice: s.hpFormula ?? '',
    speed: speed.speed,
    ...Object.fromEntries(ABILITIES.map((a) => [ABILITY_FIELDS[a], s.abilities?.[a] ?? null])),
    ...Object.fromEntries(ABILITIES.map((a) => [`${ABILITY_FIELDS[a]}_save`, s.savingThrows?.[a] ?? null])),
    perception: perception ?? null,
    skills: Object.fromEntries(Object.entries(s.skills ?? {}).map(([name, bonus]) => [name.toLowerCase().replace(/\s+/g, '_'), bonus])),
    ...Object.fromEntries(DETAILS.map(([key, field]) => [key, s[field] ?? ''])),
    ...exportChallenge(s.challenge),
    special_abilities: exportFeatures(s.traits),
    actions: exportFeatures(s.actions),
    bonus_actions: exportFeatures(s.bonusActions),
    reactions: exportFeatures(s.reactions),
    legendary_desc: s.legendaryActions?.length ? legendaryIntro(s.name, s.legendaryActionsPerRound ?? 3) : '',
    legendary_actions: exportFeatures(s.legendaryActions),
    img_main: s.image && isWebUrl(s.image) ? s.image : null,
    document__title: s.source ?? '',
  }
  if (s.initiativeBonus !== undefined) monster.initiative_bonus = s.initiativeBonus
  if (s.colour) note('Its colour has no Open5e field and is left out')
  if (s.lairActions?.length) note('Its lair actions are left out')
  if (s.image && !isWebUrl(s.image)) note('Its Token Image is a file in the Library folder and is left out; only web URLs are exported')
  return monster
}

/** A casting time in the app's words as v2's `casting_time` ("action", "bonus-action", "10minutes") and `reaction_condition`; other words stay as they are. */
function exportCastingTime(castingTime = ''): Json {
  const { time, on } = takenOn(castingTime)
  const turnPart = /^1 (action|bonus action|reaction)$/.exec(time)?.[1]
  return { casting_time: turnPart?.replace(' ', '-') ?? time.replace(/^(\d+) (minute|hour)(s?)$/, '$1$2$3'), reaction_condition: on ?? null }
}

/**
 * A Spell in the shape of an Open5e v2 spell (ADR-0028), with the details it has (ADR-0041): its area in `shape_type`,
 * `shape_size` and `shape_size_unit`, its damage type in `damage_types`, its range and save spelt out, and its duration as v2
 * writes it, without the "Up to" that `concentration` stands for. Open5e has no field for a Line's width.
 * What its text has and the Spell does not is said to be none.
 */
function exportSpell(spell: Spell, notes: ConverterExport['notes']): Json {
  const widthNote = lineWidthNote(spell, 'Open5e')
  if (widthNote) notes.push({ label: spell.name, message: widthNote })
  const { level, castingTime, range = '', save = '', duration = 'Instantaneous', concentration = false } = inAppWords(spell)
  const none = misread(spell)
  return {
    key: spell.id,
    name: spell.name,
    desc: spell.text ?? '',
    level: level ?? null,
    higher_level: '',
    range_text: printedRange(range),
    ...exportCastingTime(castingTime),
    saving_throw_ability: saveAbilities(save)?.map((ability) => ABILITY_FIELDS[ability]).join('/') ?? save,
    duration: (concentration ? duration.replace(/^up to\s+/i, '') : duration).toLowerCase(),
    concentration,
    shape_type: spell.shape ?? null,
    shape_size: spell.size ?? (none.area ? 0 : null),
    shape_size_unit: hasArea(spell) ? 'feet' : null,
    damage_types: spell.damageType ? [spell.damageType] : none.damageType ? [NO_DAMAGE] : [],
    document: { name: spell.source ?? '' },
  }
}

function exportFile(statBlocks: StatBlock[], spells: Spell[] = []): ConverterExport {
  const notes: ConverterExport['notes'] = []
  const results = [...statBlocks.map((s) => exportMonster(s, notes)), ...spells.map((s) => exportSpell(s, notes))]
  return { text: `${JSON.stringify({ count: results.length, next: null, previous: null, results }, null, 2)}\n`, notes }
}

export const open5e: LibraryConverter = {
  id: 'open5e',
  name: 'Open5e',
  extensions: ['json'],
  importFile,
  exportFile,
}

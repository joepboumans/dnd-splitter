/**
 * The Open5e converter (ADR-0011): Open5e monster records, in the shape of Open5e's v1 `/monsters/` API, to Stat
 * Blocks and back. A file is either a bare list of records or an API page (`{ "results": [...] }`). Every Open5e
 * quirk stays in here: capitalised sizes, ability scores and saves spelt out, speed objects, empty strings and nulls
 * for missing fields, and the legendary action intro. Nothing is fetched from Open5e; this only reads files the DM
 * provides.
 */
import { ABILITIES, type Ability, type CreatureSize, type FeatureSection, type StatBlock, type StatBlockFeature } from '../library'
import { idFromName, type ConvertedEntry, type ConverterImport, type LibraryConverter } from './converter'

type Json = Record<string, unknown>
const isRecord = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)

const SIZES: readonly CreatureSize[] = ['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan']

const ABILITY_FIELDS: Record<Ability, string> = {
  str: 'strength',
  dex: 'dexterity',
  con: 'constitution',
  int: 'intelligence',
  wis: 'wisdom',
  cha: 'charisma',
}

const XP_BY_CR: Record<string, number> = {
  '0': 10, '1/8': 25, '1/4': 50, '1/2': 100, '1': 200, '2': 450, '3': 700, '4': 1100, '5': 1800, '6': 2300, '7': 2900,
  '8': 3900, '9': 5000, '10': 5900, '11': 7200, '12': 8400, '13': 10000, '14': 11500, '15': 13000, '16': 15000,
  '17': 18000, '18': 20000, '19': 22000, '20': 25000, '21': 33000, '22': 41000, '23': 50000, '24': 62000,
  '25': 75000, '26': 90000, '27': 105000, '28': 120000, '29': 135000, '30': 155000,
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

function capitalise(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1)
}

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
  const skip = (skipped: string): ConvertedEntry => ({ index, label, skipped, notes: [] })
  if (!isRecord(monster)) return skip('Is not a monster object')
  const name = textOf(monster.name)
  if (!name) return skip('Has no name')
  const size = SIZES.find((s) => s === textOf(monster.size)?.toLowerCase())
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
  return { index, label, statBlock, notes }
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
  return { ok: true, entries: list.map(importMonster) }
}

export const open5e: LibraryConverter = {
  id: 'open5e',
  name: 'Open5e',
  extensions: ['json'],
  importFile,
  exportFile: () => ({ text: '', notes: [] }),
}

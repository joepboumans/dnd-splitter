/**
 * The Open5e converter (ADR-0011): Open5e monster records, in the shape of Open5e's v1 `/monsters/` API, to Stat
 * Blocks and back. A file is either a bare list of records or an API page (`{ "results": [...] }`). Every Open5e
 * quirk stays in here: capitalised sizes, ability scores and saves spelt out, speed objects, empty strings and nulls
 * for missing fields, and the legendary action intro. Nothing is fetched from Open5e; this only reads files the DM
 * provides.
 */
import { ABILITIES, type Ability, type CreatureSize, type FeatureSection, type StatBlock, type StatBlockFeature } from '../library'
import { idFromName, type ConvertedEntry, type ConverterExport, type ConverterImport, type LibraryConverter } from './converter'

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
  }
  if (s.colour) note('Its colour has no Open5e field and is left out')
  if (s.image && !isWebUrl(s.image)) note('Its Token Image is a file in the Library folder and is left out; only web URLs are exported')
  return monster
}

function exportFile(statBlocks: StatBlock[]): ConverterExport {
  const notes: ConverterExport['notes'] = []
  const results = statBlocks.map((s) => exportMonster(s, notes))
  return { text: `${JSON.stringify({ count: results.length, next: null, previous: null, results }, null, 2)}\n`, notes }
}

export const open5e: LibraryConverter = {
  id: 'open5e',
  name: 'Open5e',
  extensions: ['json'],
  importFile,
  exportFile,
}

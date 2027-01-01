/**
 * The Library Schema (ADR-0011): DnD Splitter's own versioned JSON format for the Library's `library.json`.
 * Parsing is lenient per Stat Block: one bad entry is reported and skipped, never hiding the others.
 */

import { AREA_SHAPES, hasArea, isDamageType, SRD_SPELLS, type FeatureEffect, type SpellArea } from './areaEffects'
import { isHexColour } from './colour'
import { templateProblem } from './templatePlaceholders'
import { isPutBack, PUT_BACK, readMarkerTexture, type MarkerTexture } from './markerTexture'
import { spellKey } from './spells'
import { inAppWords } from './spellWording'
import { fillsIn, sameWhereBothSay, type Fillable } from './spellFill'
import { checkLairActions, readLairActions, type LairActions } from './libraryLairActions'
import type { CustomCondition } from './conditions'

export const LIBRARY_SCHEMA_VERSION = 1
export const LIBRARY_FILE = 'library.json'
export const LIBRARY_IMAGES_DIR = 'images'

export const CREATURE_SIZES = ['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan'] as const
export type CreatureSize = (typeof CREATURE_SIZES)[number]

export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const
export type Ability = (typeof ABILITIES)[number]
export type AbilityScores = Record<Ability, number>

/** A named entry in one of a Stat Block's sections, such as a trait or an attack. */
export interface StatBlockFeature {
  name: string
  text: string
  /** Its area, for placing an Effect Marker, when the text does not say it plainly (ADR-0013). */
  effect?: FeatureEffect
  /** Its Feature Template (ADR-0019): `text` is rewritten from it when the Stat Block scales; everything else reads `text`. */
  template?: string
}

/** The sections of named features, in the order a stat block lists them. Lair actions feed the Lair Combatant (ADR-0013). */
export const FEATURE_SECTIONS = ['traits', 'actions', 'bonusActions', 'reactions', 'legendaryActions', 'lairActions'] as const
export type FeatureSection = (typeof FEATURE_SECTIONS)[number]

/** The lines between the ability scores and the traits, in stat block order. */
export const DETAIL_LINES = [
  'damageVulnerabilities',
  'damageResistances',
  'damageImmunities',
  'conditionImmunities',
  'senses',
  'languages',
  'challenge',
] as const
export type DetailLine = (typeof DETAIL_LINES)[number]

/** One kind of monster or NPC in the Library. */
export interface StatBlock extends Partial<Record<FeatureSection, StatBlockFeature[]>>, Partial<Record<DetailLine, string>> {
  id: string
  name: string
  size: CreatureSize
  /** The line under the name after the size, such as "humanoid (goblinoid), neutral evil". */
  type?: string
  ac: number
  /** What gives the AC, such as "leather armor, shield". */
  acNote?: string
  hp: number
  /** The Hit Dice, such as "2d6". */
  hpFormula?: string
  /** As written in a stat block, such as "30 ft., fly 60 ft.". */
  speed: string
  abilities?: AbilityScores
  /** Saving throw bonuses that differ from the ability modifier, such as `{ "dex": 4 }`. */
  savingThrows?: Partial<Record<Ability, number>>
  /** Skill bonuses, such as `{ "Stealth": 6 }`. */
  skills?: Record<string, number>
  /** How many legendary actions it takes per round; 3 when left out. */
  legendaryActionsPerRound?: number
  /** The initiative bonus a 2024 stat block prints, when it differs from the Dex modifier (ADR-0015). */
  initiativeBonus?: number
  /** `#rrggbb`. */
  colour?: string
  /** A path inside the Library folder, or a web URL still to be downloaded. */
  image?: string
  /** Free-text notes that fit no section. */
  text?: string
  /** Where it came from, such as "SRD 5.1 · CC-BY-4.0, via Open5e": book first, any detail after " · " (ADR-0021). */
  source?: string
}

/**
 * One of the DM's own Spells (ADR-0022): a spell's details, free `text`, and the area it places, with the same fields as a
 * feature's `effect`. It may have no area (ADR-0041): then it has neither `shape` nor `size`, and only what takes a
 * `WithArea<Spell>` can't have it. A Library Spell with the name of an SRD spell replaces it.
 */
export interface Spell extends Partial<FeatureEffect> {
  id: string
  name: string
  /** 0 to 9; 0 is a cantrip. */
  level?: number
  /** As `src/core/spellWording.ts` words it, such as "1 action", "1 bonus action", "1 reaction" or "10 minutes". */
  castingTime?: string
  /** Likewise, such as "120 ft", "Self" or "Touch". */
  range?: string
  /** The ability it is a save of, likewise, such as "Dex". */
  save?: string
  text?: string
  /** Where it came from, such as "XPHB · p. 274" or "SRD 5.2 · CC-BY-4.0, via Open5e"; unset for the DM's own (#124). */
  source?: string
  /** Whether it needs Concentration; unset means no. */
  concentration?: boolean
  /** Its own Marker Texture (#286); unset for its damage type's. */
  texture?: MarkerTexture
}

export interface LibraryEntryError {
  /** Position of the entry in its list: `statBlocks`, or `spells` for a Spell error. */
  index: number
  /** The entry's id or name when it has one, to tell the DM which entry is wrong. */
  label: string
  message: string
}

export type ParsedLibrary =
  | {
      ok: true
      statBlocks: StatBlock[]
      /** Stat Block entries that were skipped, and why. */
      errors: LibraryEntryError[]
      /** The Library's own Spells; empty for a Library without a `spells` list. */
      spells: Spell[]
      /** Spell entries that were skipped, and why. */
      spellErrors: LibraryEntryError[]
    }
  /** The whole file is unusable: not JSON, not a Library, or a newer schema. */
  | { ok: false; error: string }

/** A plain JSON object: not null and not an array. */
export const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

export function emptyLibraryJson(): string {
  return `${JSON.stringify({ schemaVersion: LIBRARY_SCHEMA_VERSION, statBlocks: [] }, null, 2)}\n`
}

export function parseLibrary(json: string): ParsedLibrary {
  let root: unknown
  try {
    root = JSON.parse(json)
  } catch (error) {
    return { ok: false, error: `${LIBRARY_FILE} is not valid JSON: ${(error as Error).message}` }
  }
  if (!isRecord(root)) return { ok: false, error: `${LIBRARY_FILE} must hold an object with schemaVersion and statBlocks` }
  if (root.schemaVersion !== LIBRARY_SCHEMA_VERSION) {
    const newer = typeof root.schemaVersion === 'number' && root.schemaVersion > LIBRARY_SCHEMA_VERSION
    return {
      ok: false,
      error: newer
        ? `${LIBRARY_FILE} uses schemaVersion ${root.schemaVersion}, made by a newer DnD Splitter`
        : `${LIBRARY_FILE} needs "schemaVersion": ${LIBRARY_SCHEMA_VERSION}`,
    }
  }
  if (!Array.isArray(root.statBlocks)) return { ok: false, error: `${LIBRARY_FILE} needs a "statBlocks" list` }
  if (root.spells !== undefined && !Array.isArray(root.spells)) return { ok: false, error: `"spells" in ${LIBRARY_FILE} must be a list` }

  // A Feature's bad template is left out, keeping the Feature as plain text, and reported like a skipped entry.
  const notes: LibraryEntryError[] = []
  const lenient = (entry: unknown, index: number) => readStatBlock(entry, (message) => notes.push({ index, label: entryLabel(entry, index), message }))
  const { entries: statBlocks, errors: skipped } = readEntries(root.statBlocks, lenient, 'Stat Block')
  const errors = [...skipped, ...notes.filter((n) => !skipped.some((e) => e.index === n.index))].sort((a, b) => a.index - b.index)
  const { entries: spells, errors: spellErrors } = readEntries(root.spells ?? [], readWrittenSpell, 'Spell')
  return { ok: true, statBlocks, errors, spells, spellErrors }
}

/** Reads each entry of a list, skipping and reporting the bad ones and any whose id is already taken. */
function readEntries<T extends { id: string }>(list: unknown[], read: (entry: unknown, index: number) => T | string, noun: string) {
  const entries: T[] = []
  const errors: LibraryEntryError[] = []
  const seen = new Set<string>()
  list.forEach((entry, index) => {
    const result = read(entry, index)
    const label = entryLabel(entry, index)
    if (typeof result === 'string') errors.push({ index, label, message: result })
    else if (seen.has(result.id)) errors.push({ index, label, message: `Another ${noun} already has the id "${result.id}"` })
    else {
      seen.add(result.id)
      entries.push(result)
    }
  })
  return { entries, errors }
}

function entryLabel(entry: unknown, index: number): string {
  if (isRecord(entry)) {
    if (typeof entry.id === 'string' && entry.id) return entry.id
    if (typeof entry.name === 'string' && entry.name) return entry.name
  }
  return `Entry ${index + 1}`
}

const isPositiveWhole = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value > 0
const isWhole = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value)

/** The ability modifier of a score, such as -1 for 8. */
export function abilityModifier(score: number): number {
  return Math.floor((score - 10) / 2)
}

/** A bonus as a stat block writes it: +4, +0, -1. */
export function formatBonus(bonus: number): string {
  return bonus < 0 ? `\u2212${-bonus}` : `+${bonus}`
}

/** A bonus as the DM types it and other formats store it, with a plain ASCII sign: +4, +0, -1. */
export function signedBonus(bonus: number): string {
  return bonus < 0 ? `-${-bonus}` : `+${bonus}`
}

export function capitalise(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1)
}

/** Experience points by challenge rating, as stat blocks print them next to the CR. */export const XP_BY_CR: Record<string, number> = {
  '0': 10, '1/8': 25, '1/4': 50, '1/2': 100, '1': 200, '2': 450, '3': 700, '4': 1100, '5': 1800, '6': 2300, '7': 2900,
  '8': 3900, '9': 5000, '10': 5900, '11': 7200, '12': 8400, '13': 10000, '14': 11500, '15': 13000, '16': 15000,
  '17': 18000, '18': 20000, '19': 22000, '20': 25000, '21': 33000, '22': 41000, '23': 50000, '24': 62000,
  '25': 75000, '26': 90000, '27': 105000, '28': 120000, '29': 135000, '30': 155000,
}

/** The optional fields beyond the basics, or what is wrong with one of them. */
function readDetails(entry: Record<string, unknown>, leaveOut?: (message: string) => void): Partial<StatBlock> | string {
  const details: Partial<StatBlock> = {}
  for (const key of ['type', 'acNote', 'hpFormula', ...DETAIL_LINES] as const) {
    const value = entry[key]
    if (value === undefined) continue
    if (typeof value !== 'string') return `"${key}" must be text`
    details[key] = value
  }
  if (entry.abilities !== undefined) {
    const abilities = entry.abilities
    if (!isRecord(abilities) || !ABILITIES.every((a) => isWhole(abilities[a]) && (abilities[a] as number) >= 1 && (abilities[a] as number) <= 30))
      return `"abilities" needs ${ABILITIES.join(', ')}, each a whole number from 1 to 30`
    details.abilities = Object.fromEntries(ABILITIES.map((a) => [a, abilities[a]])) as AbilityScores
  }
  if (entry.savingThrows !== undefined) {
    const saves = entry.savingThrows
    if (!isRecord(saves) || !Object.entries(saves).every(([k, v]) => (ABILITIES as readonly string[]).includes(k) && isWhole(v)))
      return `"savingThrows" must map ${ABILITIES.join(', ')} to whole-number bonuses`
    details.savingThrows = Object.fromEntries(ABILITIES.filter((a) => a in saves).map((a) => [a, saves[a]]))
  }
  if (entry.skills !== undefined) {
    const skills = entry.skills
    if (!isRecord(skills) || !Object.values(skills).every(isWhole)) return '"skills" must map skill names to whole-number bonuses'
    details.skills = { ...(skills as Record<string, number>) }
  }
  for (const section of FEATURE_SECTIONS) {
    const value = entry[section]
    if (value === undefined) continue
    if (!Array.isArray(value) || !value.every((f) => isRecord(f) && typeof f.name === 'string' && f.name.trim() && typeof f.text === 'string'))
      return `"${section}" must be a list of { "name", "text" }`
    const features: StatBlockFeature[] = []
    for (const f of value as Record<string, unknown>[]) {
      const feature: StatBlockFeature = { name: f.name as string, text: f.text as string }
      if (f.effect !== undefined) {
        const effect = readEffect(f.effect)
        if (typeof effect === 'string') return `"effect" of "${feature.name}": ${effect}`
        feature.effect = effect
      }
      if (f.template !== undefined) {
        const problem = typeof f.template === 'string' ? templateProblem(f.template) : 'must be text'
        if (!problem) feature.template = f.template as string
        else if (leaveOut) leaveOut(`"template" of "${feature.name}" left out: ${problem}`)
        else return `"template" of "${feature.name}": ${problem}`
      }
      features.push(feature)
    }
    details[section] = features
  }
  if (entry.legendaryActionsPerRound !== undefined) {
    if (!isPositiveWhole(entry.legendaryActionsPerRound)) return '"legendaryActionsPerRound" must be a whole number above 0'
    details.legendaryActionsPerRound = entry.legendaryActionsPerRound
  }
  if (entry.initiativeBonus !== undefined) {
    if (!isWhole(entry.initiativeBonus)) return '"initiativeBonus" must be a whole number'
    details.initiativeBonus = entry.initiativeBonus
  }
  return details
}

/** A feature's area effect, or what is wrong with it. */
export function readEffect(value: unknown): FeatureEffect | string {
  if (!isRecord(value)) return 'must be an object with "shape" and "size"'
  const area = readArea(value)
  if (typeof area === 'string') return area
  const rest = readDamageAndDuration(value)
  return typeof rest === 'string' ? rest : { ...area, ...rest }
}

function readArea({ shape, size, width }: Record<string, unknown>): SpellArea | string {
  if (!(AREA_SHAPES as readonly unknown[]).includes(shape)) return `"shape" must be one of ${AREA_SHAPES.join(', ')}`
  if (!isPositiveWhole(size)) return '"size" must be a whole number of feet above 0'
  if (width !== undefined && !isPositiveWhole(width)) return '"width" must be a whole number of feet above 0'
  return { shape: shape as SpellArea['shape'], size, ...(width !== undefined ? { width } : {}) }
}

function readDamageAndDuration({ damageType, duration }: Record<string, unknown>): Pick<FeatureEffect, 'damageType' | 'duration'> | string {
  if (damageType !== undefined && !isDamageType(damageType)) return '"damageType" must be a 5e damage type, such as "fire"'
  if (duration !== undefined && typeof duration !== 'string') return '"duration" must be text, such as "Up to 1 minute"'
  return { ...(damageType !== undefined ? { damageType } : {}), ...(duration !== undefined ? { duration } : {}) }
}

/** What text a Spell's details are, with an example for when one is not. */
const WORDED_DETAILS = { castingTime: '1 action', range: '120 ft', save: 'Dex' } as const
/** The details a Spell got with ADR-0041; a file from before may have any field of such a name. */
const SPELL_DETAIL_FIELDS = ['level', ...(Object.keys(WORDED_DETAILS) as (keyof typeof WORDED_DETAILS)[])] as const

/** What is wrong with one of a Spell's details; null for a good or a blank one. */
function detailProblem(field: (typeof SPELL_DETAIL_FIELDS)[number], value: unknown): string | null {
  if (value === undefined) return null
  if (field === 'level') return isWhole(value) && value >= 0 && value <= 9 ? null : '"level" must be a whole number from 0 (a cantrip) to 9'
  return typeof value === 'string' ? null : `"${field}" must be text, such as "${WORDED_DETAILS[field]}"`
}

/** The details of a Spell in the file that the app can't use. */
const unusableDetails = (entry: Record<string, unknown>) => SPELL_DETAIL_FIELDS.filter((field) => detailProblem(field, entry[field]))

/** A Spell's level, casting time, range and save, or what is wrong with one. A blank one is left out. */
function readSpellDetails(entry: Record<string, unknown>): Pick<Spell, (typeof SPELL_DETAIL_FIELDS)[number]> | string {
  const wrong = unusableDetails(entry).map((field) => detailProblem(field, entry[field]))
  if (wrong[0]) return wrong[0]
  return Object.fromEntries(SPELL_DETAIL_FIELDS.map((field) => [field, entry[field]]).filter(([, value]) => value !== undefined && String(value).trim()))
}

/** The Spell, or what is wrong with it. */
function readSpell(entry: unknown): Spell | string {
  if (!isRecord(entry)) return 'Must be an object'
  const { id, name, text, source, concentration } = entry
  if (typeof id !== 'string' || !id.trim()) return 'Needs an "id"'
  if (typeof name !== 'string' || !name.trim()) return 'Needs a "name"'
  if (text !== undefined && typeof text !== 'string') return '"text" must be text'
  if (source !== undefined && typeof source !== 'string') return '"source" must be text'
  if (concentration !== undefined && typeof concentration !== 'boolean') return '"concentration" must be true or false'
  // All of an area or none of it: half of one is a mistake in the file, not a Spell without an area.
  const area = [entry.shape, entry.size, entry.width].some((part) => part !== undefined) ? readArea(entry) : {}
  if (typeof area === 'string') return area
  const effect = readDamageAndDuration(entry)
  if (typeof effect === 'string') return effect
  const details = readSpellDetails(entry)
  if (typeof details === 'string') return details
  const texture = readMarkerTexture(entry.texture)
  return {
    id,
    name,
    ...area,
    ...effect,
    ...details,
    ...(text !== undefined ? { text } : {}),
    ...(source !== undefined ? { source } : {}),
    ...(concentration !== undefined ? { concentration } : {}),
    ...(texture ? { texture } : {}),
  }
}

/**
 * A Spell in a file, or what is wrong with it. A detail the app can't use is left out and the Spell kept, as an older app did with any field of
 * that name. It stays in the file, so this says nothing of it.
 */
function readWrittenSpell(entry: unknown): Spell | string {
  return readSpell(isRecord(entry) ? { ...entry, ...Object.fromEntries(unusableDetails(entry).map((field) => [field, undefined])) } : entry)
}

/**
 * The Stat Block, or what is wrong with it. With `leaveOut` (loading), a Feature's bad template is left out and
 * passed to it instead of failing the Stat Block; without (checking an edit), it fails.
 */
function readStatBlock(entry: unknown, leaveOut?: (message: string) => void): StatBlock | string {
  if (!isRecord(entry)) return 'Must be an object'
  const { id, name, size, ac, hp, speed, colour, image, text, source } = entry
  if (typeof id !== 'string' || !id.trim()) return 'Needs an "id"'
  if (typeof name !== 'string' || !name.trim()) return 'Needs a "name"'
  if (typeof size !== 'string' || !(CREATURE_SIZES as readonly string[]).includes(size)) return `"size" must be one of ${CREATURE_SIZES.join(', ')}`
  if (!isPositiveWhole(ac)) return '"ac" must be a whole number above 0'
  if (!isPositiveWhole(hp)) return '"hp" must be a whole number above 0'
  if (typeof speed !== 'string' || !speed.trim()) return 'Needs a "speed", such as "30 ft."'
  if (colour !== undefined && !isHexColour(colour)) return '"colour" must look like #rrggbb'
  if (image !== undefined && (typeof image !== 'string' || !isUsableImageRef(image))) return '"image" must be a web URL or a path inside the Library folder'
  if (text !== undefined && typeof text !== 'string') return '"text" must be text'
  if (source !== undefined && typeof source !== 'string') return '"source" must be text'
  const details = readDetails(entry, leaveOut)
  if (typeof details === 'string') return details
  const statBlock: StatBlock = { id, name, size: size as CreatureSize, ac, hp, speed, ...details }
  if (colour !== undefined) statBlock.colour = colour.toLowerCase()
  if (image !== undefined) statBlock.image = image
  if (text !== undefined) statBlock.text = text
  if (source !== undefined) statBlock.source = source
  return statBlock
}

export function isImageUrl(image: string): boolean {
  return /^https?:\/\//i.test(image)
}

/** A web URL, or a relative path that stays inside the Library folder. */
function isUsableImageRef(image: string): boolean {
  if (isImageUrl(image)) return true
  if (!image || image.startsWith('/') || image.startsWith('\\') || /^[a-z]:/i.test(image) || /^[a-z]+:/i.test(image)) return false
  return !image.split(/[\\/]/).includes('..')
}

/** Where a Stat Block's prepared Token Image lives, relative to the Library folder. */
export function preparedImagePath(statBlockId: string): string {
  return `${LIBRARY_IMAGES_DIR}/${statBlockId.replace(/[^\w-]+/g, '_')}.webp`
}

/**
 * Whether a Stat Block's image still has to be shrunk and stored as WebP in `images/` (ADR-0012): a web URL, or a
 * local file that is not a WebP inside `images/`.
 */
export function imageNeedsPreparing(image: string | undefined): boolean {
  if (!image) return false
  if (isImageUrl(image)) return true
  const normalised = image.replace(/\\/g, '/')
  return !(normalised.startsWith(`${LIBRARY_IMAGES_DIR}/`) && normalised.toLowerCase().endsWith('.webp'))
}

/**
 * Points one Stat Block's `image` at `path` and returns the new file text, keeping every other field and entry as
 * written, unknown fields included.
 */
export function withStatBlockImage(json: string, statBlockId: string, path: string): string {
  const root = JSON.parse(json) as Record<string, unknown>
  const entries = root.statBlocks as unknown[]
  const entry = entries.find((e) => isRecord(e) && e.id === statBlockId)
  if (!isRecord(entry)) throw new Error(`No Stat Block with the id "${statBlockId}"`)
  entry.image = path
  return `${JSON.stringify(root, null, 2)}\n`
}

/** The size to shrink an image to so its longest side is at most `max` pixels; never enlarges. */
export function fitWithin(width: number, height: number, max = 512): { width: number; height: number } {
  const longest = Math.max(width, height)
  if (longest <= max) return { width, height }
  const scale = max / longest
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/**
 * The centred square of a `width` x `height` image (from `sx`, `sy`, `side` across) and the size it is drawn at: at
 * most `max` px, never enlarged. A Condition Icon is cropped and shrunk this way (ADR-0032).
 */
export function centredSquare(width: number, height: number, max = 128): { sx: number; sy: number; side: number; size: number } {
  const side = Math.min(width, height)
  return { sx: Math.floor((width - side) / 2), sy: Math.floor((height - side) / 2), side, size: Math.min(side, max) }
}

/** Whether a text holds every word of `query`, in any order and ignoring case. */
export function wordMatcher(query: string): (text: string) => boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return (text) => {
    const lower = text.toLowerCase()
    return words.every((w) => lower.includes(w))
  }
}

/**
 * Orders found items by how well their name matches `query`: names that start with it, then those with words that start
 * with its words, then those that hold them anywhere, then items found by something else; A to Z within each.
 */
export function byNameMatch(query: string): (a: { name: string }, b: { name: string }) => number {
  const text = query.trim().toLowerCase()
  const words = text.split(/\s+/)
  const rank = (item: { name: string }) => {
    const name = item.name.toLowerCase()
    if (name.startsWith(text)) return 0
    const parts = name.split(/[^\p{L}\p{N}]+/u)
    if (words.every((w) => parts.some((part) => part.startsWith(w)))) return 1
    return words.every((w) => name.includes(w)) ? 2 : 3
  }
  return (a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)
}

/** The Library's search: every word must appear in the name or the type line, ignoring case (ADR-0023); the best name first. */
export function searchStatBlocks<T extends StatBlock>(statBlocks: T[], query: string): T[] {
  const matches = wordMatcher(query)
  return statBlocks.filter((s) => matches(`${s.name}\n${s.type ?? ''}`)).sort(byNameMatch(query))
}

// ---------------------------------------------------------------- Library filters (ADR-0023)
//
// Each filter is read from text the Stat Block already holds: the type line, `challenge`, `size` and `source`.

/** The 14 5e creature types, A to Z. */
export const CREATURE_TYPES = [
  'aberration',
  'beast',
  'celestial',
  'construct',
  'dragon',
  'elemental',
  'fey',
  'fiend',
  'giant',
  'humanoid',
  'monstrosity',
  'ooze',
  'plant',
  'undead',
] as const
export type CreatureType = (typeof CREATURE_TYPES)[number] | 'Other'

const TYPE_BY_WORD = new Map<string, CreatureType>(
  CREATURE_TYPES.flatMap((t) => [
    [t, t],
    [t === 'monstrosity' ? 'monstrosities' : `${t}s`, t],
  ]),
)

/**
 * The Creature Type: the first of the 14 types that appears as a word, singular or plural, in the type line before its
 * first comma, so "swarm of Tiny beasts" is a beast; "Other" when none does.
 */
export function creatureType(statBlock: Pick<StatBlock, 'type'>): CreatureType {
  // Words are split on spaces and brackets only, so "half-dragon humanoid" is a humanoid, not a dragon.
  const words = (statBlock.type ?? '').split(',')[0]!.toLowerCase().split(/[\s()]+/)
  for (const word of words) {
    const type = TYPE_BY_WORD.get(word)
    if (type) return type
  }
  return 'Other'
}

/** Every 5e CR, as a number: 0, 1/8, 1/4, 1/2, then 1 to 30. */
export const CR_VALUES: readonly number[] = [0, 0.125, 0.25, 0.5, ...Array.from({ length: 30 }, (_, i) => i + 1)]

const CR_FRACTIONS: Record<string, number> = { '1/8': 0.125, '1/4': 0.25, '1/2': 0.5 }
/** Improved Initiative stores a numeric Challenge as text, so 1/8 arrives as "0.125". */
const CR_DECIMALS: Record<string, number> = { '0.125': 0.125, '0.25': 0.25, '0.5': 0.5 }

/** A CR as 5e books print it: "1/8", "5". */
export function crLabel(cr: number): string {
  return Object.keys(CR_FRACTIONS).find((f) => CR_FRACTIONS[f] === cr) ?? String(cr)
}

/**
 * The CR at the start of `challenge`, such as 0.25 for "1/4 (50 XP)" or "0.25"; null when there is none to read. The
 * CR must be followed by a space, "(" or the end, so "30.5" or "5-6" are not read as 30 or 5.
 */
export function challengeRating(statBlock: Pick<StatBlock, 'challenge'>): number | null {
  const match = /^\s*(\d+(?:\/\d+|\.\d+)?)(?=\s|\(|$)/.exec(statBlock.challenge ?? '')
  if (!match) return null
  const text = match[1]!
  const cr = CR_FRACTIONS[text] ?? CR_DECIMALS[text] ?? (/^\d+$/.test(text) ? Number(text) : NaN)
  return CR_VALUES.includes(cr) ? cr : null
}

/** The part of `source` before the first " · ", such as "SRD 5.1"; null when the Stat Block has no source. */
export function sourceGroup(statBlock: Pick<StatBlock, 'source'>): string | null {
  return statBlock.source?.split(' · ')[0]!.trim() || null
}

/** The Library filters (ADR-0023). An empty list or a null bound is a filter that is off. */
export interface LibraryFilters {
  types: CreatureType[]
  /** The lowest and highest CR shown, from `CR_VALUES`. */
  crMin: number | null
  crMax: number | null
  sizes: CreatureSize[]
  /** Source groups, as `sourceGroup` reads them; null picks the Stat Blocks with no source. */
  sources: (string | null)[]
}

export const NO_FILTERS: LibraryFilters = { types: [], crMin: null, crMax: null, sizes: [], sources: [] }

/** How many of the four filters are on: Creature Type, CR range, size and Source. */
export function activeFilterCount(filters: LibraryFilters): number {
  const crRange = filters.crMin !== null || filters.crMax !== null
  return [filters.types.length > 0, crRange, filters.sizes.length > 0, filters.sources.length > 0].filter(Boolean).length
}

export interface FilterOption<V> {
  value: V
  count: number
}

/**
 * What the Creature Type and Source checklists offer: only the values in the Library, each with how many Stat Blocks
 * have it. Types are A to Z and Sources most used first (ties A to Z); "Other" and no source come last.
 */
export function filterOptions(statBlocks: StatBlock[]): { types: FilterOption<CreatureType>[]; sources: FilterOption<string | null>[] } {
  const count = <V>(values: V[]) => {
    const counts = new Map<V, number>()
    for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1)
    return [...counts].map(([value, count]) => ({ value, count }))
  }
  const types = count(statBlocks.map(creatureType)).sort(
    (a, b) => Number(a.value === 'Other') - Number(b.value === 'Other') || a.value.localeCompare(b.value),
  )
  const sources = count(statBlocks.map(sourceGroup)).sort(
    (a, b) => Number(a.value === null) - Number(b.value === null) || b.count - a.count || (a.value ?? '').localeCompare(b.value ?? ''),
  )
  return { types, sources }
}

/**
 * The Stat Blocks the filters show, in the order given. Picks within one filter are OR, filters together AND. A Stat
 * Block whose CR cannot be read is shown only while no CR range is set. A range picked high to low is read low to high.
 */
export function filterStatBlocks<T extends StatBlock>(statBlocks: T[], filters: LibraryFilters): T[] {
  const { types, sizes, sources } = filters
  const swapped = filters.crMin !== null && filters.crMax !== null && filters.crMin > filters.crMax
  const crMin = swapped ? filters.crMax : filters.crMin
  const crMax = swapped ? filters.crMin : filters.crMax
  return statBlocks.filter((s) => {
    if (types.length > 0 && !types.includes(creatureType(s))) return false
    if (sizes.length > 0 && !sizes.includes(s.size)) return false
    if (sources.length > 0 && !sources.includes(sourceGroup(s))) return false
    if (crMin !== null || crMax !== null) {
      const cr = challengeRating(s)
      if (cr === null || (crMin !== null && cr < crMin) || (crMax !== null && cr > crMax)) return false
    }
    return true
  })
}

// ---------------------------------------------------------------- writing the Library
//
// Every change below takes the current `library.json` text and returns the new text. Entries are changed as written
// in the file, so unknown fields, and entries that were skipped on loading, stay as they are. A changed or added
// Stat Block goes through the same checks as loading, so the app never writes a Library it cannot read.

/** What `addStatBlocks` did: the new file text, which Stat Blocks went in and under what id and name, and which not. */
export interface AddedStatBlocks {
  json: string
  added: { id: string; name: string }[]
  rejected: LibraryEntryError[]
}

/** Checks one Stat Block the way loading does: the Stat Block as the app reads it, or what is wrong with it. */
export function validateStatBlock(entry: unknown): StatBlock | string {
  return readStatBlock(entry)
}

interface LibraryRoot extends Record<string, unknown> {
  statBlocks: unknown[]
}

/** The file's top level, ready to change; throws when the file cannot be read as a Library at all. */
function editableRoot(json: string): LibraryRoot {
  const parsed = parseLibrary(json)
  if (!parsed.ok) throw new Error(parsed.error)
  return JSON.parse(json) as LibraryRoot
}

const serialise = (root: LibraryRoot) => `${JSON.stringify(root, null, 2)}\n`

const entryField = (entry: unknown, field: 'id' | 'name'): string | undefined =>
  isRecord(entry) && typeof entry[field] === 'string' ? (entry[field] as string) : undefined

/** An id for a Stat Block made from its name, such as "young-red-dragon": lower case, words joined by dashes. */
export function idFromName(name: string): string {
  return (
    name
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'stat-block'
  )
}

/** `base`, or `base-2`, `base-3`… whichever is not taken yet. */
export function freeId(base: string, taken: Set<string>): string {
  if (!taken.has(base)) return base
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`
}

/** `name` when no Stat Block has it yet (ignoring case), else `name (copy)`, `name (copy 2)`… */
function freeName(name: string, taken: Set<string>): string {
  const free = (candidate: string) => !taken.has(candidate.toLowerCase())
  if (free(name)) return name
  const base = name.replace(/ \(copy(?: \d+)?\)$/, '')
  if (free(`${base} (copy)`)) return `${base} (copy)`
  for (let n = 2; ; n++) if (free(`${base} (copy ${n})`)) return `${base} (copy ${n})`
}

/**
 * Adds Stat Blocks to the end of the Library, as the editor and the importers do. A Stat Block whose name is taken
 * is added as a copy, never replacing the one there; its id is kept when free and otherwise made from its name.
 * An invalid Stat Block is rejected with the message loading would give, and the others are still added.
 */
export function addStatBlocks(json: string, entries: unknown[]): AddedStatBlocks {
  const root = editableRoot(json)
  const add = adderTo(root)
  const added: AddedStatBlocks['added'] = []
  const rejected: LibraryEntryError[] = []
  entries.forEach((entry, index) => {
    const result = add(entry)
    if (typeof result === 'string') rejected.push({ index, label: entryLabel(entry, index), message: result })
    else added.push({ id: result.id, name: result.name })
  })
  return { json: serialise(root), added, rejected }
}

/**
 * Free names and ids among `list`'s entries: `pick` gives `name`, or a "(copy)" of it, that no entry has (ignoring
 * case) and `givenId` when free, else an id made from the name; `take` marks them used.
 */
function freeNamesIn(list: unknown[]) {
  const ids = new Set(list.map((e) => entryField(e, 'id')).filter((id): id is string => !!id))
  const names = new Set(list.map((e) => entryField(e, 'name')?.toLowerCase()).filter((n): n is string => !!n))
  return {
    pick(name: string, givenId?: unknown): { name: string; id: string } {
      const free = freeName(name.trim(), names)
      return { name: free, id: typeof givenId === 'string' && givenId.trim() && !ids.has(givenId) ? givenId : freeId(idFromName(free), ids) }
    },
    take({ name, id }: { name: string; id: string }) {
      ids.add(id)
      names.add(name.toLowerCase())
    },
  }
}

/** Adds one entry to the end of `root` under a free name and id: the Stat Block as added, or why it was not. */
function adderTo(root: LibraryRoot): (entry: unknown) => StatBlock | string {
  const free = freeNamesIn(root.statBlocks)
  return (entry) => {
    if (!isRecord(entry)) return 'Must be an object'
    const named = typeof entry.name === 'string' ? free.pick(entry.name, entry.id) : { name: entry.name, id: entry.id }
    const checked = readStatBlock({ ...entry, ...named })
    if (typeof checked === 'string') return checked
    root.statBlocks.push({ ...checked, ...unknownFields(entry) })
    free.take(checked)
    return checked
  }
}

/** The fields the duplicate rule leaves out: they say where a Stat Block is or came from, not what the monster is. */
const NOT_COMPARED: readonly string[] = ['id', 'source', 'image']

/** JSON with object keys sorted, so two equal values give the same text whatever order their fields were written in. */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (isRecord(value))
    return `{${Object.keys(value)
      .filter((key) => value[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(',')}}`
  return JSON.stringify(value)
}

/** The text two Stat Blocks share exactly when they are the same monster under the duplicate rule. */
function comparable(statBlock: StatBlock): string {
  const fields = Object.fromEntries(Object.entries(statBlock).filter(([key]) => !NOT_COMPARED.includes(key)))
  return canonicalJson({ ...fields, name: withoutCopySuffix(statBlock.name).toLowerCase() })
}

const withoutCopySuffix = (name: string) => name.replace(/ \(copy(?: \d+)?\)$/, '')

/**
 * The duplicate rule every import follows (ADR-0020, ADR-0021): two Stat Blocks are identical when every field is the
 * same apart from `id`, `source` and `image`, and names match ignoring case and a "(copy)" this rule added. So an SRD
 * Goblin imported from a file before `source` existed is still the same as one from Open5e, a Token Image already
 * stored does not make it differ from its web URL, and importing again never adds a second copy of the same thing.
 */
export function sameStatBlock(a: StatBlock, b: StatBlock): boolean {
  return comparable(a) === comparable(b)
}

/** What an import did with one entry. */
export type ImportOutcome =
  | { kind: 'added'; id: string; name: string }
  /** Identical to the Stat Block with this id, so not added. */
  | { kind: 'already'; id: string }
  /** Identical to the Stat Block with this id, so not added, but that Stat Block had no `source` and took this one's (ADR-0023). */
  | { kind: 'sourceAdded'; id: string }
  /** The same as the Spell with this id, so not added, but that Spell lacked these and took this one's (ADR-0041). */
  | { kind: 'filledIn'; id: string; filled: (keyof Fillable)[] }
  | { kind: 'rejected'; message: string }

/** The skip reasons an import reports for an entry that is already in the Library and brings no details. */
export const DUPLICATE_REASONS: Record<Extract<ImportOutcome['kind'], 'already' | 'sourceAdded'>, string> = {
  already: 'Already in the Library',
  sourceAdded: 'Already in the Library, source added',
}

/**
 * Adds imported Stat Blocks to the Library under the duplicate rule (ADR-0020): an entry identical to a Stat Block
 * already there (or added earlier in the same import) is skipped, filling in that Stat Block's `source` when it has
 * none (reported as `sourceAdded`, ADR-0023); one that differs but has a taken name is added as a copy; an invalid one is rejected with the loading message.
 */
export function importStatBlocks(json: string, entries: unknown[]): { json: string; outcomes: ImportOutcome[] } {
  const root = editableRoot(json)
  const add = adderTo(root)
  const known = new Map(root.statBlocks.map((entry) => [entry, readStatBlock(entry)] as const))
  const outcomes = entries.map((entry): ImportOutcome => {
    if (!isRecord(entry)) return { kind: 'rejected', message: 'Must be an object' }
    const checked = readStatBlock({ ...entry, id: 'import', name: typeof entry.name === 'string' ? entry.name.trim() : entry.name })
    if (typeof checked === 'string') return { kind: 'rejected', message: checked }
    for (const [written, existing] of known) {
      if (typeof existing === 'string' || !sameStatBlock(existing, checked)) continue
      if (existing.source === undefined && checked.source !== undefined) {
        ;(written as Record<string, unknown>).source = checked.source
        existing.source = checked.source
        return { kind: 'sourceAdded', id: existing.id }
      }
      return { kind: 'already', id: existing.id }
    }
    const added = add(entry)
    if (typeof added === 'string') return { kind: 'rejected', message: added }
    known.set(root.statBlocks[root.statBlocks.length - 1], added)
    return { kind: 'added', id: added.id, name: added.name }
  })
  return { json: serialise(root), outcomes }
}

/** Lair Actions (ADR-0031) without an id: a Project's lair actions under one heading, with the Source they will get in the Library. */
export type LairActionsEntry = Omit<LairActions, 'id'> & { source?: string }

/** What a Project holds that the Library may lack (ADR-0036): its Tokens' Stat Blocks and its lair actions by heading. */
export interface ProjectItems {
  statBlocks: StatBlock[]
  lairActions: LairActionsEntry[]
}

/**
 * What an opened Project gives the Library (ADR-0036, ADR-0025): its name, each Token Stat Block once with its Token
 * Image's id, its lair actions by heading, and its Custom Conditions. Read from a Project file, so not trusted.
 */
export interface ProjectLibraryItems extends Pick<ProjectItems, 'lairActions'> {
  projectName: string
  statBlocks: { statBlock: Omit<StatBlock, 'image'>; imageId?: string }[]
  customConditions: CustomCondition[]
}

/** A Project item named like a Library one but different: the DM picks in the Resolve duplicates window. */
export type LibraryClash =
  | { kind: 'statBlock'; library: StatBlock; project: StatBlock }
  | { kind: 'lairActions'; library: LairActions; project: LairActionsEntry }

/** Resolve duplicates: Keep both adds the Project's as "Name (copy)"; Replace puts it in place of the Library's. */
export type ClashChoice = 'keepBoth' | 'skip' | 'replace'

const nameKey = (name: string) => withoutCopySuffix(name.trim()).toLowerCase()

/** The text two lair action lists share exactly when they are the same: names as the duplicate rule compares them. */
const comparableLair = (name: string, actions: readonly { name: string; text: string }[]) =>
  canonicalJson({ name: nameKey(name), actions: actions.map((a) => ({ name: a.name.trim(), text: a.text })) })

function groupBy<T>(list: readonly T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const item of list) {
    const key = keyOf(item)
    const group = groups.get(key)
    if (group) group.push(item)
    else groups.set(key, [item])
  }
  return groups
}

/**
 * Opening a Project (ADR-0036): which of its Stat Blocks and lair action lists the Library lacks. One pass over the
 * Library groups it by name in a Map, then one pass over the Project looks each item up there and compares content
 * fingerprints (ADR-0020's rule) only within that name, so the cost grows with the sum of both, not their product. Identical items are skipped, new
 * ones go to `add` with the Source "Project · <name>", and a different one under a Library name is a clash. The
 * Project's items are checked as loading checks the Library's; one it would refuse is skipped.
 */
export function projectIntake(json: string, projectName: string, items: ProjectItems): { add: ProjectItems; clashes: LibraryClash[] } {
  const parsed = parseLibrary(json)
  if (!parsed.ok) throw new Error(parsed.error)
  const source = `Project · ${projectName}`
  const add: ProjectItems = { statBlocks: [], lairActions: [] }
  const clashes: LibraryClash[] = []

  // Identical items share a name, so the Library is only grouped by name here; fingerprints are made for the few
  // Library items named like a Project item, never for the whole Library.
  const byName = groupBy(parsed.statBlocks, (s) => nameKey(s.name))
  const seen = new Set<string>()
  const statBlocks: StatBlock[] = []
  for (const entry of items.statBlocks) {
    const statBlock = readStatBlock(entry, () => {})
    if (typeof statBlock === 'string') continue
    statBlocks.push(statBlock)
    const key = comparable(statBlock)
    if (seen.has(key)) continue
    seen.add(key)
    const named = byName.get(nameKey(statBlock.name)) ?? []
    if (named.some((s) => comparable(s) === key)) continue
    const project = { ...statBlock, source }
    if (named.length) clashes.push({ kind: 'statBlock', library: named[0]!, project })
    else add.statBlocks.push(project)
  }

  if (!items.lairActions.length) return { add, clashes }
  // A Stat Block's own lair actions count as Library ones, so lair actions added to a Project from a Stat Block are not doubled.
  const lairByName = groupBy(readLairActions(json).lairActions, (l) => nameKey(l.name))
  const ownLairs = groupBy(
    [...parsed.statBlocks, ...statBlocks].filter((s) => s.lairActions?.length),
    (s) => nameKey(s.name),
  )
  const seenLair = new Set<string>()
  for (const entry of items.lairActions) {
    const checked = checkLairActions(isRecord(entry) ? { ...entry, id: 'project' } : entry)
    if (typeof checked === 'string') continue
    const { name, actions } = checked
    const key = comparableLair(name, actions)
    if (seenLair.has(key)) continue
    seenLair.add(key)
    const named = lairByName.get(nameKey(name)) ?? []
    if (named.some((l) => comparableLair(l.name, l.actions) === key)) continue
    if (ownLairs.get(nameKey(name))?.some((s) => comparableLair(s.name, s.lairActions!) === key)) continue
    const project = { name, actions, source }
    if (named.length) clashes.push({ kind: 'lairActions', library: named[0]!, project })
    else add.lairActions.push(project)
  }
  return { add, clashes }
}

/**
 * Writes what `projectIntake` found into the Library text: `items` added as they are (a taken name as a copy), and each
 * resolved clash as the DM chose. Replace keeps the Library item's id and name, so Library references still find it.
 * Returns the new text and how many items went in.
 */
export function addFromProject(json: string, items: ProjectItems, resolved: { clash: LibraryClash; choice: ClashChoice }[] = []): { json: string; added: number } {
  const root = editableRoot(json)
  const addStatBlock = adderTo(root)
  if (!Array.isArray(root.lairActions)) root.lairActions = []
  const lairList = root.lairActions as unknown[]
  const lairNames = freeNamesIn(lairList)
  const addLair = (lair: LairActionsEntry) => {
    const named = lairNames.pick(lair.name)
    lairList.push({ ...lair, ...named })
    lairNames.take(named)
  }
  let added = 0
  for (const statBlock of items.statBlocks) if (typeof addStatBlock(statBlock) !== 'string') added++
  for (const lair of items.lairActions) {
    addLair(lair)
    added++
  }
  for (const { clash, choice } of resolved) {
    if (choice === 'skip') continue
    const index = choice === 'replace' ? (clash.kind === 'statBlock' ? root.statBlocks : lairList).findIndex((e) => entryField(e, 'id') === clash.library.id) : -1
    if (index >= 0 && clash.kind === 'statBlock') {
      const { library, project } = clash
      const checked = readStatBlock({ ...project, id: library.id, name: library.name, image: project.image ?? library.image })
      if (typeof checked === 'string') continue
      const existing = root.statBlocks[index]
      root.statBlocks[index] = { ...checked, ...(isRecord(existing) ? unknownFields(existing) : {}) }
      added++
    } else if (index >= 0 && clash.kind === 'lairActions') {
      lairList[index] = { ...(lairList[index] as object), ...clash.project, id: clash.library.id, name: clash.library.name }
      added++
    } else if (clash.kind === 'statBlock') {
      if (typeof addStatBlock(clash.project) !== 'string') added++
    } else {
      addLair(clash.project)
      added++
    }
  }
  if (!lairList.length) delete root.lairActions
  return { json: serialise(root), added }
}

/** Every field the Library Schema defines; any other field in an entry is kept as written. */
const SCHEMA_FIELDS: readonly string[] = [
  'id',
  'name',
  'size',
  'type',
  'ac',
  'acNote',
  'hp',
  'hpFormula',
  'speed',
  'abilities',
  'savingThrows',
  'skills',
  ...DETAIL_LINES,
  ...FEATURE_SECTIONS,
  'legendaryActionsPerRound',
  'initiativeBonus',
  'colour',
  'image',
  'text',
  'source',
]

const unknownFields = (entry: Record<string, unknown>) => Object.fromEntries(Object.entries(entry).filter(([key]) => !SCHEMA_FIELDS.includes(key)))

function indexOfStatBlock(root: LibraryRoot, id: string): number {
  const index = root.statBlocks.findIndex((e) => entryField(e, 'id') === id)
  if (index < 0) throw new Error(`No Stat Block with the id "${id}"`)
  return index
}

/**
 * Replaces a Stat Block with what the editor holds. Its id stays, a schema field the edit leaves out is removed, and
 * fields outside the schema are kept. Throws, writing nothing, when the edit is invalid.
 */
export function updateStatBlock(json: string, id: string, edited: unknown): string {
  const root = editableRoot(json)
  const index = indexOfStatBlock(root, id)
  if (!isRecord(edited)) throw new Error('Must be an object')
  const checked = readStatBlock({ ...edited, id })
  if (typeof checked === 'string') throw new Error(checked)
  const existing = root.statBlocks[index]
  root.statBlocks[index] = { ...checked, ...(isRecord(existing) ? unknownFields(existing) : {}) }
  return serialise(root)
}

/** Adds a copy of a Stat Block, unknown fields and all, named as a copy; returns the new text and the copy's id. */
export function duplicateStatBlock(json: string, id: string): { json: string; id: string } {
  const root = editableRoot(json)
  const original = root.statBlocks[indexOfStatBlock(root, id)]
  const { id: _id, ...copy } = original as Record<string, unknown>
  const result = addStatBlocks(json, [copy])
  if (result.rejected.length) throw new Error(result.rejected[0].message)
  return { json: result.json, id: result.added[0].id }
}

/** Removes a Stat Block from the Library. */
export function deleteStatBlock(json: string, id: string): string {
  const root = editableRoot(json)
  root.statBlocks.splice(indexOfStatBlock(root, id), 1)
  return serialise(root)
}

// ---------------------------------------------------------------- writing Library Spells
//
// Like the Stat Block changes above: each takes the `library.json` text and returns the new text, changing only the
// `spells` list (added when the file has none) and keeping unknown fields as written. An invalid Spell throws and
// nothing is written. Two Library Spells share a name (ignoring case) only when their sources differ (#124), so the
// Spell search can tell them apart by source.

const SPELL_FIELDS: readonly string[] = ['id', 'name', 'shape', 'size', 'width', 'damageType', 'duration', ...SPELL_DETAIL_FIELDS, 'text', 'source', 'concentration', 'texture']

/** Checks one Spell the way loading does: the Spell as the app reads it, or what is wrong with it. */
export function validateSpell(entry: unknown): Spell | string {
  return readSpell(entry)
}

function spellList(root: LibraryRoot): unknown[] {
  if (!Array.isArray(root.spells)) root.spells = []
  return root.spells as unknown[]
}

/** What reading a Spell gave, or throws when it is invalid. */
function soundSpell(checked: Spell | string): Spell {
  if (typeof checked === 'string') throw new Error(checked)
  return checked
}

/** The checked Spell, or throws when it is invalid or another Library Spell (not `exceptId`) has its name and source. */
function checkedSpell(spells: unknown[], entry: Record<string, unknown>, exceptId?: string): Spell {
  const checked = soundSpell(readSpell(entry))
  const key = spellKey(checked.name)
  const clash = spells.find((e) => {
    const name = entryField(e, 'name')
    const source = isRecord(e) && typeof e.source === 'string' ? e.source : undefined
    return entryField(e, 'id') !== exceptId && name !== undefined && spellKey(name) === key && source === checked.source
  })
  if (clash) throw new Error(`Another Spell is already called "${entryField(clash, 'name')}"`)
  return checked
}

function indexOfSpell(spells: unknown[], id: string): number {
  const index = spells.findIndex((e) => entryField(e, 'id') === id)
  if (index < 0) throw new Error(`No Spell with the id "${id}"`)
  return index
}

const unknownSpellFields = (entry: unknown) =>
  isRecord(entry) ? Object.fromEntries(Object.entries(entry).filter(([key]) => !SPELL_FIELDS.includes(key))) : {}

/** The details of a Spell in the file that the app can't use and that `spell` doesn't say, as they are written. */
const unusableLeft = (entry: unknown, spell: Spell) =>
  isRecord(entry) ? Object.fromEntries(unusableDetails(entry).filter((field) => spell[field] === undefined).map((field) => [field, entry[field]])) : {}

/**
 * Adds a Spell to the end of the Library's `spells` list, with an id made from its name (`mist`, `mist-2`…). Returns
 * the new file text and the id. Throws when the Spell is invalid or another Library Spell has its name.
 */
export function addSpell(json: string, fields: unknown): { json: string; id: string } {
  const root = editableRoot(json)
  const spells = spellList(root)
  if (!isRecord(fields)) throw new Error('Must be an object')
  const ids = new Set(spells.map((e) => entryField(e, 'id')).filter((id): id is string => !!id))
  const id = freeId(typeof fields.name === 'string' ? idFromName(fields.name) : 'spell', ids)
  const checked = checkedSpell(spells, { ...fields, id })
  spells.push({ ...checked, ...(isPutBack(fields.texture) ? { texture: PUT_BACK } : {}), ...unknownSpellFields(fields) })
  return { json: serialise(root), id }
}

/**
 * Replaces a Spell with what the editor holds. Its id stays, a schema field the edit leaves out is removed, and
 * fields outside the schema are kept, as is a detail the app can't use, which the editor does not show. Only `PUT_BACK` takes its `texture` off, for good (#447): an edit that leaves it
 * out does not change it. Throws, writing nothing, when the edit is invalid or its name is taken.
 */
export function updateSpell(json: string, id: string, edited: unknown): string {
  const root = editableRoot(json)
  const spells = spellList(root)
  const index = indexOfSpell(spells, id)
  if (!isRecord(edited)) throw new Error('Must be an object')
  const checked = checkedSpell(spells, { ...edited, id }, id)
  const { texture: old } = spells[index] as { texture?: unknown }
  const texture = isPutBack(edited.texture) ? PUT_BACK : edited.texture === undefined ? old : checked.texture
  spells[index] = { ...checked, ...(texture ? { texture } : {}), ...unusableLeft(spells[index], checked), ...unknownSpellFields(spells[index]) }
  return serialise(root)
}

/**
 * Whether an imported Spell says nothing else than `known`, a Library Spell of its name or the built-in one: in its area (a Line's
 * missing width as 5), damage type, details (by what they say, ADR-0041) and text. What the import leaves blank is no difference, nor
 * is a detail or text that `known` leaves blank; an area or damage type that only the import has is one, as it would be placed otherwise.
 */
function saysTheSame(known: Spell, imported: Spell): boolean {
  const widthOf = (s: Spell) => (s.shape === 'line' ? (s.width ?? 5) : undefined)
  const [text, importedText] = [known.text?.trim(), imported.text?.trim()]
  return (
    (!hasArea(imported) || (known.shape === imported.shape && known.size === imported.size && widthOf(known) === widthOf(imported))) &&
    (!imported.damageType || known.damageType === imported.damageType) &&
    sameWhereBothSay(known, imported) &&
    (!text || !importedText || text === importedText)
  )
}

/** An imported Spell that will replace the built-in one of its name: with that one's area when it has none, so it can still be placed, and with all of it, its look too, when they say the same (ADR-0041). */
function overBuiltIn({ id: _id, kind: _kind, source: _source, ...builtIn }: (typeof SRD_SPELLS)[number], imported: Spell, same: boolean): Spell {
  if (same) return { ...builtIn, ...imported }
  const { shape, size, width, damageType } = builtIn
  return hasArea(imported) ? imported : { shape, size, ...(width ? { width } : {}), ...(damageType ? { damageType } : {}), ...imported }
}

/**
 * Adds imported Spells to the Library under the same-name rule (ADR-0028, ADR-0041): a Spell that tells nothing a Library Spell of its
 * name (or one added earlier in the same import) does not, or only a text the built-in SRD 5.1 one does not, is skipped as `already`.
 * One that says the same as the Library's of its name and source fills in the details that one lacks; an import without a source,
 * which not every format has, fills in the first that says the same. Any other is added as its own entry, keeping its name and
 * source, with an id made from its name. An invalid one is rejected with the loading message.
 */
export function importSpells(json: string, entries: unknown[]): { json: string; outcomes: ImportOutcome[] } {
  const root = editableRoot(json)
  const spells = spellList(root)
  const known = spells.flatMap((entry, at) => {
    const spell = readWrittenSpell(entry)
    return typeof spell === 'string' ? [] : [{ spell, at }]
  })
  const byName = groupBy(known, ({ spell }) => spellKey(spell.name))
  const ids = new Set(spells.map((e) => entryField(e, 'id')).filter((id): id is string => !!id))
  const srd = new Map(SRD_SPELLS.map((s) => [spellKey(s.name), s]))
  const outcomes = entries.map((entry): ImportOutcome => {
    if (!isRecord(entry)) return { kind: 'rejected', message: 'Must be an object' }
    const name = typeof entry.name === 'string' ? entry.name.trim() : entry.name
    const id = freeId(typeof name === 'string' ? idFromName(name) : 'spell', ids)
    const checked = readWrittenSpell({ ...entry, id, name })
    if (typeof checked === 'string') return { kind: 'rejected', message: checked }
    const key = spellKey(checked.name)
    const named = byName.get(key) ?? []
    const same = named.filter(({ spell }) => saysTheSame(spell, checked)).map((one) => ({ one, filling: fillsIn(one.spell, checked) }))
    const already = same.find(({ filling }) => !Object.keys(filling).length)
    if (already) return { kind: 'already', id: already.one.spell.id }
    const fill = same.find(({ one }) => checked.source === undefined || one.spell.source === checked.source)
    if (fill) {
      const { one, filling } = fill
      spells[one.at] = { ...(spells[one.at] as object), ...filling }
      one.spell = { ...one.spell, ...filling }
      return { kind: 'filledIn', id: one.spell.id, filled: Object.keys(filling) as (keyof Fillable)[] }
    }
    const builtIn = srd.get(key)
    const sameBuiltIn = !!builtIn && saysTheSame(builtIn, checked)
    if (sameBuiltIn && !Object.keys(fillsIn(builtIn, checked)).some((filled) => filled !== 'text')) return { kind: 'already', id: builtIn.id }
    const spell = builtIn ? overBuiltIn(builtIn, checked, sameBuiltIn) : checked
    byName.set(key, [...named, { spell, at: spells.length }])
    spells.push({ ...spell, ...unknownSpellFields(entry) })
    ids.add(id)
    return { kind: 'added', id, name: checked.name }
  })
  return { json: serialise(root), outcomes }
}

/**
 * One of several changes at once to the Library's Spells (ADR-0041). `id` is a Library Spell's or a built-in one's, which then gets a
 * Library Spell in its place, with its area and its look, and the Source of `told`. To fill in takes of `told` what the Spell leaves
 * blank; to replace takes all its details, and the text only for a Spell without one.
 */
export type SpellChange = { kind: 'add'; spell: Omit<Spell, 'id'> } | { kind: 'fillIn' | 'replace'; id: string; told: Omit<Spell, 'id'> }

/**
 * Makes all changes, in order: the new text, or the same one when there are none, and the id of the Library Spell each change made or
 * changed. Throws, writing nothing, when one can't be made, such as of a Spell that is gone.
 */
export function changeSpells(json: string, changes: SpellChange[]): { json: string; ids: string[] } {
  if (!changes.length) return { json, ids: [] }
  const root = editableRoot(json)
  const spells = spellList(root)
  const taken = new Set(spells.map((e) => entryField(e, 'id')).filter((id): id is string => !!id))
  const add = (fields: Omit<Spell, 'id'>): string => {
    const id = freeId(idFromName(fields.name), taken)
    spells.push(checkedSpell(spells, { ...fields, id }))
    taken.add(id)
    return id
  }
  const inPlaceOf = ({ id: _id, kind: _kind, ...builtIn }: (typeof SRD_SPELLS)[number], source: string | undefined): string => {
    const made = spells.map(readWrittenSpell).find((spell): spell is Spell => typeof spell !== 'string' && spellKey(spell.name) === spellKey(builtIn.name))
    return made?.id ?? add({ ...builtIn, source })
  }
  const ids = changes.map((change) => {
    if (change.kind === 'add') return add(change.spell)
    const { kind, told } = change
    const builtIn = SRD_SPELLS.find((spell) => spell.id === change.id)
    const id = builtIn ? inPlaceOf(builtIn, told.source) : change.id
    const index = indexOfSpell(spells, id)
    // Its name and Source stay, so another Spell with both, which a file import can leave, is no reason to refuse.
    const spell = soundSpell(readWrittenSpell(spells[index]))
    const { concentration, ...details } = kind === 'replace' ? inAppWords(told) : {}
    const { concentration: before, ...written } = spells[index] as Record<string, unknown>
    spells[index] = {
      ...written,
      ...((concentration ?? before) ? { concentration: true } : {}),
      ...details,
      ...fillsIn({ ...spell, ...details, ...(concentration !== undefined && { concentration }) }, told),
    }
    soundSpell(readWrittenSpell(spells[index]))
    return id
  })
  return { json: serialise(root), ids }
}

/** Removes a Spell from the Library. */
export function deleteSpell(json: string, id: string): string {
  const root = editableRoot(json)
  const spells = spellList(root)
  spells.splice(indexOfSpell(spells, id), 1)
  return serialise(root)
}

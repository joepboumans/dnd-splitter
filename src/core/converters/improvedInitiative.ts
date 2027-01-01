/**
 * The Improved Initiative converter (ADR-0011): creatures from an Improved Initiative export to Stat Blocks and back.
 * Improved Initiative's "export all data" file holds the whole app's storage: creatures, player characters, spells,
 * encounters and settings. The creatures (`Creatures.<id>`, or `ImprovedInitiative.Creatures.<id>` with a JSON
 * string in older exports) become Stat Blocks and the spells (`Spells.<id>`) Spells (ADR-0028); everything else is
 * left out. A plain list of Improved Initiative stat blocks or spells, or a single stat block, also imports. Every Improved Initiative quirk stays in here: size inside the type line,
 * lists for speed, senses and damage types, `{ Name, Modifier }` saves and skills, `Usage` beside a feature's name,
 * and an initiative modifier added on top of the Dex modifier.
 */
import {
  ABILITIES,
  type Ability,
  abilityModifier,
  capitalise,
  CREATURE_SIZES,
  type CreatureSize,
  idFromName,
  isRecord,
  type StatBlock,
  type StatBlockFeature,
  XP_BY_CR,
  type Spell,
} from '../library'
import { hasArea, isDamageType } from '../areaEffects'
import { areaFromWords, misread, NO_AREA_WORDS, printedRange, saveAbilities, spellAreaWords, spellFromFacts, spellLevel, type SpellFacts } from '../spellImport'
import { inAppWords } from '../spellWording'
import type { ConvertedEntry, ConverterExport, ConverterImport, LibraryConverter } from './converter'

type Json = Record<string, unknown>

const ABILITY_FIELDS: Record<Ability, string> = { str: 'Str', dex: 'Dex', con: 'Con', int: 'Int', wis: 'Wis', cha: 'Cha' }

/** Improved Initiative's feature lists and the Stat Block sections they fill, in stat block order. */
const SECTIONS = [
  ['Traits', 'traits'],
  ['Actions', 'actions'],
  ['BonusActions', 'bonusActions'],
  ['Reactions', 'reactions'],
  ['LegendaryActions', 'legendaryActions'],
] as const

/** Improved Initiative's list fields for the detail lines. */
const DETAILS = [
  ['DamageVulnerabilities', 'damageVulnerabilities'],
  ['DamageResistances', 'damageResistances'],
  ['DamageImmunities', 'damageImmunities'],
  ['ConditionImmunities', 'conditionImmunities'],
  ['Senses', 'senses'],
  ['Languages', 'languages'],
] as const

/** The version written into exported stat blocks; Improved Initiative upgrades older ones as it loads them. */
const EXPORT_VERSION = '3.17.3'

// ---------------------------------------------------------------- Import

function textOf(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

const isWhole = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value)

/** A list of strings as one line; Improved Initiative often splits a line such as "bludgeoning, piercing, and slashing" at its commas. */
function listText(value: unknown): string | undefined {
  if (typeof value === 'string') return textOf(value)
  if (!Array.isArray(value)) return undefined
  const parts = value.map(textOf).filter((p): p is string => !!p)
  return parts.length ? parts.join(', ') : undefined
}

/** "(17d10+107)" → "17d10+107"; Improved Initiative keeps the brackets in its notes. */
function unbracket(value: unknown): string | undefined {
  const text = textOf(value)
  if (!text) return undefined
  const match = /^\((.*)\)$/s.exec(text)
  return textOf(match ? match[1] : text)
}

/** A feature's name with its `Usage`, such as "Plague Breath (Recharge 5-6)". */
function featureName(name: string, usage: string | undefined): string {
  if (!usage) return name
  const bare = usage.replace(/^\((.*)\)$/, '$1')
  return name.toLowerCase().includes(bare.toLowerCase()) ? name : `${name} (${bare})`
}

function features(list: unknown): StatBlockFeature[] | undefined {
  if (!Array.isArray(list)) return undefined
  const out = list
    .filter(isRecord)
    .map((f) => ({ name: featureName(textOf(f.Name) ?? '', textOf(f.Usage)), text: typeof f.Content === 'string' ? f.Content.trim() : '' }))
    .filter((f) => f.name)
  return out.length ? out : undefined
}

/** The size at the start of the type line and the rest of it, such as "large" and "aberration, neutral evil". */
function sizeAndType(typeLine: string | undefined): { size?: CreatureSize; type?: string } {
  if (!typeLine) return {}
  const [first, ...rest] = typeLine.split(/\s+/)
  const size = CREATURE_SIZES.find((s) => s === first!.toLowerCase())
  if (size) return { size, type: textOf(rest.join(' ')) }
  // Some exports write "undefined" where the size was never filled in.
  if (first === 'undefined') return { type: textOf(rest.join(' ')) }
  return { type: typeLine }
}

/** "11 (7,200 XP)" from "11"; a challenge already written out, or one that is not a CR, is kept as it is. */
function challengeOf(value: unknown): string | undefined {
  const code = textOf(typeof value === 'number' ? String(value) : value)
  if (!code) return undefined
  const xp = XP_BY_CR[code]
  return xp === undefined ? code : `${code} (${xp.toLocaleString('en-US')} XP)`
}

function bonuses(list: unknown): { name: string; bonus: number }[] {
  if (!Array.isArray(list)) return []
  return list.filter(isRecord).flatMap((b) => {
    const name = textOf(b.Name)
    return name && isWhole(b.Modifier) ? [{ name, bonus: b.Modifier }] : []
  })
}

/** A paragraph that only introduces the legendary actions, such as the one every 5e stat block prints. */
const LEGENDARY_INTRO = /^The .+ can take (\d+) legendary actions?(?:[,.]| choosing)(?:(?!\n).)*$/i

function importCreature(creature: unknown, index: number): ConvertedEntry {
  const label = (isRecord(creature) && textOf(creature.Name)) || `Entry ${index + 1}`
  const skip = (skipped: string): ConvertedEntry => ({ index, label, kind: 'statBlock', skipped, notes: [] })
  if (!isRecord(creature)) return skip('Is not a stat block object')
  const name = textOf(creature.Name)
  if (!name) return skip('Has no name')
  const ac = isRecord(creature.AC) ? creature.AC.Value : undefined
  if (!isWhole(ac) || ac <= 0) return skip('Has no usable AC')
  const hp = isRecord(creature.HP) ? creature.HP.Value : undefined
  if (!isWhole(hp) || hp <= 0) return skip('Has no hit points above 0')

  const notes: string[] = []
  const typed = sizeAndType(textOf(creature.Type))
  const size = typed.size ?? 'medium'
  if (!typed.size) notes.push('Its type line names no size, so it is Medium')
  const speed = listText(creature.Speed)
  if (!speed) notes.push('It has no speed, so it is 0 ft.')

  const statBlock: StatBlock = { id: idFromName(name), name, size, ac, hp, speed: speed ?? '0 ft.' }
  if (typed.type) statBlock.type = typed.type
  const acNote = isRecord(creature.AC) ? unbracket(creature.AC.Notes) : undefined
  if (acNote) statBlock.acNote = acNote
  const hpFormula = isRecord(creature.HP) ? unbracket(creature.HP.Notes) : undefined
  if (hpFormula) statBlock.hpFormula = hpFormula

  const scores = isRecord(creature.Abilities) ? creature.Abilities : undefined
  if (scores && ABILITIES.every((a) => isWhole(scores[ABILITY_FIELDS[a]]) && (scores[ABILITY_FIELDS[a]] as number) >= 1 && (scores[ABILITY_FIELDS[a]] as number) <= 30)) {
    statBlock.abilities = Object.fromEntries(ABILITIES.map((a) => [a, scores[ABILITY_FIELDS[a]]])) as StatBlock['abilities']
  } else if (scores) {
    notes.push('Its ability scores are left out, as one is not a whole number from 1 to 30')
  }

  const saves = bonuses(creature.Saves).flatMap(({ name: save, bonus }) => {
    const ability = ABILITIES.find((a) => a === save.slice(0, 3).toLowerCase())
    return ability ? [[ability, bonus] as const] : []
  })
  if (saves.length) statBlock.savingThrows = Object.fromEntries(saves)
  const skills = bonuses(creature.Skills)
  if (skills.length) statBlock.skills = Object.fromEntries(skills.map((s) => [s.name, s.bonus]))

  for (const [key, field] of DETAILS) {
    const text = listText(creature[key])
    if (text) statBlock[field] = text
  }
  const challenge = challengeOf(creature.Challenge)
  if (challenge) statBlock.challenge = challenge

  // Improved Initiative rolls initiative with the Dex modifier plus its InitiativeModifier.
  if (isWhole(creature.InitiativeModifier) && creature.InitiativeModifier !== 0) {
    statBlock.initiativeBonus = (statBlock.abilities ? abilityModifier(statBlock.abilities.dex) : 0) + creature.InitiativeModifier
  }
  if (creature.InitiativeAdvantage === true) notes.push('It rolls initiative with advantage, which is added to its notes')

  for (const [key, section] of SECTIONS) {
    const list = features(creature[key])
    if (list) statBlock[section] = list
  }

  const folded: string[] = []
  // Improved Initiative has no field for legendary actions per round; the intro sits in the description instead.
  // A paragraph that is only that intro gives the count and is dropped; the rest of the description is kept.
  const paragraphs = (textOf(creature.Description) ?? '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
  const intro = statBlock.legendaryActions ? paragraphs.findIndex((p) => LEGENDARY_INTRO.test(p)) : -1
  if (intro >= 0) {
    statBlock.legendaryActionsPerRound = Number(LEGENDARY_INTRO.exec(paragraphs[intro]!)![1])
    paragraphs.splice(intro, 1)
  }
  if (paragraphs.length) folded.push(paragraphs.join('\n\n'))
  if (creature.InitiativeAdvantage === true) folded.push('Rolls initiative with advantage.')
  const extra: [string, string][] = [
    ['MythicActions', 'Mythic Actions'],
    ['Conditions', 'Conditions'],
    ['CustomFields', 'Custom Fields'],
  ]
  for (const [key, heading] of extra) {
    const list = features(creature[key])
    if (!list) continue
    folded.push(`${heading}:\n${list.map((f) => `${f.name}. ${f.text}`).join('\n')}`)
    notes.push(`${heading} added to the notes`)
  }
  if (folded.length) statBlock.text = folded.join('\n\n')

  const image = textOf(creature.ImageURL)
  if (image && /^https?:\/\//i.test(image)) statBlock.image = image
  const source = textOf(creature.Source)
  if (source) statBlock.source = source
  return { index, label, kind: 'statBlock', statBlock, notes }
}

/** A creature's stored value: an object, or the JSON string older exports keep it in. */
function storedValue(value: unknown): unknown {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value)
  } catch {
    return value
  }
}

const CREATURE_KEY = /^(?:ImprovedInitiative\.)?Creatures\.(.+)$/
const SPELL_KEY = /^(?:ImprovedInitiative\.)?Spells\.(.+)$/

/** An Improved Initiative spell (`common/Spell.ts`): it has a casting time or school, and no HP. */
const isSpell = (value: unknown) => isRecord(value) && ('CastingTime' in value || 'School' in value) && !('HP' in value)

/** The creatures and spells in a file, or undefined when it is not an Improved Initiative file. */
function recordsIn(root: unknown): { creatures: unknown[]; spells: unknown[] } | undefined {
  if (Array.isArray(root)) return { creatures: root.filter((r) => !isSpell(r)), spells: root.filter(isSpell) }
  if (!isRecord(root)) return undefined
  // One stat block on its own, as Improved Initiative's stat block editor shows it.
  if ('HP' in root && 'AC' in root && 'Name' in root) return { creatures: [root], spells: [] }
  const keys = Object.keys(root)
  if (!keys.some((k) => k.startsWith('ImprovedInitiative.') || CREATURE_KEY.test(k) || SPELL_KEY.test(k))) return undefined
  // Old and new exports can both name an entry; keep the first of each id.
  const byKey = (pattern: RegExp) => {
    const byId = new Map<string, unknown>()
    for (const key of keys) {
      const match = pattern.exec(key)
      if (match && !byId.has(match[1]!)) byId.set(match[1]!, storedValue(root[key]))
    }
    return [...byId.values()]
  }
  return { creatures: byKey(CREATURE_KEY), spells: byKey(SPELL_KEY) }
}

/** What the format has no field for and an export writes before a spell's text, in this order; a level only for a cantrip. */
type Unfielded = Partial<Pick<Spell, 'level' | 'shape' | 'size' | 'width' | 'damageType' | 'save'>>

/** The first paragraph an export writes in a spell's Description, such as "Cantrip, 20-foot-radius sphere, fire damage, Dex save"; '' when there is nothing to say. */
function unfieldedLine(spell: Unfielded): string {
  return [spell.level === 0 && 'Cantrip', hasArea(spell) && spellAreaWords(spell), spell.damageType && `${spell.damageType} damage`, saveAbilities(spell.save) && `${spell.save} save`]
    .filter(Boolean)
    .join(', ')
}

/** What a first paragraph says when an export wrote it; undefined for any other, which is text. */
function readUnfieldedLine(line: string): Unfielded | undefined {
  if (line === NO_AREA_WORDS) return {}
  const [, cantrip, area, damageType, save] = /^(?:(Cantrip)(?:, |$))?(?:(\d[^,]*)(?:, |$))?(?:([a-z]+) damage(?:, |$))?(?:(.+) save)?$/.exec(line) ?? []
  const said: Unfielded = { ...(cantrip ? { level: 0 } : {}), ...(area && areaFromWords(area)), ...(isDamageType(damageType) ? { damageType } : {}), ...(save ? { save } : {}) }
  return line && unfieldedLine(said) === line ? said : undefined
}

/**
 * A spell's Description as its text and what it says of the spell: a first paragraph an export wrote is taken off the text, so a
 * Spell exported and imported again is the same Spell, and what that leaves out the Spell has none of. Any other Description is all text.
 */
function descriptionOf(description: string): Pick<SpellFacts, 'text' | 'area' | 'damageTypes' | 'level' | 'save'> {
  const [first, ...rest] = description.split('\n\n')
  const said = readUnfieldedLine(first!.trim())
  if (!said) return { text: description }
  return { text: rest.join('\n\n'), area: hasArea(said) ? said : null, damageTypes: said.damageType ? [said.damageType] : null, level: said.level, save: said.save }
}

function importSpell(spell: unknown, index: number): ConvertedEntry {
  const label = (isRecord(spell) && textOf(spell.Name)) || `Entry ${index + 1}`
  const skip = (skipped: string): ConvertedEntry => ({ index, label, kind: 'spell', skipped, notes: [] })
  if (!isRecord(spell)) return skip('Is not a spell object')
  const name = textOf(spell.Name)
  if (!name) return skip('Has no name')
  const described = descriptionOf(textOf(spell.Description) ?? '')
  const duration = textOf(spell.Duration)
  const converted = spellFromFacts({
    name,
    source: textOf(spell.Source),
    castingTime: textOf(spell.CastingTime),
    range: textOf(spell.Range),
    duration,
    // The format has no field for it, and its own spells say "Up to" only with it.
    concentration: !!duration && /^(concentration\b|up to\b)/i.test(duration),
    ...described,
    // A new spell there is level 0 without a school, so that says nothing.
    level: described.level ?? (spell.Level === 0 && !textOf(spell.School) ? undefined : spellLevel(spell.Level)),
  })
  return { index, label, kind: 'spell', spell: converted, notes: [] }
}

function importFile(text: string): ConverterImport {
  let root: unknown
  try {
    root = JSON.parse(text)
  } catch (error) {
    return { ok: false, error: `The file is not valid JSON: ${(error as Error).message}` }
  }
  const records = recordsIn(root)
  if (!records) return { ok: false, error: 'The file is neither an Improved Initiative export nor a list of Improved Initiative stat blocks or spells' }
  const creatures = records.creatures.map(importCreature)
  const spells = records.spells.map((spell, i) => importSpell(spell, creatures.length + i))
  return { ok: true, entries: [...creatures, ...spells] }
}

// ---------------------------------------------------------------- Export

/** A line as Improved Initiative's list, split at the commas outside brackets; importing joins it back the same way. */
const exportList = (text: string | undefined) => (text ? text.split(/,\s*(?![^()]*\))/).map((p) => p.trim()).filter(Boolean) : [])

const exportFeatures = (list: StatBlockFeature[] | undefined) => (list ?? []).map((f) => ({ Name: f.name, Content: f.text, Usage: '' }))

function exportCreature(s: StatBlock, notes: ConverterExport['notes']): Json {
  const note = (message: string) => notes.push({ label: s.name, message })
  const dex = s.abilities ? abilityModifier(s.abilities.dex) : 0
  const code = s.challenge?.split(' ')[0]
  const challenge = code && challengeOf(code) === s.challenge ? code : (s.challenge ?? '')
  const perRound = s.legendaryActionsPerRound ?? 3
  const legendaryIntro = s.legendaryActions?.length
    ? `The ${s.name} can take ${perRound} legendary action${perRound === 1 ? '' : 's'}, choosing from the options below. Only one legendary action option can be used at a time and only at the end of another creature's turn. The ${s.name} regains spent legendary actions at the start of its turn.`
    : undefined
  if (!s.abilities) note('It has no ability scores, so it is written with 10 in each')
  if (s.colour) note('Its colour has no Improved Initiative field and is left out')
  if (s.lairActions?.length) note('Its lair actions are left out')
  if (s.image && !/^https?:\/\//i.test(s.image)) note('Its Token Image is a file in the Library folder and is left out; only web URLs are exported')
  return {
    Id: s.id,
    Name: s.name,
    Path: '',
    Source: s.source ?? '',
    Type: [capitalise(s.size), s.type].filter(Boolean).join(' '),
    HP: { Value: s.hp, Notes: s.hpFormula ? `(${s.hpFormula})` : '' },
    AC: { Value: s.ac, Notes: s.acNote ? `(${s.acNote})` : '' },
    InitiativeModifier: s.initiativeBonus !== undefined ? s.initiativeBonus - dex : 0,
    InitiativeAdvantage: false,
    Speed: exportList(s.speed),
    Abilities: Object.fromEntries(ABILITIES.map((a) => [ABILITY_FIELDS[a], s.abilities?.[a] ?? 10])),
    DamageVulnerabilities: exportList(s.damageVulnerabilities),
    DamageResistances: exportList(s.damageResistances),
    DamageImmunities: exportList(s.damageImmunities),
    ConditionImmunities: exportList(s.conditionImmunities),
    Saves: ABILITIES.filter((a) => s.savingThrows?.[a] !== undefined).map((a) => ({ Name: ABILITY_FIELDS[a], Modifier: s.savingThrows![a] })),
    Skills: Object.entries(s.skills ?? {}).map(([Name, Modifier]) => ({ Name, Modifier })),
    Senses: exportList(s.senses),
    Languages: exportList(s.languages),
    Challenge: challenge,
    Traits: exportFeatures(s.traits),
    Actions: exportFeatures(s.actions),
    BonusActions: exportFeatures(s.bonusActions),
    Reactions: exportFeatures(s.reactions),
    LegendaryActions: exportFeatures(s.legendaryActions),
    MythicActions: [],
    Description: [s.text, legendaryIntro].filter(Boolean).join('\n\n'),
    Player: '',
    Version: EXPORT_VERSION,
    ImageURL: s.image && /^https?:\/\//i.test(s.image) ? s.image : '',
  }
}

/**
 * A Spell as an Improved Initiative spell (ADR-0028), with the details it has (ADR-0041). It has no field for an area, damage type
 * or save, so those go into the first paragraph of the Description ("20-foot-radius sphere, fire damage, Dex save"), and
 * concentration into the Duration. It must have a level, 0 for none, so a cantrip says so there too. School and the like are
 * not in the Library and are written blank.
 */
function exportSpell(spell: Spell, notes: ConverterExport['notes']): Json {
  const { level, castingTime = '', range = '', save, duration = 'Instantaneous', concentration } = inAppWords(spell)
  if (save && !saveAbilities(save)) notes.push({ label: spell.name, message: `Improved Initiative has no field for its save "${save}", which is left out` })
  const text = spell.text ?? ''
  const none = misread(spell)
  // A text that would give it what it has not, or that looks like this line, comes after one that says so.
  const line = unfieldedLine({ ...spell, level, save }) || (none.area || none.damageType || readUnfieldedLine(text.split('\n\n')[0]!.trim()) ? NO_AREA_WORDS : '')
  return {
    Id: spell.id,
    Version: EXPORT_VERSION,
    Name: spell.name,
    Path: '',
    Source: spell.source ?? '',
    Level: level ?? 0,
    School: '',
    CastingTime: castingTime,
    Range: printedRange(range),
    Components: '',
    Duration: concentration ? `Concentration, ${duration.charAt(0).toLowerCase()}${duration.slice(1)}` : duration.replace(/^up to\s+/i, ''),
    Classes: [],
    Description: [line, text].filter(Boolean).join('\n\n'),
    Ritual: false,
  }
}

function exportFile(statBlocks: StatBlock[], spells: Spell[] = []): ConverterExport {
  const notes: ConverterExport['notes'] = []
  // The shape of Improved Initiative's own export: an id list, then one `Creatures.<id>` (or `Spells.<id>`) key each.
  const root: Json = { Creatures: statBlocks.map((s) => s.id) }
  for (const s of statBlocks) root[`Creatures.${s.id}`] = exportCreature(s, notes)
  if (spells.length) {
    root.Spells = spells.map((s) => s.id)
    for (const s of spells) root[`Spells.${s.id}`] = exportSpell(s, notes)
  }
  return { text: `${JSON.stringify(root, null, 2)}\n`, notes }
}

export const improvedInitiative: LibraryConverter = {
  id: 'improved-initiative',
  name: 'Improved Initiative',
  extensions: ['json'],
  importFile,
  exportFile,
}

/**
 * The 5etools converter (ADR-0011): a 5etools monster file (`{ "monster": [...] }`, as in 5etools homebrew) to Stat
 * Blocks and back, and its `{ "spell": [...] }` list to Spells and back (ADR-0028). Every 5etools quirk stays in here: tagged text such as `{@hit 4}`, AC and HP objects, size and
 * alignment codes. The app ships no 5etools data; this only reads files the DM provides.
 */
import {
  ABILITIES,
  abilityModifier,
  type Ability,
  capitalise,
  type CreatureSize,
  idFromName,
  isRecord,
  signedBonus,
  type StatBlock,
  type StatBlockFeature,
  XP_BY_CR,
  type Spell,
} from '../library'
import { hasArea, type AreaShape } from '../areaEffects'
import { areaFromWords, misread, NO_AREA_WORDS, saveAbilities, spellAreaWords, spellFromFacts, spellLevel, takenOn, widthInText } from '../spellImport'
import { inAppWords, type SpellDetails } from '../spellWording'
import type { ConvertedEntry, ConverterExport, ConverterImport, LibraryConverter } from './converter'

type Json = Record<string, unknown>

const isWhole = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value)

const SIZES: Record<string, CreatureSize> = { T: 'tiny', S: 'small', M: 'medium', L: 'large', H: 'huge', G: 'gargantuan' }

const ABILITY_NAMES: Record<Ability, string> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
}

const ATTACKS: Record<string, string> = {
  mw: 'Melee Weapon Attack:',
  rw: 'Ranged Weapon Attack:',
  'mw,rw': 'Melee or Ranged Weapon Attack:',
  ms: 'Melee Spell Attack:',
  rs: 'Ranged Spell Attack:',
  'ms,rs': 'Melee or Ranged Spell Attack:',
  m: 'Melee Attack Roll:',
  r: 'Ranged Attack Roll:',
  'm,r': 'Melee or Ranged Attack Roll:',
}

const ALIGNMENT_WORDS: Record<string, string> = {
  L: 'lawful',
  N: 'neutral',
  NX: 'neutral',
  NY: 'neutral',
  C: 'chaotic',
  G: 'good',
  E: 'evil',
  U: 'unaligned',
  A: 'any alignment',
}


// ---------------------------------------------------------------- Tagged text

/** One `{@tag content}` as plain text. */
function renderTag(tag: string, content: string): string {
  const parts = content.split('|')
  switch (tag) {
    case 'atk':
    case 'atkr':
      return ATTACKS[content.replace(/\s/g, '')] ?? 'Attack:'
    case 'hit':
    case 'd20': {
      const n = Number(parts[0])
      return Number.isFinite(n) && n >= 0 && !/^[+-]/.test(parts[0]) ? `+${n}` : parts[0]
    }
    case 'h':
      return 'Hit: '
    case 'm':
      return 'Miss: '
    case 'hom':
      return 'Hit or Miss: '
    case 'dc':
      return `DC ${parts[1] || parts[0]}`
    case 'dcYourSpellSave':
      return 'your spell save DC'
    case 'recharge':
      return !content || content === '6' ? '(Recharge 6)' : `(Recharge ${parts[0]}–6)`
    case 'actSave':
      return `${ABILITY_NAMES[parts[0] as Ability] ?? parts[0]} Saving Throw:`
    case 'actSaveFail':
      return 'Failure:'
    case 'actSaveSuccess':
      return 'Success:'
    case 'actSaveSuccessOrFail':
      return 'Failure or Success:'
    case 'actTrigger':
      return 'Trigger:'
    case 'actResponse':
      return 'Response:'
    case 'chance':
      return parts[1] || `${parts[0]} percent`
    case 'dice':
    case 'damage':
    case 'autodice':
      return parts[1] || parts[0]
    case 'scaledice':
    case 'scaledamage':
      return parts[2] || parts[0]
    default:
      // Reference tags read `name|source|display text`.
      return parts[2] || parts[0]
  }
}

/** 5etools text with its `{@tag ...}` markup turned into what a stat block would print. */
export function untag(text: string): string {
  let current = text
  for (;;) {
    const next = current.replace(/\{@(\w+)(?:\s([^{}]*))?\}/g, (_, tag: string, content: string | undefined) => renderTag(tag, (content ?? '').trim()))
    if (next === current) return next
    current = next
  }
}

/** 5etools `entries` (strings, lists, nested entries) as plain text, one paragraph per line. */
function renderEntries(entries: unknown): string {
  const list = Array.isArray(entries) ? entries : [entries]
  // Blank strings stay, so a line break written on purpose survives; entries that render to nothing go.
  return list
    .filter((entry) => typeof entry === 'string' || renderEntry(entry) !== '')
    .map(renderEntry)
    .join('\n')
}

function renderEntry(entry: unknown): string {
  if (typeof entry === 'string') return untag(entry)
  if (typeof entry === 'number') return String(entry)
  if (!isRecord(entry)) return ''
  const name = typeof entry.name === 'string' ? `${untag(entry.name)}. ` : ''
  if (entry.type === 'list' && Array.isArray(entry.items)) return entry.items.map((item) => `• ${renderEntry(item)}`).join('\n')
  if (entry.type === 'table' && Array.isArray(entry.rows)) {
    const rows = [entry.colLabels, ...entry.rows].filter(Array.isArray) as unknown[][]
    return rows.map((row) => row.map(renderEntry).join(' | ')).join('\n')
  }
  if (entry.entry !== undefined) return `${name}${renderEntries(entry.entry)}`
  if (entry.entries !== undefined) return `${name}${renderEntries(entry.entries)}`
  return name.trim()
}

// ---------------------------------------------------------------- Import

function sizeOf(size: unknown): CreatureSize | undefined {
  const code = Array.isArray(size) ? size[0] : size
  return typeof code === 'string' ? SIZES[code.toUpperCase()] : undefined
}

function typeOf(type: unknown): string | undefined {
  if (typeof type === 'string') return type
  if (!isRecord(type)) return undefined
  const base = isRecord(type.type) && Array.isArray(type.type.choose) ? type.type.choose.join(' or ') : typeof type.type === 'string' ? type.type : undefined
  if (!base) return undefined
  const tags = Array.isArray(type.tags)
    ? type.tags.map((t) => (typeof t === 'string' ? t : isRecord(t) ? [t.prefix, t.tag].filter(Boolean).join(' ') : '')).filter(Boolean)
    : []
  const swarm = typeof type.swarmSize === 'string' && SIZES[type.swarmSize] ? `swarm of ${capitalise(SIZES[type.swarmSize])} ${base}s` : base
  return tags.length ? `${swarm} (${tags.join(', ')})` : swarm
}

function alignmentOf(alignment: unknown): string | undefined {
  if (!Array.isArray(alignment) || alignment.length === 0) return undefined
  if (alignment.every((a) => typeof a === 'string')) {
    const codes = alignment as string[]
    if (codes.includes('A')) return 'any alignment'
    if (codes.length <= 2) {
      const words = codes.map((c) => ALIGNMENT_WORDS[c] ?? c)
      return words.length === 2 && words[0] === 'neutral' && words[1] === 'neutral' ? 'neutral' : words.join(' ')
    }
    const missing = ['L', 'C', 'G', 'E'].filter((c) => !codes.includes(c))
    if (codes.length === 4 && missing.length === 1) return `any ${{ L: 'chaotic', C: 'lawful', G: 'evil', E: 'good' }[missing[0]!]} alignment`
    if (codes.length === 5 && missing.length === 1) return `any non-${ALIGNMENT_WORDS[missing[0]!]} alignment`
    return codes.map((c) => ALIGNMENT_WORDS[c] ?? c).join(' or ')
  }
  const options = alignment.map((a) => (isRecord(a) ? (typeof a.special === 'string' ? a.special : alignmentOf(a.alignment)) : undefined)).filter(Boolean)
  return options.length ? options.join(' or ') : undefined
}

/** AC and what gives it; a second AC (such as with mage armor) goes into the note. */
function acOf(ac: unknown): { ac: number; acNote?: string } | string {
  const list = Array.isArray(ac) ? ac : [ac]
  const parts = list.map((entry) => {
    if (typeof entry === 'number') return { ac: entry, note: '' }
    if (!isRecord(entry) || typeof entry.ac !== 'number') return undefined
    const from = Array.isArray(entry.from) ? entry.from.map((f) => untag(String(f))).join(', ') : ''
    const condition = typeof entry.condition === 'string' ? untag(entry.condition) : ''
    return { ac: entry.ac, note: [from, condition].filter(Boolean).join(' ') }
  })
  const [first, ...others] = parts
  if (!first || !Number.isInteger(first.ac) || first.ac <= 0) return 'Has no usable AC'
  const notes = [first.note, ...others.filter((o) => o !== undefined).map((o) => [o.ac, o.note].filter(Boolean).join(' '))].filter(Boolean)
  return notes.length ? { ac: first.ac, acNote: notes.join(', ') } : { ac: first.ac }
}

function hpOf(hp: unknown): { hp: number; hpFormula?: string } | string {
  if (typeof hp === 'number' && Number.isInteger(hp) && hp > 0) return { hp }
  if (!isRecord(hp)) return 'Has no HP'
  if (typeof hp.average === 'number' && Number.isInteger(hp.average) && hp.average > 0)
    return typeof hp.formula === 'string' ? { hp: hp.average, hpFormula: hp.formula } : { hp: hp.average }
  if (typeof hp.special !== 'string') return 'Has no HP'
  if (/^\s*\d+\s*$/.test(hp.special) && Number(hp.special) > 0) return { hp: Number(hp.special) }
  return `Has no HP number (${untag(hp.special)})`
}

const SPEED_MODES = ['walk', 'burrow', 'climb', 'fly', 'swim'] as const

function speedOf(speed: unknown): string | undefined {
  if (typeof speed === 'number') return `${speed} ft.`
  if (!isRecord(speed)) return undefined
  const one = (mode: string, value: unknown): string | undefined => {
    const label = mode === 'walk' ? '' : `${mode} `
    if (value === true) return `${mode} equal to its walking speed`
    if (typeof value === 'number') return `${label}${value} ft.${mode === 'fly' && speed.canHover ? ' (hover)' : ''}`
    if (isRecord(value) && typeof value.number === 'number')
      return `${label}${value.number} ft.${typeof value.condition === 'string' ? ` ${untag(value.condition)}` : ''}`
    return undefined
  }
  const parts = SPEED_MODES.map((mode) => one(mode, speed[mode])).filter((p): p is string => !!p)
  if (isRecord(speed.alternate)) {
    for (const mode of SPEED_MODES) {
      const alternates = speed.alternate[mode]
      if (Array.isArray(alternates)) for (const a of alternates) parts.push(one(mode, a)?.replace(/^(\d)/, `${mode} $1`) ?? '')
    }
  }
  const shown = parts.filter(Boolean)
  return shown.length ? shown.join(', ') : undefined
}

function bonusOf(value: unknown): number | undefined {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number.parseInt(value.replace('−', '-'), 10) : NaN
  return Number.isInteger(n) ? n : undefined
}

function skillName(key: string): string {
  return key
    .split(' ')
    .map((word) => (word === 'of' ? word : capitalise(word)))
    .join(' ')
}

function challengeOf(cr: unknown): string | undefined {
  const value = isRecord(cr) ? cr.cr : cr
  if (typeof value !== 'string') return undefined
  const xp = XP_BY_CR[value]
  return xp === undefined ? value : `${value} (${xp.toLocaleString('en-US')} XP)`
}

/** A CR such as "1/4" or "5" as a number, or undefined when it is not one. */
function crNumber(cr: unknown): number | undefined {
  const value = isRecord(cr) ? cr.cr : cr
  if (typeof value !== 'string') return undefined
  const match = /^(\d+)(?:\/(\d+))?$/.exec(value.trim())
  return match ? Number(match[1]) / Number(match[2] ?? 1) : undefined
}

/**
 * A 2024 monster's initiative bonus: a plain number, `{ initiative }`, or `{ proficiency }` (1, or 2 for expertise)
 * meaning Dex modifier plus that many times the proficiency bonus of its CR. Undefined when it gives none.
 */
function initiativeOf(monster: Json): number | undefined {
  const initiative = monster.initiative
  if (isWhole(initiative)) return initiative
  if (!isRecord(initiative)) return undefined
  if (isWhole(initiative.initiative)) return initiative.initiative
  const cr = crNumber(monster.cr)
  if (!isWhole(initiative.proficiency) || cr === undefined) return undefined
  const proficiencyBonus = Math.max(2, Math.ceil(cr / 4) + 1)
  return abilityModifier(typeof monster.dex === 'number' ? monster.dex : 10) + initiative.proficiency * proficiencyBonus
}

function textList(value: unknown): string | undefined {
  if (typeof value === 'string') return untag(value)
  if (!Array.isArray(value) || value.length === 0) return undefined
  return value.map((v) => untag(String(v))).join(', ')
}

function features(list: unknown): StatBlockFeature[] | undefined {
  if (!Array.isArray(list)) return undefined
  const out = list.filter(isRecord).map((f) => ({ name: untag(typeof f.name === 'string' ? f.name : ''), text: renderEntries(f.entries ?? f.entry ?? []) }))
  const named = out.filter((f) => f.name.trim())
  return named.length ? named : undefined
}

function joinAnd(items: string[]): string {
  if (items.length <= 1) return items.join('')
  if (items.length === 2) return items.join(' and ')
  return `${items.slice(0, -1).join(', ')}, and ${items.at(-1)}`
}

/** A damage or condition list, such as `["cold", { "resist": [...], "note": "from nonmagical attacks" }]`. */
function defencesOf(list: unknown, key: string): string | undefined {
  if (!Array.isArray(list) || list.length === 0) return undefined
  const groups: string[] = []
  let plain: string[] = []
  for (const item of list) {
    if (typeof item === 'string') {
      plain.push(untag(item))
      continue
    }
    if (plain.length) groups.push(plain.join(', '))
    plain = []
    if (!isRecord(item)) continue
    if (typeof item.special === 'string') groups.push(untag(item.special))
    else {
      const inner = defencesOf(item[key], key)
      const words = inner ? joinAnd(inner.split(', ')) : ''
      groups.push([item.preNote, words, item.note].filter((w) => typeof w === 'string' && w).map((w) => untag(w as string)).join(' '))
    }
  }
  if (plain.length) groups.push(plain.join(', '))
  const text = groups.filter(Boolean).join('; ')
  return text || undefined
}

const ORDINALS = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th']
const SPELL_SECTIONS: Record<string, FeatureSectionName> = { trait: 'traits', action: 'actions', bonus: 'bonusActions', reaction: 'reactions', legendary: 'legendaryActions' }
type FeatureSectionName = 'traits' | 'actions' | 'bonusActions' | 'reactions' | 'legendaryActions'

const spellList = (spells: unknown) => (Array.isArray(spells) ? spells.map((sp) => renderEntry(sp)).join(', ') : '')

/** Uses per day, rest or week, such as `{ "1e": [...] }` to "1/day each: ...". */
function usesLines(uses: unknown, per: string): string[] {
  if (!isRecord(uses)) return []
  return Object.keys(uses)
    .sort((a, b) => Number.parseInt(b, 10) - Number.parseInt(a, 10))
    .map((key) => `${Number.parseInt(key, 10)}/${per}${key.endsWith('e') ? ' each' : ''}: ${spellList(uses[key])}`)
}

/** A 5etools spellcasting block as a feature, and the section it shows in. */
function spellcastingOf(block: unknown): { section: FeatureSectionName; feature: StatBlockFeature } | undefined {
  if (!isRecord(block) || typeof block.name !== 'string') return undefined
  const lines: string[] = []
  if (block.headerEntries) lines.push(renderEntries(block.headerEntries))
  if (Array.isArray(block.constant)) lines.push(`Constant: ${spellList(block.constant)}`)
  if (Array.isArray(block.will)) lines.push(`At will: ${spellList(block.will)}`)
  lines.push(...usesLines(block.daily, 'day'), ...usesLines(block.rest, 'rest'), ...usesLines(block.weekly, 'week'))
  if (isRecord(block.spells)) {
    for (const level of Object.keys(block.spells).sort((a, b) => Number(a) - Number(b))) {
      const entry = block.spells[level]
      if (!isRecord(entry)) continue
      const slots = typeof entry.slots === 'number' ? ` (${entry.slots} slot${entry.slots === 1 ? '' : 's'})` : ''
      const head = level === '0' ? 'Cantrips (at will)' : `${ORDINALS[Number(level)] ?? level} level${slots}`
      lines.push(`${head}: ${spellList(entry.spells)}`)
    }
  }
  if (block.footerEntries) lines.push(renderEntries(block.footerEntries))
  const section = SPELL_SECTIONS[typeof block.displayAs === 'string' ? block.displayAs : 'trait'] ?? 'traits'
  return { section, feature: { name: untag(block.name), text: lines.filter(Boolean).join('\n') } }
}

const isWebUrl = (value: unknown): value is string => typeof value === 'string' && /^https?:\/\//i.test(value)

/** A web URL for the Token Image: the homebrew `tokenUrl`, else the first external fluff image. */
function imageOf(monster: Json, fluff: Json): string | undefined {
  if (isWebUrl(monster.tokenUrl)) return monster.tokenUrl
  if (!Array.isArray(fluff.images)) return undefined
  for (const picture of fluff.images) {
    const url = isRecord(picture) && isRecord(picture.href) ? picture.href.url : undefined
    if (isWebUrl(url)) return url
  }
  return undefined
}

/** "MM · p. 166" from the monster's book and page; the app's own export source says nothing. */
function sourceOf(monster: Json): string | undefined {
  const book = typeof monster.source === 'string' ? monster.source.trim() : ''
  if (!book || book === EXPORT_SOURCE) return undefined
  return typeof monster.page === 'number' && monster.page > 0 ? `${book} · p. ${monster.page}` : book
}

function importMonster(monster: unknown, index: number): ConvertedEntry {
  const label = isRecord(monster) && typeof monster.name === 'string' && monster.name.trim() ? monster.name : `Entry ${index + 1}`
  const skip = (skipped: string): ConvertedEntry => ({ index, label, kind: 'statBlock', skipped, notes: [] })
  if (!isRecord(monster)) return skip('Is not a monster object')
  const name = typeof monster.name === 'string' ? monster.name.trim() : ''
  if (!name) return skip('Has no name')
  if (isRecord(monster._copy))
    return skip(`Copies "${typeof monster._copy.name === 'string' ? monster._copy.name : '?'}" (a 5etools _copy entry), which the import cannot follow`)
  const size = sizeOf(monster.size)
  if (!size) return skip('Has no size, or one that is not T, S, M, L, H or G')
  const ac = acOf(monster.ac)
  if (typeof ac === 'string') return skip(ac)
  const hp = hpOf(monster.hp)
  if (typeof hp === 'string') return skip(hp)
  const speed = speedOf(monster.speed)
  if (!speed) return skip('Has no speed')

  const statBlock: StatBlock = { id: idFromName(name), name, size, ac: ac.ac, hp: hp.hp, speed }
  const type = [typeOf(monster.type), alignmentOf(monster.alignment)].filter(Boolean).join(', ')
  if (type) statBlock.type = type
  if (ac.acNote) statBlock.acNote = ac.acNote
  if (hp.hpFormula) statBlock.hpFormula = hp.hpFormula
  if (ABILITIES.every((a) => typeof monster[a] === 'number')) {
    statBlock.abilities = Object.fromEntries(ABILITIES.map((a) => [a, monster[a]])) as StatBlock['abilities']
  }
  if (isRecord(monster.save)) {
    const saves = Object.fromEntries(ABILITIES.filter((a) => bonusOf((monster.save as Json)[a]) !== undefined).map((a) => [a, bonusOf((monster.save as Json)[a])]))
    if (Object.keys(saves).length) statBlock.savingThrows = saves
  }
  if (isRecord(monster.skill)) {
    const skills = Object.entries(monster.skill)
      .filter(([, v]) => bonusOf(v) !== undefined)
      .map(([k, v]) => [skillName(k), bonusOf(v)!])
    if (skills.length) statBlock.skills = Object.fromEntries(skills)
  }
  const senses = [textList(monster.senses), typeof monster.passive === 'number' ? `passive Perception ${monster.passive}` : undefined].filter(Boolean).join(', ')
  if (senses) statBlock.senses = senses
  const languages = textList(monster.languages)
  if (languages) statBlock.languages = languages
  for (const [key, field] of [
    ['vulnerable', 'damageVulnerabilities'],
    ['resist', 'damageResistances'],
    ['immune', 'damageImmunities'],
    ['conditionImmune', 'conditionImmunities'],
  ] as const) {
    const text = defencesOf(monster[key], key)
    if (text) statBlock[field] = text
  }
  const challenge = challengeOf(monster.cr)
  if (challenge) statBlock.challenge = challenge
  const initiativeBonus = initiativeOf(monster)
  if (initiativeBonus !== undefined) statBlock.initiativeBonus = initiativeBonus
  for (const [key, section] of [
    ['trait', 'traits'],
    ['action', 'actions'],
    ['bonus', 'bonusActions'],
    ['reaction', 'reactions'],
    ['legendary', 'legendaryActions'],
  ] as const) {
    const list = features(monster[key])
    if (list) statBlock[section] = list
  }
  if (Array.isArray(monster.spellcasting)) {
    for (const block of monster.spellcasting) {
      const spellcasting = spellcastingOf(block)
      if (spellcasting) statBlock[spellcasting.section] = [...(statBlock[spellcasting.section] ?? []), spellcasting.feature]
    }
  }
  if (statBlock.legendaryActions && typeof monster.legendaryActions === 'number' && Number.isInteger(monster.legendaryActions) && monster.legendaryActions > 0)
    statBlock.legendaryActionsPerRound = monster.legendaryActions

  const notes: string[] = []
  const folded: string[] = []
  const fluff = isRecord(monster.fluff) ? monster.fluff : {}
  // Fluff entries are paragraphs.
  if (Array.isArray(fluff.entries)) folded.push(fluff.entries.map(renderEntry).join('\n\n'))
  if (Array.isArray(monster.size) && monster.size.length > 1)
    folded.push(`Size: ${monster.size.map((code) => capitalise(SIZES[String(code).toUpperCase()] ?? String(code))).join(' or ')}.`)
  if (monster.legendaryHeader) {
    folded.push(`Legendary Actions: ${renderEntries(monster.legendaryHeader)}`)
    notes.push('Legendary action intro added to the notes')
  }
  const mythic = features(monster.mythic)
  if (mythic) {
    const header = monster.mythicHeader ? `${renderEntries(monster.mythicHeader)}\n` : ''
    folded.push(`Mythic Actions: ${header}${mythic.map((f) => `${f.name}. ${f.text}`).join('\n')}`)
    notes.push('Mythic actions added to the notes')
  }
  if (Array.isArray(monster.variant) && monster.variant.length) {
    for (const variant of monster.variant) folded.push(`Variant: ${renderEntry(variant)}`)
    notes.push(monster.variant.length === 1 ? 'Variant added to the notes' : 'Variants added to the notes')
  }
  if (isRecord(monster.legendaryGroup) && typeof monster.legendaryGroup.name === 'string') {
    folded.push(`Lair actions and regional effects: see ${monster.legendaryGroup.name} in 5etools.`)
    notes.push('Lair actions are not in the file; the notes point to them')
  }
  const text = folded.filter(Boolean).join('\n\n')
  if (text) statBlock.text = text

  const image = imageOf(monster, fluff)
  if (image) statBlock.image = image
  else if (monster.hasToken === true) notes.push("5etools' own token image is not imported; only web URLs in the file are")
  const source = sourceOf(monster)
  if (source) statBlock.source = source
  return { index, label, kind: 'statBlock', statBlock, notes }
}

// ---------------------------------------------------------------- Spells (ADR-0028)

/** `range.type` codes of a self-centred area, and the Library shape each is. */
const RANGE_SHAPES: Record<string, AreaShape> = {
  sphere: 'sphere',
  radius: 'sphere',
  emanation: 'sphere',
  hemisphere: 'sphere',
  cone: 'cone',
  line: 'line',
  cube: 'cube',
  cylinder: 'cylinder',
}

/** `areaTags` codes and the Library shape each is; a tag carries no size. */
const AREA_TAGS: Record<string, AreaShape> = { S: 'sphere', R: 'sphere', E: 'sphere', H: 'sphere', N: 'cone', L: 'line', C: 'cube', Q: 'cube', Y: 'cylinder' }

const FEET_PER: Record<string, number> = { feet: 1, miles: 5280 }

/** The shape and size of a self-centred area, such as Lightning Bolt's `{ type: "line", distance: 100 feet }`. */
function rangeArea(range: unknown): { shape: AreaShape; size: number } | undefined {
  if (!isRecord(range) || !isRecord(range.distance) || typeof range.type !== 'string') return undefined
  const shape = RANGE_SHAPES[range.type]
  const per = FEET_PER[String(range.distance.type)]
  const amount = range.distance.amount
  return shape && per && typeof amount === 'number' && amount > 0 ? { shape, size: amount * per } : undefined
}

/** 5etools ranges that are no distance, in the app's words. */
const RANGE_WORDS: ReadonlyMap<string, string> = new Map([
  ['self', 'Self'],
  ['touch', 'Touch'],
  ['sight', 'Sight'],
  ['unlimited', 'Unlimited'],
  ['plane', 'Unlimited on the same plane'],
])

/**
 * A 5etools `range` in words, such as "150 feet" or "Self (15-foot cone)"; undefined when it says none. A special one may have
 * its words as its distance, as the export writes it.
 */
function rangeOf(range: unknown): string | undefined {
  if (!isRecord(range) || typeof range.type !== 'string') return undefined
  const { type, amount } = isRecord(range.distance) ? range.distance : {}
  if (range.type === 'special') return typeof type === 'string' ? type : 'Special'
  if (typeof type !== 'string') return undefined
  if (typeof amount !== 'number') return RANGE_WORDS.get(type)
  const shape = RANGE_SHAPES[range.type]
  return shape ? `Self (${amount} ${type} ${shape === 'sphere' || shape === 'cylinder' ? 'radius' : shape})` : `${amount} ${type}`
}

/** A 5etools `time` list as one line, such as "1 bonus action" or "1 action or 8 hours"; undefined when it says none. */
function timeOf(list: unknown): string | undefined {
  const times = (Array.isArray(list) ? list : []).filter(isRecord).filter((time) => typeof time.unit === 'string')
  const condition = (time: Json) => (typeof time.condition === 'string' ? untag(time.condition) : '')
  const words = times.map((time) => (time.unit === 'special' ? condition(time) || 'Special' : `${typeof time.number === 'number' ? time.number : 1} ${time.unit === 'bonus' ? 'bonus action' : time.unit}`))
  // What a reaction is taken on, which a choice has no place for.
  const on = times.length === 1 && times[0]!.unit === 'reaction' ? condition(times[0]!) : ''
  return [words.join(' or '), on].filter(Boolean).join(', ') || undefined
}

/** 5etools duration units as a spell's duration names them. */
const DURATION_UNITS = ['round', 'minute', 'hour', 'day', 'week', 'year', 'turn']

/** A 5etools `duration` list as one line, such as "Up to 1 minute", and whether it needs concentration. */
function durationOf(list: unknown): { duration?: string; concentration: boolean } {
  const first = Array.isArray(list) ? list.find(isRecord) : undefined
  if (!first) return { concentration: false }
  const concentration = first.concentration === true
  if (first.type === 'instant') return { duration: 'Instantaneous', concentration }
  if (first.type === 'permanent') return { duration: 'Until dispelled', concentration }
  if (first.type === 'timed' && isRecord(first.duration)) {
    const { type, amount } = first.duration
    if (typeof type === 'string' && DURATION_UNITS.includes(type) && typeof amount === 'number') {
      const span = `${amount} ${type}${amount === 1 ? '' : 's'}`
      return { duration: first.duration.upTo === true ? `Up to ${span}` : span, concentration }
    }
  }
  return { duration: typeof first.condition === 'string' ? untag(first.condition) : 'Special', concentration }
}

function importSpell(spell: unknown, index: number): ConvertedEntry {
  const label = isRecord(spell) && typeof spell.name === 'string' && spell.name.trim() ? spell.name : `Entry ${index + 1}`
  const skip = (skipped: string): ConvertedEntry => ({ index, label, kind: 'spell', skipped, notes: [] })
  if (!isRecord(spell)) return skip('Is not a spell object')
  const name = typeof spell.name === 'string' ? spell.name.trim() : ''
  if (!name) return skip('Has no name')
  if (isRecord(spell._copy)) return skip(`Copies "${typeof spell._copy.name === 'string' ? spell._copy.name : '?'}" (a 5etools _copy entry), which the import cannot follow`)
  // The area an export wrote as the first entry, as its range does not hold it, is taken off the text again, so an exported Spell comes back the same.
  const inRange = rangeArea(spell.range)
  const first = Array.isArray(spell.entries) ? spell.entries[0] : undefined
  const written = inRange || typeof first !== 'string' ? undefined : first === NO_AREA_WORDS ? null : areaFromWords(first)
  const entries = written !== undefined ? (spell.entries as unknown[]).slice(1) : spell.entries
  const higher = spell.entriesHigherLevel !== undefined ? renderEntries(spell.entriesHigherLevel) : ''
  const text = [entries !== undefined ? renderEntries(entries) : '', higher].filter(Boolean).join('\n')
  const tags = Array.isArray(spell.areaTags) ? spell.areaTags.map((t) => AREA_TAGS[String(t)]).filter(Boolean) : []
  const converted = spellFromFacts({
    name,
    text,
    source: sourceOf(spell),
    area: inRange ?? written,
    shapeHint: tags.length === 1 ? tags[0] : undefined,
    // An empty list says that it has none, as the export writes it.
    damageTypes: !Array.isArray(spell.damageInflict) ? undefined : spell.damageInflict.length ? spell.damageInflict : null,
    level: spellLevel(spell.level),
    castingTime: timeOf(spell.time),
    // A range is a must in 5etools, so the export writes a blank one as special, with no words.
    range: spell.source === EXPORT_SOURCE && isRecord(spell.range) && spell.range.type === 'special' && !spell.range.distance ? undefined : rangeOf(spell.range),
    save: Array.isArray(spell.savingThrow) ? spell.savingThrow.filter((s) => typeof s === 'string').join('/') : undefined,
    ...durationOf(spell.duration),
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
  if (!isRecord(root) || (!Array.isArray(root.monster) && !Array.isArray(root.spell)))
    return { ok: false, error: 'The file has no "monster" or "spell" list, so it is not a 5etools file' }
  const monsters = Array.isArray(root.monster) ? root.monster.map(importMonster) : []
  const spells = Array.isArray(root.spell) ? root.spell.map((spell, i) => importSpell(spell, monsters.length + i)) : []
  return { ok: true, entries: [...monsters, ...spells] }
}

// ---------------------------------------------------------------- Export

/** The homebrew source every exported monster names, so 5etools can load the file as homebrew. */
const EXPORT_SOURCE = 'DnDSplitter'

const CREATURE_TYPES = ['aberration', 'beast', 'celestial', 'construct', 'dragon', 'elemental', 'fey', 'fiend', 'giant', 'humanoid', 'monstrosity', 'ooze', 'plant', 'undead']

/** Alignment text back to 5etools codes, made by reading every code set the import understands. */
const ALIGNMENT_CODES: Map<string, string[]> = (() => {
  const sets: string[][] = [['U'], ['A'], ['N']]
  for (const lawChaos of ['L', 'N', 'C']) for (const goodEvil of ['G', 'N', 'E']) if (!(lawChaos === 'N' && goodEvil === 'N')) sets.push([lawChaos, goodEvil])
  sets.push(['L', 'G', 'NY', 'E'], ['C', 'G', 'NY', 'E'], ['L', 'NX', 'C', 'G'], ['L', 'NX', 'C', 'E'])
  sets.push(['NX', 'C', 'G', 'NY', 'E'], ['L', 'NX', 'G', 'NY', 'E'], ['L', 'NX', 'C', 'NY', 'E'], ['L', 'NX', 'C', 'G', 'NY'])
  return new Map(sets.map((codes) => [alignmentOf(codes)!, codes]))
})()

function exportType(text: string | undefined): Json {
  if (!text) return {}
  const match = /^([a-z]+)(?: \(([^()]*)\))?(?:, (.+))?$/.exec(text)
  if (!match || !CREATURE_TYPES.includes(match[1]!)) return { type: text }
  const [, base, tags, alignment] = match
  const out: Json = { type: tags ? { type: base, tags: tags.split(', ') } : base }
  if (alignment) out.alignment = ALIGNMENT_CODES.get(alignment) ?? [{ special: alignment }]
  return out
}

function exportSpeed(speed: string): { speed: Json; note?: string } {
  const out: Json = {}
  const leftOver: string[] = []
  for (const piece of speed.split(/,\s*(?![^()]*\))/)) {
    const equal = /^(burrow|climb|fly|swim) equal to its walking speed$/.exec(piece)
    const match = /^(?:(walk|burrow|climb|fly|swim)\s+)?(\d+)\s*ft\.(?:\s+(.+))?$/.exec(piece.trim())
    const mode = equal?.[1] ?? match?.[1] ?? 'walk'
    if ((!equal && !match) || mode in out) {
      leftOver.push(piece)
      continue
    }
    if (equal) out[mode] = true
    else if (match![3] === '(hover)' && mode === 'fly') {
      out.fly = Number(match![2])
      out.canHover = true
    } else out[mode] = match![3] ? { number: Number(match![2]), condition: match![3] } : Number(match![2])
  }
  if (Object.keys(out).length === 0) return { speed: { walk: 0 }, note: `Its speed "${speed}" is not in feet, so it is written as 0 ft.` }
  return leftOver.length ? { speed: out, note: `Part of its speed, "${leftOver.join(', ')}", is left out` } : { speed: out }
}


function exportDefences(text: string): string[] {
  return /^[a-z ]+(, [a-z ]+)*$/i.test(text) && !/ and /.test(text) ? text.split(', ') : [text]
}

function exportMonster(s: StatBlock, notes: ConverterExport['notes']): Json {
  const note = (message: string) => notes.push({ label: s.name, message })
  const speed = exportSpeed(s.speed)
  if (speed.note) note(speed.note)
  const monster: Json = {
    name: s.name,
    source: EXPORT_SOURCE,
    size: [Object.entries(SIZES).find(([, size]) => size === s.size)![0]],
    ...exportType(s.type),
    ac: [s.acNote ? { ac: s.ac, from: [s.acNote] } : s.ac],
    hp: s.hpFormula ? { average: s.hp, formula: s.hpFormula } : { special: String(s.hp) },
    speed: speed.speed,
  }
  if (s.abilities) Object.assign(monster, s.abilities)
  if (s.initiativeBonus !== undefined) monster.initiative = s.initiativeBonus
  if (s.savingThrows) monster.save = Object.fromEntries(Object.entries(s.savingThrows).map(([a, b]) => [a, signedBonus(b!)]))
  if (s.skills) monster.skill = Object.fromEntries(Object.entries(s.skills).map(([name, b]) => [name.toLowerCase(), signedBonus(b)]))
  if (s.senses) {
    const match = /^(?:(.*?),\s*)?passive Perception (\d+)$/.exec(s.senses)
    const others = match ? match[1] : s.senses
    if (others) monster.senses = others.split(', ')
    if (match) monster.passive = Number(match[2])
  }
  if (s.damageVulnerabilities) monster.vulnerable = exportDefences(s.damageVulnerabilities)
  if (s.damageResistances) monster.resist = exportDefences(s.damageResistances)
  if (s.damageImmunities) monster.immune = exportDefences(s.damageImmunities)
  if (s.conditionImmunities) monster.conditionImmune = exportDefences(s.conditionImmunities)
  if (s.languages) monster.languages = s.languages.split(', ')
  if (s.challenge) {
    const code = s.challenge.split(' ')[0]!
    monster.cr = challengeOf(code) === s.challenge ? code : s.challenge
  }
  for (const [section, key] of [
    ['traits', 'trait'],
    ['actions', 'action'],
    ['bonusActions', 'bonus'],
    ['reactions', 'reaction'],
    ['legendaryActions', 'legendary'],
  ] as const) {
    const list = s[section]
    if (list?.length) monster[key] = list.map((f) => ({ name: f.name, entries: f.text.split('\n') }))
  }
  if (s.legendaryActionsPerRound !== undefined) monster.legendaryActions = s.legendaryActionsPerRound
  if (s.text) monster.fluff = { entries: s.text.split('\n\n') }
  if (s.colour) note('Its colour has no 5etools field and is left out')
  if (s.lairActions?.length) note('Its lair actions are left out')
  if (s.image && isWebUrl(s.image)) monster.tokenUrl = s.image
  else if (s.image) note('Its Token Image is a file in the Library folder and is left out; only web URLs are exported')
  // The Stat Block's own source is left out without a note: a homebrew file must name its own, and that field is only
  // attribution, so a note per Stat Block would bury the others (a whole SRD would list hundreds).
  return monster
}

const SHAPE_TAGS: Record<AreaShape, string> = { sphere: 'S', cone: 'N', line: 'L', cube: 'C', cylinder: 'Y' }

/** A Spell's duration as a 5etools `duration` list; one that is no span of time 5etools knows is "special", with its words as the condition. */
function exportDuration({ duration = 'Instantaneous', concentration: needed }: SpellDetails): Json[] {
  const concentration = needed ? { concentration: true } : {}
  if (/^instantaneous$/i.test(duration)) return [{ type: 'instant', ...concentration }]
  if (/^until dispelled$/i.test(duration)) return [{ type: 'permanent', ends: ['dispel'], ...concentration }]
  const m = /^(up to )?(\d+) (round|minute|hour|day|week|year|turn)s?$/i.exec(duration)
  if (!m) return [{ type: 'special', ...(/^special$/i.test(duration) ? {} : { condition: duration }), ...concentration }]
  const upTo = m[1] && !needed ? { upTo: true } : {}
  return [{ type: 'timed', duration: { type: m[3]!.toLowerCase(), amount: Number(m[2]), ...upTo }, ...concentration }]
}

const TIME_UNITS: Record<string, string> = { action: 'action', 'bonus action': 'bonus', reaction: 'reaction', round: 'round', minute: 'minute', hour: 'hour' }

/** A casting time in the app's words as a 5etools `time` list; one 5etools has no unit for is "special", with its words as the condition. */
function exportTime(castingTime: string): Json[] {
  const { time, on } = takenOn(castingTime)
  const times = time.split(' or ').map((choice) => {
    const [, number, words] = /^(\d+) (.+?)s?$/.exec(choice) ?? []
    const unit = words && TIME_UNITS[words]
    return unit && { number: Number(number), unit, ...(on ? { condition: on } : {}) }
  })
  return times.every((t) => !!t) ? (times as Json[]) : [{ number: 1, unit: 'special', condition: castingTime }]
}

/**
 * A Spell's range as a 5etools `range`, and whether it holds its area too, as "Self (15-ft cone)" does.
 * 5etools must have one: a blank one is special, and so are words it has no field for, with those as the distance.
 */
function exportRange(spell: Spell, { range }: SpellDetails): { range: Json; holdsArea?: true } {
  if (!range) return { range: { type: 'special' } }
  const around = hasArea(spell) && widthInText(spell) && { type: spell.shape, distance: { type: 'feet', amount: spell.size } }
  if (around && inAppWords({ range: rangeOf(around) }).range === range) return { range: around, holdsArea: true }
  const word = [...RANGE_WORDS].find(([, words]) => words === range)?.[0]
  const [, amount, unit] = /^([\d,]+) (ft|miles?)$/.exec(range) ?? []
  if (amount) return { range: { type: 'point', distance: { type: unit === 'ft' ? 'feet' : 'miles', amount: Number(amount.replace(/,/g, '')) } } }
  return { range: word ? { type: 'point', distance: { type: word } } : { type: 'special', distance: { type: range } } }
}

/**
 * A Spell as a 5etools spell (ADR-0028), with the details it has (ADR-0041): its area's shape in `areaTags` and the whole area in
 * its `range` when the Spell's says it ("Self (15-ft cone)"), else in words ("20-foot-radius sphere") as the first entry; its damage type in
 * `damageInflict`; its text as `entries`. What its text has and the Spell does not is said to be none.
 */
function exportSpell(spell: Spell, notes: ConverterExport['notes']): Json {
  const details = inAppWords(spell)
  const { range, holdsArea } = exportRange(spell, details)
  const savingThrow = saveAbilities(details.save)?.map((ability) => ABILITY_NAMES[ability].toLowerCase())
  const none = misread(spell)
  const area = hasArea(spell) ? (holdsArea ? [] : [spellAreaWords(spell)]) : none.area ? [NO_AREA_WORDS] : []
  if (details.save && !savingThrow) notes.push({ label: spell.name, message: `5etools has no field for its save "${details.save}", which is left out` })
  return {
    name: spell.name,
    source: EXPORT_SOURCE,
    ...(details.level !== undefined ? { level: details.level } : {}),
    ...(details.castingTime ? { time: exportTime(details.castingTime) } : {}),
    range,
    ...(hasArea(spell) ? { areaTags: [SHAPE_TAGS[spell.shape]] } : {}),
    ...(spell.damageType ? { damageInflict: [spell.damageType] } : none.damageType ? { damageInflict: [] } : {}),
    ...(savingThrow ? { savingThrow } : {}),
    duration: exportDuration(details),
    entries: [...area, ...(spell.text ? spell.text.split('\n') : [])],
  }
}

function exportFile(statBlocks: StatBlock[], spells: Spell[] = []): ConverterExport {
  const notes: ConverterExport['notes'] = []
  const monster = statBlocks.map((s) => exportMonster(s, notes))
  const file = {
    _meta: {
      sources: [{ json: EXPORT_SOURCE, abbreviation: 'DnDS', full: 'DnD Splitter Library', version: '1', authors: ['DnD Splitter'], convertedBy: ['DnD Splitter'] }],
    },
    monster,
    ...(spells.length ? { spell: spells.map((s) => exportSpell(s, notes)) } : {}),
  }
  return { text: `${JSON.stringify(file, null, 2)}\n`, notes }
}

export const fivetools: LibraryConverter = {
  id: '5etools',
  name: '5etools',
  extensions: ['json'],
  importFile,
  exportFile,
}

/**
 * Feature Templates (ADR-0019): a Feature's wording with placeholders for the numbers that depend on the monster,
 * filled in from a Stat Block's ability scores, challenge and name.
 */
import type { Ability, AbilityScores, FeatureSection } from './library'
import type { StatBlockDraft } from './statBlockDraft'

/** What a Feature Template is filled in from: the parts of a Stat Block that scale it. */
export interface ScalingSource {
  name: string
  abilities?: AbilityScores
  challenge?: string
}

const modifier = (score: number) => Math.floor((score - 10) / 2)
const signed = (n: number) => (n < 0 ? `-${-n}` : `+${n}`)

/** The challenge rating at the start of a challenge line, such as 0.25 for "1/4 (50 XP)", or null when unreadable. */
export function challengeRating(challenge: string | undefined): number | null {
  const match = /^\s*(\d+)(?:\s*\/\s*(\d+))?/.exec(challenge ?? '')
  if (!match) return null
  return match[2] ? Number(match[1]) / Number(match[2]) : Number(match[1])
}

/** The proficiency bonus a challenge rating gives: +2 up to CR 4, +3 up to CR 8, and so on. */
export function proficiencyBonus(cr: number): number {
  return Math.max(2, Math.ceil(cr / 4) + 1)
}

/**
 * The template filled in from the Stat Block, or null when it has no ability scores or no readable challenge to
 * scale with.
 */
export function fillTemplate(template: string, source: ScalingSource): string | null {
  const cr = challengeRating(source.challenge)
  const abilities = source.abilities
  if (cr === null || !abilities) return null
  const pb = proficiencyBonus(cr)
  const mod = (arg: string) => {
    const ability = arg.trim().toLowerCase()
    return ability === 'finesse' ? Math.max(modifier(abilities.str), modifier(abilities.dex)) : modifier(abilities[ability as Ability])
  }
  return template.replace(PLACEHOLDER, (whole, kind: string, arg: string | undefined, offset: number) => {
    // A placeholder still being typed, such as "{atk:de", stays as written.
    if ((kind === 'atk' || kind === 'mod' || kind === 'dc') && !ABILITY_ARGS.includes(arg?.trim().toLowerCase() ?? '')) return whole
    switch (kind) {
      case 'name': {
        const the = startsSentence(template, offset) ? 'The' : 'the'
        return `${the} ${source.name.trim().toLowerCase()}`
      }
      case 'dmg':
        return damage(arg!, mod) ?? whole
      case 'atk':
        return signed(mod(arg!) + pb)
      case 'mod':
        return signed(mod(arg!))
      case 'dc':
        return String(8 + pb + mod(arg!))
      case 'pb':
        return signed(pb)
      default:
        return whole
    }
  })
}

const PLACEHOLDER = /\{(atk|mod|dc|dmg|pb|name)(?::([^}]*))?\}/g

/** Whether text at `offset` starts a sentence: the start of the text, a line, or after ". ", "! " or "? ". */
function startsSentence(text: string, offset: number): boolean {
  return /(^|[.!?]\s+|\n\s*)$/.test(text.slice(0, offset))
}

/**
 * Damage such as `1d6+str` as a stat block writes it, "5 (1d6 + 2)": the average (at least 1) and then the dice with
 * the summed modifier. Dice never scale. Null when a part is neither dice, an ability nor a number.
 */
function damage(arg: string, mod: (ability: string) => number): string | null {
  const dice: string[] = []
  let average = 0
  let bonus = 0
  for (const part of arg.split('+').map((p) => p.trim().toLowerCase())) {
    const roll = /^(\d+)d(\d+)$/.exec(part)
    if (roll) {
      dice.push(part)
      average += (Number(roll[1]) * (Number(roll[2]) + 1)) / 2
    } else if (/^-?\d+$/.test(part)) bonus += Number(part)
    else if (ABILITY_ARGS.includes(part)) bonus += mod(part)
    else return null
  }
  if (!dice.length) return null
  const formula = `${dice.join(' + ')}${bonus > 0 ? ` + ${bonus}` : bonus < 0 ? ` - ${-bonus}` : ''}`
  return `${Math.max(1, Math.floor(average + bonus))} (${formula})`
}

/** What is wrong with the first bad placeholder in a template, or null when all are fine. Other braces are kept as text. */
export function templateProblem(template: string): string | null {
  for (const match of template.matchAll(PLACEHOLDER)) {
    const [whole, kind, arg] = match
    if (kind === 'pb' || kind === 'name') {
      if (arg !== undefined) return `"${whole}" takes nothing after "${kind}"`
    } else if (kind === 'dmg') {
      if (arg === undefined || damage(arg, () => 0) === null) return `"${whole}" needs dice and an ability, such as {dmg:1d6+str}`
    } else if (arg === undefined || !ABILITY_ARGS.includes(arg.trim().toLowerCase()))
      return `"${whole}" needs an ability: str, dex, con, int, wis, cha or finesse`
  }
  return null
}

/** What may stand for an ability in a placeholder: one of the six, or `finesse` for the higher of Str and Dex. */
export const ABILITY_ARGS: readonly string[] = ['str', 'dex', 'con', 'int', 'wis', 'cha', 'finesse']

// ---------------------------------------------------------------- working out templates from plain Features

/** A template worked out from plain Features: scaled, without numbers to scale, or with numbers that do not add up. */
export type ParsedTemplate = { kind: 'scaled'; template: string } | { kind: 'plain' } | { kind: 'notScaled' }

/** One number in a Feature's text that scales, and the abilities (or `none`, for damage without a modifier) it fits. */
interface Slot {
  kind: 'atk' | 'dmg' | 'dc'
  start: number
  end: number
  /** The dice of a damage slot, such as "1d6". */
  dice?: string
  /** The ability of the saving throw a DC slot names, such as `str` for "DC 11 Strength saving throw". */
  save?: string
  fits: Set<string>
}

const ABILITY_NAMES: Record<string, Ability> = { strength: 'str', dexterity: 'dex', constitution: 'con', intelligence: 'int', wisdom: 'wis', charisma: 'cha' }
/** Weapon attacks scale by Str or Dex, spell attacks by a spellcasting ability; other numbers by any ability. */
const WEAPON = new Set(['str', 'dex', 'finesse', 'none'])
const SPELLCASTING = new Set(['int', 'wis', 'cha', 'none'])

const SIX: readonly Ability[] = ['str', 'dex', 'con', 'int', 'wis', 'cha']
const minus = (sign: string) => sign === '-' || sign === '−'
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The scaling numbers in a Feature's text, in order, each with the abilities of this Stat Block it fits. */
function slotsOf(text: string, source: ScalingSource): Slot[] {
  const cr = challengeRating(source.challenge)
  const abilities = source.abilities
  const pb = cr === null ? 0 : proficiencyBonus(cr)
  const scaled = cr !== null && !!abilities
  const mods: [string, number][] = scaled
    ? [...SIX.map((a) => [a, modifier(abilities[a])] as [string, number]), ['finesse', Math.max(modifier(abilities.str), modifier(abilities.dex))]]
    : []
  const allowed = /weapon attack/i.test(text) ? WEAPON : /spell attack/i.test(text) ? SPELLCASTING : null
  const fitting = (value: number, kind: Slot['kind'] = 'atk') =>
    new Set(mods.filter(([a, m]) => m === value && (kind === 'dc' || !allowed || allowed.has(a))).map(([a]) => a))
  const slots: Slot[] = []
  for (const m of text.matchAll(/([+\-−])\s?(\d+)(?= to hit)/g)) {
    const value = (minus(m[1]) ? -1 : 1) * Number(m[2])
    slots.push({ kind: 'atk', start: m.index!, end: m.index! + m[0].length, fits: fitting(value - pb) })
  }
  for (const m of text.matchAll(/(\d+) \((\d+d\d+)(?:\s*([+\-−])\s*(\d+))?\)/g)) {
    const bonus = m[3] ? (minus(m[3]) ? -1 : 1) * Number(m[4]) : 0
    const [count, sides] = m[2].split('d').map(Number)
    const adds = Math.max(1, Math.floor((count * (sides + 1)) / 2 + bonus)) === Number(m[1])
    const fits = !adds || !scaled ? new Set<string>() : fitting(bonus, 'dmg')
    if (adds && !m[3]) fits.add('none')
    slots.push({ kind: 'dmg', start: m.index!, end: m.index! + m[0].length, dice: m[2], fits })
  }
  for (const m of text.matchAll(/(?<=\bDC )(\d+)(?: (\w+) saving throw)?/g)) {
    const save = ABILITY_NAMES[m[2]?.toLowerCase() ?? '']
    slots.push({ kind: 'dc', start: m.index!, end: m.index! + m[1].length, ...(save ? { save } : {}), fits: fitting(Number(m[1]) - 8 - pb, 'dc') })
  }
  return slots.sort((a, b) => a.start - b.start)
}

const ATTACK_ORDER = ['str', 'dex', 'finesse', 'con', 'int', 'wis', 'cha']
const SPELL_ORDER = ['int', 'wis', 'cha', 'str', 'dex', 'finesse', 'con']
const SAVE_ORDER = ['con', 'wis', 'cha', 'int', 'dex', 'str', 'finesse']

/** The ability a slot uses, among those it fits: finesse for a Str and Dex tie, a damage roll's attack ability first. */
function choose(slot: Slot, spell: boolean, attack: string | undefined): string {
  const fits = slot.fits
  if (slot.kind === 'dc') return slot.save && fits.has(slot.save) ? slot.save : SAVE_ORDER.find((a) => fits.has(a))!
  if (slot.kind === 'dmg') {
    if (attack && fits.has(attack)) return attack
    if (fits.has('none')) return 'none'
  }
  if (fits.has('str') && fits.has('dex')) return 'finesse'
  return (spell ? SPELL_ORDER : ATTACK_ORDER).find((a) => fits.has(a))!
}

/** A template worked out from one plain Feature of a Stat Block. */
export function parseFeature(text: string, source: ScalingSource): ParsedTemplate {
  return parseFeatureVersion([{ text, source }])
}

/**
 * A template worked out from the same Feature on several Stat Blocks: one version, the same text once the numbers are
 * taken out. Each number gets an ability every Stat Block agrees on, so one Stat Block can settle another's Str and Dex
 * tie; Stat Blocks whose numbers do not add up are left out, and when none add up the version is not scaled.
 */
export function parseFeatureVersion(members: { text: string; source: ScalingSource }[]): ParsedTemplate {
  if (!members.length) return { kind: 'plain' }
  const parsed = members.map((m) => ({ ...m, slots: slotsOf(m.text, m.source) }))
  const [first] = parsed
  if (!first.slots.length) {
    const named = withName(first.text, first.source.name)
    return named === first.text ? { kind: 'plain' } : { kind: 'scaled', template: named }
  }
  const fine = parsed.filter((m) => m.slots.length === first.slots.length && m.slots.every((s) => s.fits.size > 0))
  if (!fine.length) return { kind: 'notScaled' }

  const base = fine[0]
  const slots = base.slots.map((slot, i) => {
    const agreed = new Set([...slot.fits].filter((a) => fine.every((m) => m.slots[i].fits.has(a))))
    return { ...slot, fits: agreed.size ? agreed : slot.fits }
  })
  const spell = /\bspell/i.test(base.text)
  const attack = slots.find((s) => s.kind === 'atk')
  const attackAbility = attack && choose(attack, spell, undefined)
  let template = ''
  let at = 0
  for (const slot of slots) {
    const ability = choose(slot, spell, attackAbility)
    const placeholder = slot.kind === 'dmg' ? `{dmg:${slot.dice}${ability === 'none' ? '' : `+${ability}`}}` : `{${slot.kind}:${ability}}`
    template += base.text.slice(at, slot.start) + placeholder
    at = slot.end
  }
  return { kind: 'scaled', template: withName(template + base.text.slice(at), base.source.name) }
}

/** Text with "the goblin" (any case) put back as `{name}`. */
function withName(text: string, name: string): string {
  const trimmed = name.trim()
  if (!trimmed) return text
  return text.replace(new RegExp(`\\bthe ${escapeRegExp(trimmed)}\\b`, 'gi'), '{name}')
}

// ---------------------------------------------------------------- the Stat Block editor

const FEATURE_SECTION_KEYS: readonly FeatureSection[] = ['traits', 'actions', 'bonusActions', 'reactions', 'legendaryActions', 'lairActions']

/** What the editor's form scales with: its name, its six ability scores once all are whole numbers from 1 to 30, its challenge. */
export function scalingSourceOfDraft(draft: StatBlockDraft): ScalingSource {
  const scores = SIX.map((a) => draft.abilities[a].trim())
  const complete = scores.every((s) => /^\d+$/.test(s) && Number(s) >= 1 && Number(s) <= 30)
  return {
    name: draft.name,
    challenge: draft.challenge,
    ...(complete ? { abilities: Object.fromEntries(SIX.map((a, i) => [a, Number(scores[i])])) as AbilityScores } : {}),
  }
}

/**
 * The template "Make template" gives a plain Feature: worked out from its own Stat Block when its numbers add up,
 * otherwise its text as written, for the DM to put placeholders in.
 */
export function templateOf(text: string, source: ScalingSource): string {
  const parsed = parseFeature(text, source)
  return parsed.kind === 'scaled' ? parsed.template : text
}

/** Whether the form has what scaling needs: all six ability scores and a readable challenge. */
export function canScale(source: ScalingSource): boolean {
  return !!source.abilities && challengeRating(source.challenge) !== null
}

/**
 * The draft with the text of every templated Feature filled in again from its name, ability scores and challenge
 * (ADR-0019). Without those, each keeps its last filled-in text. Plain Features are never touched.
 */
export function rescaleDraft(draft: StatBlockDraft): StatBlockDraft {
  const source = scalingSourceOfDraft(draft)
  if (!canScale(source)) return draft
  const next = { ...draft }
  for (const section of FEATURE_SECTION_KEYS)
    next[section] = draft[section].map((f) => {
      if (!f.template) return f
      const text = fillTemplate(f.template, source)
      return text === null || text === f.text ? f : { ...f, text }
    })
  return next
}

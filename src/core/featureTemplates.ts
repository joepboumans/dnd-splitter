/**
 * Feature Templates (ADR-0019): a Feature's wording with placeholders for the numbers that depend on the monster,
 * filled in from a Stat Block's ability scores, challenge and name.
 */
import { ABILITIES, abilityModifier, type Ability, type AbilityScores } from './library'
import { ABILITY_ARGS, damageText, PLACEHOLDER } from './templatePlaceholders'

export { templateProblem } from './templatePlaceholders'

/** What a Feature Template is filled in from: the parts of a Stat Block that scale it. */
export interface ScalingSource {
  name: string
  abilities?: AbilityScores
  challenge?: string
}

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
    return ability === 'finesse' ? Math.max(abilityModifier(abilities.str), abilityModifier(abilities.dex)) : abilityModifier(abilities[ability as Ability])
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
        return damageText(arg!, mod) ?? whole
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

/** Whether text at `offset` starts a sentence: the start of the text, a line, or after ". ", "! " or "? ". */
function startsSentence(text: string, offset: number): boolean {
  return /(^|[.!?]\s+|\n\s*)$/.test(text.slice(0, offset))
}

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
  fits: Set<string>
}

/** Weapon attacks scale by Str or Dex, spell attacks by a spellcasting ability; other numbers by any ability. */
const WEAPON = new Set(['str', 'dex', 'finesse', 'none'])
const SPELLCASTING = new Set(['int', 'wis', 'cha', 'none'])

const minus = (sign: string) => sign === '-' || sign === '−'
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The scaling numbers in a Feature's text, in order, each with the abilities of this Stat Block it fits. */
function slotsOf(text: string, source: ScalingSource): Slot[] {
  const cr = challengeRating(source.challenge)
  const abilities = source.abilities
  const pb = cr === null ? 0 : proficiencyBonus(cr)
  const scaled = cr !== null && !!abilities
  const mods: [string, number][] = scaled
    ? [...ABILITIES.map((a) => [a, abilityModifier(abilities[a])] as [string, number]), ['finesse', Math.max(abilityModifier(abilities.str), abilityModifier(abilities.dex))]]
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
  for (const m of text.matchAll(/(?<=\bDC )(\d+)/g)) slots.push({ kind: 'dc', start: m.index!, end: m.index! + m[0].length, fits: fitting(Number(m[1]) - 8 - pb, 'dc') })
  return slots.sort((a, b) => a.start - b.start)
}

const ATTACK_ORDER = ['str', 'dex', 'finesse', 'con', 'int', 'wis', 'cha']
const SPELL_ORDER = ['int', 'wis', 'cha', 'str', 'dex', 'finesse', 'con']
const SAVE_ORDER = ['con', 'wis', 'cha', 'int', 'dex', 'str', 'finesse']

/** The ability a slot uses, among those it fits: finesse for a Str and Dex tie, a damage roll's attack ability first. */
function choose(slot: Slot, spell: boolean, attack: string | undefined, tieBreak: StrOrDex | undefined): string {
  const fits = slot.fits
  // The saving throw a text names is the target's, which says nothing of the ability behind the DC.
  if (slot.kind === 'dc') return SAVE_ORDER.find((a) => fits.has(a))!
  if (slot.kind === 'dmg') {
    if (attack && fits.has(attack)) return attack
    if (fits.has('none')) return 'none'
  }
  if (fits.has('str') && fits.has('dex')) return tieBreak ?? 'finesse'
  return (spell ? SPELL_ORDER : ATTACK_ORDER).find((a) => fits.has(a))!
}

/** A plain Feature's text and the Stat Block it is on. */
export interface FeatureSource {
  text: string
  source: ScalingSource
}

type StrOrDex = 'str' | 'dex'

/**
 * Which of Str and Dex the attack of a Feature uses, as the Stat Blocks that have it show (any version of it): the one
 * every attack that fits only Str or only Dex agrees on. Undefined when none shows, or they disagree; a Str and Dex
 * tie is then finesse.
 */
export function strOrDexShown(features: FeatureSource[]): StrOrDex | undefined {
  const shown = new Set<StrOrDex>()
  for (const { text, source } of features)
    for (const slot of slotsOf(text, source))
      if (slot.kind === 'atk' && slot.fits.has('str') !== slot.fits.has('dex')) shown.add(slot.fits.has('str') ? 'str' : 'dex')
  return shown.size === 1 ? [...shown][0] : undefined
}

/** A template worked out from one plain Feature of a Stat Block. */
export function parseFeature(text: string, source: ScalingSource): ParsedTemplate {
  return parseFeatureVersion([{ text, source }])
}

/**
 * A template worked out from the same Feature on several Stat Blocks: one version, the same text once the numbers are
 * taken out. Each number gets an ability every Stat Block agrees on, so one Stat Block can settle another's Str and Dex
 * tie; a tie left over goes to `tieBreak` (what the rest of the name group shows, `strOrDexShown`), else finesse.
 * Stat Blocks whose numbers do not add up are left out, and when none add up the version is not scaled.
 */
export function parseFeatureVersion(members: FeatureSource[], tieBreak?: StrOrDex): ParsedTemplate {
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
  const attackAbility = attack && choose(attack, spell, undefined, tieBreak)
  let template = ''
  let at = 0
  for (const slot of slots) {
    const ability = choose(slot, spell, attackAbility, tieBreak)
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

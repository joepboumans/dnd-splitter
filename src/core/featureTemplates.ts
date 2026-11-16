/**
 * Feature Templates (ADR-0019): a Feature's wording with placeholders for the numbers that depend on the monster,
 * filled in from a Stat Block's ability scores, challenge and name.
 */
import type { Ability, AbilityScores } from './library'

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

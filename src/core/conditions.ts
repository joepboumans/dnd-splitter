// Conditions on Combatants (ADR-0013): the 15 5e conditions, the DM's named Custom Conditions (ADR-0025) and free-text
// tags, each with an optional duration.
import { contentId } from './contentId'
import type { TurnBoundary } from './turnExpiry'

/** The 15 conditions of the 5e rules, by id; players see these as icons on the Turn Order Strip. */
export const FIVE_E_CONDITIONS = [
  'blinded',
  'charmed',
  'deafened',
  'exhaustion',
  'frightened',
  'grappled',
  'incapacitated',
  'invisible',
  'paralyzed',
  'petrified',
  'poisoned',
  'prone',
  'restrained',
  'stunned',
  'unconscious',
] as const
export type FiveECondition = (typeof FIVE_E_CONDITIONS)[number]

export function isFiveECondition(id: unknown): id is FiveECondition {
  return (FIVE_E_CONDITIONS as readonly unknown[]).includes(id)
}

/** The Condition Icon size (#206): the least an icon's diameter on a Token is, as a share of a Square. */
export const CONDITION_ICON_SIZE = { min: 0.25, max: 0.6, step: 0.05, default: 0.4 } as const

/** `size` kept between 0.25 and 0.6, to the nearest step of 0.05. */
export function clampConditionIconSize(size: number): number {
  const { min, max, step } = CONDITION_ICON_SIZE
  return Math.round(Math.min(max, Math.max(min, size)) / step) / (1 / step)
}

/** "Blinded" for `blinded`. */
export function fiveELabel(id: FiveECondition): string {
  return id[0].toUpperCase() + id.slice(1)
}

/**
 * A Custom Condition (ADR-0025): named once by the DM, reused in every Project and seen by players. The Library keeps
 * the app-wide list and each Project a copy of those it uses.
 */
export interface CustomCondition {
  name: string
  description?: string
  /**
   * The id of its uploaded Condition Icon (ADR-0032), in the Library's list and the Project's copy; unset when it has
   * none. A chip on a Combatant never carries one: the Session knows which icon each name uses.
   */
  icon?: string
}

/** Custom Condition names are unique ignoring case. */
export function customConditionKey(name: string): string {
  return name.trim().toLowerCase()
}

/** Why a new Custom Condition can't be called `name`: a 5e condition, one of the `saved` ones or the Concentrating mark is. Null when it can. */
export function takenConditionName(name: string, saved: readonly CustomCondition[]): string | null {
  const key = customConditionKey(name)
  const fiveE = FIVE_E_CONDITIONS.find((id) => customConditionKey(fiveELabel(id)) === key)
  if (fiveE) return `"${fiveELabel(fiveE)}" is a 5e condition`
  if (key === 'concentrating') return '"Concentrating" is a mark of its own'
  const custom = saved.find((c) => customConditionKey(c.name) === key)
  return custom ? `"${custom.name}" is already a Custom Condition` : null
}

/**
 * A Condition on one Combatant: a 5e condition, a Custom Condition (with the Project's copy of its description) or a
 * free-text tag (DM-only), ending at `ends` if set.
 */
export type Condition = { id: string; combatantId: string; ends?: TurnBoundary } & (
  | { kind: '5e'; condition: FiveECondition }
  | ({ kind: 'custom' } & CustomCondition)
  | { kind: 'tag'; tag: string }
)

export function conditionLabel(c: Condition): string {
  return c.kind === '5e' ? fiveELabel(c.condition) : conditionName(c)
}

/** What names a Condition: a 5e condition's id, a Custom Condition's name or a tag's text. */
export function conditionName(c: Condition): string {
  return c.kind === '5e' ? c.condition : c.kind === 'custom' ? c.name : c.tag
}

/** A Condition as players see it on the Turn Order Strip: a 5e condition or a Custom Condition by name, never a tag. */
export type PlayerCondition = { kind: '5e'; condition: FiveECondition } | { kind: 'custom'; name: string }

/** What players may see of a Condition; null for a tag, which is the DM's only. */
export function playerCondition(c: Condition): PlayerCondition | null {
  if (c.kind === '5e') return { kind: '5e', condition: c.condition }
  if (c.kind === 'custom') return { kind: 'custom', name: c.name }
  return null
}

/**
 * What a Condition Icon is drawn for (ADR-0032): a 5e condition, whose built-in icon an upload can replace, or a
 * Custom Condition by name (ignoring case).
 */
export type ConditionIconTarget = PlayerCondition

/** One key per icon target: "5e:prone", "custom:hexed". */
export function conditionIconKey(target: ConditionIconTarget): string {
  return target.kind === '5e' ? `5e:${target.condition}` : `custom:${customConditionKey(target.name)}`
}

/** An uploaded Condition Icon's id (its 128 px WebP's content hash): the same in the Library and every Project. */
export function conditionIconId(webp: Uint8Array): string {
  return contentId('condition-icon', webp)
}

/** The folder, in the Library and in a Project file, holding the uploaded Condition Icons, one `<id>.webp` each. */
export const CONDITION_ICONS_DIR = 'condition-icons'

/**
 * Each uploaded icon that Custom Conditions and the 5e replacements in `fiveEIcons` name, with the target it is drawn
 * for: the Custom Conditions first, in order. Entries without an icon, and keys that are no 5e condition, are left out.
 */
export function conditionIconTargets(customConditions: CustomCondition[], fiveEIcons: Partial<Record<string, string>>): { target: ConditionIconTarget; icon: string }[] {
  return [
    ...customConditions.flatMap((c) => (c.icon ? [{ target: { kind: 'custom' as const, name: c.name }, icon: c.icon }] : [])),
    ...Object.entries(fiveEIcons).flatMap(([condition, icon]) => (isFiveECondition(condition) && icon ? [{ target: { kind: '5e' as const, condition }, icon }] : [])),
  ]
}

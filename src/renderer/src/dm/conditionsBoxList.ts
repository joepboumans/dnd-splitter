// The Conditions box's list (step 1): what it offers for the typed text, in which order, and which entries are already
// on the Combatant, and how Up and Down move its highlight. Pure, so it can be unit-tested.
import { customConditionKey, FIVE_E_CONDITIONS, fiveELabel, takenConditionName, type CustomCondition, type FiveECondition } from '../../../core/conditions'
import type { Command, ConditionView, TurnDuration } from '../../../core/types'

/**
 * One choice in the list. `on` is what is already on the Combatant: the Condition's id, or 'concentrating' for its
 * mark; null when it is not on. `tag` is a Tag (DM only), typed or already on; `new` is the typed text as a new Custom
 * Condition.
 */
export type BoxEntry = (
  | { kind: 'concentrating' }
  | { kind: '5e'; condition: FiveECondition }
  | { kind: 'custom'; custom: CustomCondition }
  | { kind: 'tag'; text: string }
  | { kind: 'new'; name: string }
) & { on: string | null }

/** What a Combatant has on, as far as the list needs it. */
export interface OnCombatant {
  conditions: Pick<ConditionView, 'id' | 'kind' | 'name'>[]
  concentrating: unknown
}

/** "Poisoned", "Hexed", '"secret door" as a Tag (DM only)'. */
export function entryLabel(e: BoxEntry): string {
  if (e.kind === 'concentrating') return 'Concentrating'
  if (e.kind === '5e') return fiveELabel(e.condition)
  if (e.kind === 'custom') return e.custom.name
  if (e.kind === 'tag') return `"${e.text}" as a Tag (DM only)`
  return `"${e.name}" as a new Custom Condition`
}

/**
 * Concentrating first, then the 5e conditions, the saved Custom Conditions and the Combatant's Tags whose name contains
 * the typed text, ignoring case. Typed text that matches no entry exactly comes last as a Tag, then as a new Custom
 * Condition: the Tag first, so Enter on a private note never shows it to players.
 */
export function conditionsBoxEntries(typed: string, c: OnCombatant, saved: CustomCondition[]): BoxEntry[] {
  const key = customConditionKey(typed)
  const has = (kind: ConditionView['kind'], name: string) => c.conditions.find((k) => k.kind === kind && customConditionKey(k.name) === customConditionKey(name))?.id ?? null
  const entries: BoxEntry[] = []
  if ('concentrating'.includes(key)) entries.push({ kind: 'concentrating', on: c.concentrating ? 'concentrating' : null })
  for (const id of FIVE_E_CONDITIONS) if (fiveELabel(id).toLowerCase().includes(key)) entries.push({ kind: '5e', condition: id, on: has('5e', id) })
  for (const s of matchingCustomConditions(typed, saved)) entries.push({ kind: 'custom', custom: s, on: has('custom', s.name) })
  for (const k of c.conditions) if (k.kind === 'tag' && customConditionKey(k.name).includes(key)) entries.push({ kind: 'tag', text: k.name, on: k.id })
  if (key && !takenConditionName(typed, saved) && !entries.some((e) => e.kind === 'tag' && customConditionKey(e.text) === key)) {
    const text = typed.trim()
    entries.push({ kind: 'tag', text, on: null }, { kind: 'new', name: text, on: null })
  }
  return entries
}

/** What choosing an entry that is on does: takes it off. Null when it is not on, and for Concentrating, which step 2 replaces. */
export function takeOffCommand(e: BoxEntry): Command | null {
  return e.on && e.kind !== 'concentrating' ? { type: 'removeCondition', conditionId: e.on } : null
}

/**
 * What "Put on" dispatches for the chosen entry, timed if `ends`. `detail` is what step 2 typed: the spell for
 * Concentrating, the description of a new Custom Condition; ignored when blank.
 */
export function putOnCommand(e: BoxEntry, combatantId: string, detail: string, ends: TurnDuration | undefined): Command {
  const timed = ends ? { ends } : {}
  const typed = detail.trim()
  if (e.kind === 'concentrating') return { type: 'setConcentration', combatantId, ...(typed ? { spell: typed } : {}), ...timed }
  const what = e.kind === '5e' ? { condition: e.condition } : e.kind === 'custom' ? { custom: e.custom } : e.kind === 'new' ? { custom: { name: e.name, ...(typed ? { description: typed } : {}) } } : { tag: e.text }
  return { type: 'addCondition', combatantId, ...what, ...timed }
}

/** The saved Custom Conditions whose name contains `typed`, ignoring case. */
export function matchingCustomConditions(typed: string, saved: CustomCondition[]): CustomCondition[] {
  const key = customConditionKey(typed)
  return saved.filter((s) => customConditionKey(s.name).includes(key))
}

/** The highlighted entry after Down (`by` 1) or Up (-1), wrapping round; null with none to highlight. */
export function moveHighlight(current: number | null, by: 1 | -1, count: number): number | null {
  if (count === 0) return null
  if (current === null) return by === 1 ? 0 : count - 1
  return (current + by + count) % count
}

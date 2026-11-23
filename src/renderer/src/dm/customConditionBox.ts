// The Custom Condition box's keyboard rules (ADR-0025): which saved Custom Conditions it suggests, how Up and Down move
// the highlight through them, and what Enter adds. Pure, so it can be unit-tested.
import { customConditionKey, type CustomCondition } from '../../../core/conditions'

/** The saved Custom Conditions whose name contains `typed`, ignoring case. */
export function matchingCustomConditions(typed: string, saved: CustomCondition[]): CustomCondition[] {
  const key = customConditionKey(typed)
  return saved.filter((s) => customConditionKey(s.name).includes(key))
}

/** The highlighted suggestion after Down (`by` 1) or Up (-1), wrapping round; null with none to highlight. */
export function moveHighlight(current: number | null, by: 1 | -1, count: number): number | null {
  if (count === 0) return null
  if (current === null) return by === 1 ? 0 : count - 1
  return (current + by + count) % count
}

/**
 * What Enter adds: the highlighted suggestion, else the saved one of exactly the typed name, else the typed name as a
 * new Custom Condition. Null with nothing typed and nothing highlighted.
 */
export function customConditionOnEnter(typed: string, matching: CustomCondition[], highlight: number | null): { saved: CustomCondition } | { typed: string } | null {
  const picked = highlight === null ? undefined : matching[highlight]
  if (picked) return { saved: picked }
  const key = customConditionKey(typed)
  if (!key) return null
  const known = matching.find((s) => customConditionKey(s.name) === key)
  return known ? { saved: known } : { typed: typed.trim() }
}

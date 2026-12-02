// The saved Custom Conditions (ADR-0025) the Conditions box suggests, and how Up and Down move a list's highlight. Pure,
// so it can be unit-tested.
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

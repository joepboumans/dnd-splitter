// Dragging a row to reorder (ADR-0015, ADR-0016): one rule for the Start combat screen and the Combat Tracker during
// Combat. Dragging changes only the order, never an initiative; what a drop does depends on what it lands on.

/** A row being dragged, or dropped on: a monster, a PC or the Lair, with its Group (monsters only). */
export interface DragRow {
  id: string
  kind: 'monster' | 'pc' | 'lair'
  groupId: string | null
}

/** Where a row is dropped: on a Group's header, or on a row. */
export type DropOn = { groupId: string } | { rowId: string }

/** What a drop does: join a Group, or move to `toIndex` (counted with the dragged row taken out). */
export type DropAction = { join: string } | { moveTo: number }

/**
 * What dropping `draggedId` on `on` does, over `order` (top to bottom). A monster dropped on a Group's header, or on a
 * member of a Group it is not in, joins that Group. Anything else dropped on a header lands just above the Group; on a
 * row, it takes that row's place. Null when the drop changes nothing.
 */
export function dropAction(order: DragRow[], draggedId: string, on: DropOn): DropAction | null {
  const dragged = order.find((r) => r.id === draggedId)
  if (!dragged) return null
  const target = 'rowId' in on ? order.find((r) => r.id === on.rowId) : undefined
  const groupId = 'groupId' in on ? on.groupId : (target?.groupId ?? null)
  if (dragged.kind === 'monster' && groupId && groupId !== dragged.groupId) return { join: groupId }
  const from = order.indexOf(dragged)
  if ('groupId' in on) {
    if (groupId === dragged.groupId) return null
    const first = order.findIndex((r) => r.groupId === groupId)
    if (first < 0) return null
    return { moveTo: first > from ? first - 1 : first }
  }
  if (!target || target === dragged) return null
  return { moveTo: order.indexOf(target) }
}

/**
 * `order` with `id` moved to `toIndex` (counted with it taken out). A Group member dragged away from the rest of its
 * Group (with none of them beside it) leaves it, `left` naming that Group; the caller clears its Group and puts it
 * right after the Group's last member, as in `placeAfterGroup`.
 */
export function moveInOrder<T extends { id: string }>(order: T[], id: string, toIndex: number, groupOf: (item: T) => string | null): { order: T[]; left: string | null } {
  const moved = order.find((r) => r.id === id)
  if (!moved) return { order, left: null }
  const rest = order.filter((r) => r !== moved)
  const at = Math.max(0, Math.min(rest.length, Math.round(toIndex)))
  const next = [...rest.slice(0, at), moved, ...rest.slice(at)]
  const groupId = groupOf(moved)
  if (!groupId) return { order: next, left: null }
  const beside = [next[at - 1], next[at + 1]]
  return { order: next, left: beside.some((r) => r && groupOf(r) === groupId) ? null : groupId }
}

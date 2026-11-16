// Dragging a row, or a whole Group, to reorder (ADR-0018, amending ADR-0015 and ADR-0016): one rule for the Start
// combat screen and the Combat Tracker during Combat. The dragged row follows the pointer and the rest open a gap where
// it will land; what the drop does is decided by where that gap is. Dragging changes only the order, never an
// initiative, except that a monster joining a Group takes the Group's.

/** A row of the list: a monster, a PC or the Lair, with its Group (monsters only). */
export interface DragRow {
  id: string
  kind: 'monster' | 'pc' | 'lair'
  groupId: string | null
}

/** What is dragged: one row, by its Grip, or a whole Group, by its header's Grip. */
export type Dragged = { rowId: string } | { groupId: string }

/** A line on screen: a Group's header (above its first member) or a row. */
export type DragLine = { header: string } | { row: DragRow }

/**
 * A place the gap can open: just above `lines[at]` (or at the end when `at` is `lines.length`), inside Group `groupId`
 * or outside every Group (null).
 */
export interface Gap {
  at: number
  groupId: string | null
}

/** A drag in progress, over the lines that stay put while it goes on. */
export interface DragPlan {
  dragged: Dragged
  /** The lines left on screen with the dragged row, or the dragged Group's header and members, taken out. */
  lines: DragLine[]
  /** The places the gap can open, top to bottom. */
  gaps: Gap[]
  /** Where the gap starts: the place the dragged row or Group came from. Dropping there changes nothing. */
  start: Gap
}

/** What a drop does: the row (or the Group's members) go to `toIndex`, counted with them taken out, in Group `groupId`. */
export interface Drop {
  toIndex: number
  groupId: string | null
}

/** The lines of `order` as the screens show them: each Group's header just above its first member. */
export function dragLines(order: DragRow[]): DragLine[] {
  return order.flatMap((r, i): DragLine[] => (r.groupId && order[i - 1]?.groupId !== r.groupId ? [{ header: r.groupId }, { row: r }] : [{ row: r }]))
}

/** A line's key: `group:<id>` for a header, `row:<id>` for a row. The screens mark each line with it. */
export function lineKey(line: DragLine): string {
  return 'header' in line ? `group:${line.header}` : `row:${line.row.id}`
}

/** The keys of the lines that move with the pointer: the dragged row, or the dragged Group's header and members. */
export function draggedKeys(order: DragRow[], dragged: Dragged): string[] {
  return dragLines(order).filter((l) => isDragged(l, dragged)).map(lineKey)
}

function isDragged(line: DragLine, dragged: Dragged): boolean {
  if ('rowId' in dragged) return 'row' in line && line.row.id === dragged.rowId
  return 'header' in line ? line.header === dragged.groupId : line.row.groupId === dragged.groupId
}

/**
 * Starts dragging `dragged` over `order` (top to bottom). Only a monster row gets gaps inside a Group: just under its
 * header, between two members, or just under its last member, below which there is also a gap outside it. A PC, the
 * Lair and a dragged Group skip over Groups. Null when `dragged` is not in `order`.
 */
export function planDrag(order: DragRow[], dragged: Dragged): DragPlan | null {
  const all = dragLines(order)
  const first = all.findIndex((l) => isDragged(l, dragged))
  if (first < 0) return null
  const lines = all.filter((l) => !isDragged(l, dragged))
  const row = 'rowId' in dragged ? order.find((r) => r.id === dragged.rowId)! : null
  const joins = row?.kind === 'monster'
  const groupOf = (l: DragLine | undefined) => (l && 'row' in l ? l.row.groupId : null)
  const gaps: Gap[] = []
  for (let at = 0; at <= lines.length; at++) {
    const above = groupOf(lines[at - 1])
    const below = groupOf(lines[at])
    if (below) {
      if (joins) gaps.push({ at, groupId: below })
      continue
    }
    if (above && joins) gaps.push({ at, groupId: above })
    gaps.push({ at, groupId: null })
  }
  const start = { at: first, groupId: row?.groupId ?? null }
  return { dragged, lines, gaps, start }
}

/** Whether two gaps are the same place. */
export function sameGap(a: Gap, b: Gap): boolean {
  return a.at === b.at && a.groupId === b.groupId
}

/**
 * The gap nearest to the dragged row's middle, `centre` (measured from the top of the first line), given each line's
 * height in `heights` (as `plan.lines`, with any space between lines included) and the dragged row's, `draggedHeight`.
 * Of the two gaps just under a Group's last member, the upper half is inside the Group and the lower half outside.
 */
export function nearestGap(plan: DragPlan, heights: number[], draggedHeight: number, centre: number): Gap {
  const tops = [0]
  for (const h of heights) tops.push(tops.at(-1)! + h)
  const middle = (gap: Gap, i: number) => {
    const quarters = plan.gaps[i + 1]?.at === gap.at ? 1 : plan.gaps[i - 1]?.at === gap.at ? 3 : 2
    return tops[gap.at] + (draggedHeight * quarters) / 4
  }
  let best = plan.gaps[0]
  let bestDistance = Infinity
  plan.gaps.forEach((gap, i) => {
    const distance = Math.abs(middle(gap, i) - centre)
    if (distance < bestDistance) [best, bestDistance] = [gap, distance]
  })
  return best
}

/** What dropping into `gap` does; null at the place it started, which changes nothing. */
export function dropAt(plan: DragPlan, gap: Gap): Drop | null {
  if (sameGap(gap, plan.start)) return null
  if (!plan.gaps.some((g) => sameGap(g, gap))) return null
  const toIndex = plan.lines.slice(0, gap.at).filter((l) => 'row' in l).length
  return { toIndex, groupId: gap.groupId }
}

/**
 * `order` with the items `moved` picks (in their order) taken out and put back at `toIndex`, counted with them taken
 * out. Throws when that would split a Group, by `groupOf`: the caller sets the moved items' Group first.
 */
export function moveBlock<T>(order: T[], moved: (item: T) => boolean, toIndex: number, groupOf: (item: T) => string | null): T[] {
  const block = order.filter(moved)
  const rest = order.filter((r) => !moved(r))
  const at = Math.max(0, Math.min(rest.length, Math.round(toIndex)))
  const next = [...rest.slice(0, at), ...block, ...rest.slice(at)]
  if (!groupsTogether(next, groupOf)) throw new Error('A Group’s members stay together: drop it above or below the Group')
  return next
}

/** Whether every Group's members stand together in `order`. */
export function groupsTogether<T>(order: T[], groupOf: (item: T) => string | null): boolean {
  const done = new Set<string>()
  let current: string | null = null
  for (const item of order) {
    const g = groupOf(item)
    if (g !== current && current) done.add(current)
    if (g && g !== current && done.has(g)) return false
    current = g
  }
  return true
}

// Ctrl/Shift-click selection over a list of rows (ADR-0015), as file managers do. Used by the Combat Tracker to pick
// rows to Group, and meant for any other list of rows that groups them (the Start combat dialog).

/** The selected rows' keys, in row order, and the row Shift-click ranges from. */
export interface MultiSelection {
  keys: string[]
  anchor: string | null
}

/** Which modifiers the click had: `toggle` is Ctrl (Cmd on a Mac), `range` is Shift. */
export interface ClickModifiers {
  toggle: boolean
  range: boolean
}

/** The modifiers of a mouse or keyboard event. */
export function clickModifiers(e: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }): ClickModifiers {
  return { toggle: e.ctrlKey || e.metaKey, range: e.shiftKey }
}

/**
 * The selection after a click on row `key` of `rows` (all keys, in order). A plain click selects only it; Ctrl adds or
 * takes it off; Shift selects the rows from the anchor (the last row clicked without Shift) to it, and Ctrl+Shift adds
 * those to what was selected.
 */
export function clickToSelect(selection: MultiSelection, key: string, rows: string[], { toggle, range }: ClickModifiers): MultiSelection {
  const at = rows.indexOf(key)
  if (at < 0 || (!toggle && !range)) return { keys: [key], anchor: key }
  const inOrder = (keys: Set<string>) => rows.filter((k) => keys.has(k))
  const from = selection.anchor === null ? -1 : rows.indexOf(selection.anchor)
  if (range && from >= 0) {
    const span = rows.slice(Math.min(from, at), Math.max(from, at) + 1)
    const keys = new Set(toggle ? [...selection.keys, ...span] : span)
    return { keys: inOrder(keys), anchor: selection.anchor }
  }
  if (range) return { keys: [key], anchor: key }
  const keys = new Set(selection.keys)
  if (keys.has(key)) keys.delete(key)
  else keys.add(key)
  return { keys: inOrder(keys), anchor: key }
}

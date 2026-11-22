/** A Token or Effect Marker a click on the Map can pick. */
export interface Picked {
  kind: 'token' | 'marker'
  id: string
}

/** Calls the handler for the picked item's kind with its id. */
export function matchPicked<T>(item: Picked, on: { token: (id: string) => T; marker: (id: string) => T }): T {
  return item.kind === 'token' ? on.token(item.id) : on.marker(item.id)
}

/** What a click picks: one item to select, a Stack picker list to choose from, or null for a click on empty Map. */
export type ClickPick = { pick: Picked } | { picker: Picked[] } | null

/**
 * What a click in the Select tool picks, given the ids of the Tokens and Effect Markers under it (top-most first).
 * A plain click goes to the Tokens, or with none to the Effect Markers; Alt+click passes over the Tokens to the Effect
 * Markers. One item there is picked; two or more open the Stack picker, which lists every Token and Effect Marker
 * under the click with the kind clicked for first.
 */
export function pickAt(under: { tokens: string[]; markers: string[] }, alt: boolean): ClickPick {
  const tokens = under.tokens.map((id) => ({ kind: 'token' as const, id }))
  const markers = under.markers.map((id) => ({ kind: 'marker' as const, id }))
  const [first, rest] = alt ? [markers, tokens] : tokens.length > 0 ? [tokens, markers] : [markers, tokens]
  if (first.length === 0) return null
  if (first.length === 1) return { pick: first[0] }
  return { picker: [...first, ...rest] }
}

/**
 * What a key does while the Stack picker is open, with row `highlighted` of `rows` highlighted: ↑/↓ move the highlight
 * round the list, Enter picks it, Esc (or Enter with nothing to pick) closes the picker. It keeps every arrow key to
 * itself ('keep'), so none moves the selection meanwhile; null leaves the key to the DM Screen.
 */
export function stackPickerKey(key: string, highlighted: number, rows: number): { highlight: number } | { pick: number } | 'close' | 'keep' | null {
  if (key === 'Escape') return 'close'
  if (key === 'Enter') return rows > 0 ? { pick: highlighted } : 'close'
  if ((key === 'ArrowDown' || key === 'ArrowUp') && rows > 0) return { highlight: (highlighted + (key === 'ArrowDown' ? 1 : -1) + rows) % rows }
  if (key.startsWith('Arrow')) return 'keep'
  return null
}

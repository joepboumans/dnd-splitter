/** A Token or Effect Marker a click on the Map can pick. */
export interface Picked {
  kind: 'token' | 'marker'
  id: string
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

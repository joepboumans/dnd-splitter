/** Where one card sits along the Turn Order Strip. */
export interface StripCard {
  /** Pixels from the strip start (after the Round heading) to the card's leading edge. */
  start: number
  /** Shown whole; else it is stacked, partly under its neighbour nearer the active card. */
  full: boolean
  /** Stacking order: higher draws on top. */
  z: number
}

/**
 * Lays out the Turn Order Strip's cards (ADR-0013). When they all fit they sit one after another. When not, the active
 * card, the one before it and the next two are full-size, with the active one a quarter of the way in, and the rest
 * overlap like stacked cards in the room left before and after them. The order is not cyclic: on the first turns the
 * full-size cards start at the strip start, and on the last turns they end at its end.
 */
export function stripLayout({ count, activeIndex, lengthPx, cardPx }: { count: number; activeIndex: number; lengthPx: number; cardPx: number }): StripCard[] {
  const active = Math.min(Math.max(activeIndex, 0), Math.max(count - 1, 0))
  const z = (i: number, full: boolean) => count - Math.abs(i - active) + (full ? count : 0)
  if (count * cardPx <= lengthPx) return Array.from({ length: count }, (_, i) => ({ start: i * cardPx, full: true, z: z(i, true) }))

  const first = Math.max(0, active - 1)
  const last = Math.min(count - 1, active + 2)
  const before = first
  const after = count - 1 - last
  const block = (last - first + 1) * cardPx
  let blockStart = lengthPx / 4 - (active - first) * cardPx
  if (before === 0) blockStart = 0
  else if (after === 0) blockStart = lengthPx - block
  blockStart = Math.max(0, Math.min(blockStart, lengthPx - block))
  const blockEnd = blockStart + block

  const beforeStep = before ? Math.min(cardPx, blockStart / before) : 0
  const afterStep = after ? Math.min(cardPx, (lengthPx - blockEnd) / after) : 0
  return Array.from({ length: count }, (_, i): StripCard => {
    if (i < first) return { start: blockStart - (first - i) * beforeStep, full: false, z: z(i, false) }
    if (i > last) return { start: blockEnd + (i - last) * afterStep - cardPx, full: false, z: z(i, false) }
    return { start: blockStart + (i - first) * cardPx, full: true, z: z(i, true) }
  })
}

/** The Turn Order Strip's cards as a hand (ADR-0014), in Player Display pixels along the strip. */
export interface HandLayout {
  /** Every card's size: `depth` across the strip, of which `shown` is on the screen unless the card is raised. */
  card: { width: number; depth: number; shown: number }
  /** The small Round card at the start of the hand. */
  round: { start: number; width: number }
  /** One per Combatant, in turn order. */
  cards: HandCard[]
}

export interface HandCard {
  /** Pixels from the strip's left end, as the strip lies on the bottom edge, to the card's left edge. */
  start: number
  /** The active card, slid out to show in full. */
  raised: boolean
  /** Stacking order: higher draws on top. */
  z: number
}

const CARD_WIDTH_IN = 1.25
const CARD_DEPTH_IN = 1.5
const ROUND_WIDTH_IN = 0.75
/** How much of a card the next one covers when the hand fits. */
const OVERLAP = 0.1

/**
 * Lays out the Turn Order Strip as a hand of cards (ADR-0014), sized at Table Scale (`inchPx` Player Display pixels per
 * inch). The Round card comes first, then the Combatants in turn order, each overlapping the one before by 10%, or by
 * more when that would run past the edge's `lengthPx`. The active card slides out and lies on top. `flipped` means the
 * text faces the far side of the table, so the hand runs from the other end of the strip to read left to right there.
 */
export function handLayout({ count, activeIndex, lengthPx, inchPx, flipped }: { count: number; activeIndex: number; lengthPx: number; inchPx: number; flipped: boolean }): HandLayout {
  const width = CARD_WIDTH_IN * inchPx
  const depth = CARD_DEPTH_IN * inchPx
  const roundWidth = ROUND_WIDTH_IN * inchPx
  const first = roundWidth - width * OVERLAP
  // Past the fitting overlap, the cards share whatever room the edge has left after the first one.
  const room = count > 1 ? (lengthPx - first - width) / (count - 1) : Infinity
  const step = Math.max(0, Math.min(width * (1 - OVERLAP), room))
  const along = (start: number, w: number) => (flipped ? lengthPx - start - w : start)
  return {
    card: { width, depth, shown: depth / 2 },
    round: { start: along(0, roundWidth), width: roundWidth },
    cards: Array.from({ length: count }, (_, i) => ({
      start: along(first + i * step, width),
      raised: i === activeIndex,
      z: i === activeIndex ? count + 1 : i + 1,
    })),
  }
}

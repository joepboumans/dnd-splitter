import type { StripSize } from '../../../core/types'

/** The Turn Order Strip's cards as a hand (ADR-0014), in Table Display pixels along the strip. */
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
export const OVERLAP = 0.1
/** The least of each card the next one leaves showing, however many Combatants there are. */
const MIN_STEP_IN = 0.25

/**
 * Lays out the Turn Order Strip as a hand of cards (ADR-0014), sized at Table Scale (`inchPx` Table Display pixels per
 * inch). The Round card comes first, then the Combatants in turn order, each overlapping the one before by 10%, or by
 * more when that would run past the edge's `lengthPx`, but always leaving a quarter-inch sliver of a card showing. The
 * active card slides out and lies on top. `flipped` means the text faces the far side of the table, so the hand runs
 * from the other end of the strip to read left to right there. `size` is the Strip size: every card, the Round card
 * and the sliver grow by it on top of Table Scale, so fewer cards fit the edge before they pile up.
 */
export function handLayout({
  count,
  activeIndex,
  lengthPx,
  inchPx: tableInchPx,
  flipped,
  size = 1,
}: {
  count: number
  activeIndex: number
  lengthPx: number
  inchPx: number
  flipped: boolean
  size?: StripSize
}): HandLayout {
  const inchPx = tableInchPx * size
  const width = CARD_WIDTH_IN * inchPx
  const depth = CARD_DEPTH_IN * inchPx
  const roundWidth = ROUND_WIDTH_IN * inchPx
  const first = roundWidth - width * OVERLAP
  // Past the fitting overlap, the cards share whatever room the edge has left after the first one, down to a sliver each.
  const room = lengthPx - first - width
  const step = Math.max(MIN_STEP_IN * inchPx, Math.min(width * (1 - OVERLAP), count > 1 ? room / (count - 1) : Infinity))
  // When even slivers would run past the edge, only `steps + 1` cards get a place of their own: a window of the turn
  // order around the active card, so it and its neighbours stay in full view. The cards before the window lie hidden
  // under its first card and those after it under its last. This keeps the whole hand, and the Round card, on the
  // screen and in turn order, rather than scrolling part of it off the edge.
  const steps = Math.max(0, Math.min(count - 1, Math.floor(room / step + 1e-9)))
  const lo = Math.max(0, Math.min(Math.max(activeIndex, 0) - Math.floor(steps / 2), count - 1 - steps))
  const hi = lo + steps
  const along = (start: number, w: number) => (flipped ? lengthPx - start - w : start)
  return {
    card: { width, depth, shown: depth / 2 },
    round: { start: along(0, roundWidth), width: roundWidth },
    cards: Array.from({ length: count }, (_, i) => ({
      start: along(first + (Math.min(Math.max(i, lo), hi) - lo) * step, width),
      raised: i === activeIndex,
      // The cards piled past the window lie beneath everything, so the window's last card shows on top of them.
      z: i === activeIndex ? count + 1 : i > hi ? 0 : i + 1,
    })),
  }
}

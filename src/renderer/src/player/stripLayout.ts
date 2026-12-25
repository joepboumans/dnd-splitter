import type { StripSize } from '../../../core/types'

/** The Turn Order Strip's cards as a hand (ADR-0014), in Table Display pixels along the strip. */
export interface HandLayout {
  /** A whole card's size: `depth` across the strip, of which `shown` is on the screen unless the card is raised. */
  card: { width: number; depth: number; shown: number }
  /** The small Round card at the start of the hand. */
  round: { start: number; width: number }
  /** One per Combatant, in turn order. */
  cards: HandCard[]
}

export interface HandCard {
  /** Pixels from the strip's left end, as the strip lies on the bottom edge, to the card's left edge. */
  start: number
  /** Its size along the strip: a whole card's, or less where a very short edge has no more left beside the raised card. */
  width: number
  /** How much of its width the next card lies over, at the end of its text's lines. */
  covered: number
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
/** The least of each card the next one leaves showing, however many Combatants there are. */
const MIN_STEP_IN = 0.25

/**
 * Lays out the Turn Order Strip as a hand of cards (ADR-0014), sized at Table Scale (`inchPx` Table Display pixels per
 * inch). The Round card comes first, then the Combatants in turn order. The active card slides out and has its full width
 * to itself (ADR-0039): the card before it ends where it starts, and the next one starts where it ends. On each side of it
 * the waiting cards overlap by 10%, or by more when the hand would run past the edge's `lengthPx`, but always leaving a
 * quarter-inch sliver of a card showing. `flipped` means the text faces the far side of the table, so the hand runs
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
  const minStep = MIN_STEP_IN * inchPx
  const raised = activeIndex >= 0
  // The waiting cards make two runs, before the raised card and after it; all are after it when no card is raised.
  const [before, after] = raised ? [activeIndex, count - 1 - activeIndex] : [0, count]
  const first = activeIndex === 0 ? roundWidth : roundWidth - width * OVERLAP
  const room = lengthPx - first - (raised ? width : 0)
  // Nothing covers the last card of a run, so each run needs one whole card. An edge too short for both narrows them, the
  // one before the raised card first: players want to read who is next.
  const beforeWidth = before ? Math.min(width, after ? Math.max(room - width, Math.min(minStep, room / 2), 0) : Math.max(room, 0)) : 0
  const afterWidth = after ? Math.min(width, Math.max(room - beforeWidth, 0)) : 0
  // The other waiting cards share what is left, down to a sliver each.
  const spare = room - beforeWidth - afterWidth
  const wanted = Math.max(before - 1, 0) + Math.max(after - 1, 0)
  const step = Math.max(minStep, Math.min(width * (1 - OVERLAP), wanted ? spare / wanted : Infinity))
  // When even slivers would run past the edge, only `steps` of those cards get a place of their own: the ones nearest the
  // raised card. The cards further away lie hidden under the outermost ones. This keeps the whole hand, and the Round
  // card, on the screen and in turn order, rather than scrolling part of it off the edge.
  const steps = Math.min(wanted, Math.max(0, Math.floor(spare / step + 1e-9)))
  const stepsBefore = Math.min(Math.max(Math.floor(steps / 2), steps - Math.max(after - 1, 0)), Math.max(before - 1, 0))
  const stepsAfter = steps - stepsBefore
  const raisedStart = first + (before ? stepsBefore * step + beforeWidth : 0)
  const afterStart = raised ? raisedStart + width : first

  const place = (i: number): Omit<HandCard, 'raised'> => {
    if (i === activeIndex) return { start: raisedStart, width, covered: 0, z: count + 1 }
    if (i < activeIndex) {
      // Steps away from the raised card, whose neighbour is whole.
      const away = activeIndex - 1 - i
      return { start: raisedStart - beforeWidth - Math.min(away, stepsBefore) * step, width: beforeWidth, covered: away === 0 ? 0 : away > stepsBefore ? beforeWidth : beforeWidth - step, z: i + 1 }
    }
    const nth = i - (raised ? activeIndex + 1 : 0)
    // The cards piled past the last place lie beneath everything, so the last card shows on top of them.
    return { start: afterStart + Math.min(nth, stepsAfter) * step, width: afterWidth, covered: nth > stepsAfter ? afterWidth : nth === stepsAfter ? 0 : afterWidth - step, z: nth > stepsAfter ? 0 : i + 1 }
  }
  const along = (start: number, w: number) => (flipped ? lengthPx - start - w : start)
  return {
    card: { width, depth, shown: depth / 2 },
    round: { start: along(0, roundWidth), width: roundWidth },
    cards: Array.from({ length: count }, (_, i) => {
      const card = place(i)
      return { ...card, start: along(card.start, card.width), raised: i === activeIndex }
    }),
  }
}

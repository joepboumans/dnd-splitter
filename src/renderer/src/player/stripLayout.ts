import type { StripSize } from '../../../core/types'

/** The Turn Order Strip's cards as a hand (ADR-0014), in Table Display pixels along the strip. */
export interface HandLayout {
  /** A whole card's size: `depth` across the strip, of which a waiting card has `shown` on the screen. */
  card: { width: number; depth: number; shown: number }
  /** The strip is full: every waiting card has its text turned a quarter and is as wide as its share of the edge (ADR-0039). */
  turned: boolean
  /** Whether a waiting card is wide enough for its health word; without it, its health colour stays. */
  healthWords: boolean
  /** The small Round card at the start of the hand, never turned, half of a card's depth on the screen. The first card can lie over the end of it. */
  round: { start: number; width: number; shown: number; covered: number }
  /** One per Combatant, in turn order. */
  cards: HandCard[]
}

export interface HandCard {
  /** Pixels from the strip's left end, as the strip lies on the bottom edge, to the card's left edge. */
  start: number
  /** Its size along the strip: a whole card's, or its share of the edge when turned. */
  width: number
  /** How much of its width other cards lie over: an upright card's end, or all of a turned one inside a pile. */
  covered: number
  /** The active card, slid out to show in full, always upright. */
  raised: boolean
  /** Stacking order: higher draws on top. */
  z: number
}

const CARD_WIDTH_IN = 1.25
const CARD_DEPTH_IN = 1.5
/** How far a waiting card, and the Round card, stands out from the edge: upright, and with its text turned. */
const UPRIGHT_SHOWN_IN = 0.75
const TURNED_SHOWN_IN = 1.15
const ROUND_WIDTH_IN = 0.75
/** How much of a card the next one covers when the hand fits. */
const OVERLAP = 0.1
/** The least of each waiting card that shows while they are upright; with less, they turn. */
const LEAST_UPRIGHT = 0.75
/** The least width of a turned card that fits a name, a health word and Condition Icons side by side. */
const HEALTH_WORD_IN = 0.66
/** The least width of a turned card, for a name and its health colour; with less, cards pile up. */
const LEAST_TURNED_IN = 0.4

/**
 * Lays out the Turn Order Strip as a hand of cards (ADR-0014), sized at Table Scale (`inchPx` Table Display pixels per
 * inch). The Round card comes first, then the Combatants in turn order. The active card slides out and has its full width
 * to itself (ADR-0039): the card before it ends where it starts, and the next one starts where it ends. On each side of it
 * the waiting cards overlap by 10%, or by more when the hand would run past the edge's `lengthPx`. When less than three
 * quarters of each would show, all of them turn instead, share the edge without overlap, and at last pile up away from
 * the active card. `flipped` means the text faces the far side of the table, so the hand runs
 * from the other end of the strip to read left to right there. `size` is the Strip size: every card, the Round card
 * and these limits grow by it on top of Table Scale, so fewer cards fit the edge before they turn.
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
  const edge = { count, activeIndex, lengthPx, width: CARD_WIDTH_IN * inchPx, roundWidth: ROUND_WIDTH_IN * inchPx }
  const turned = lengthPx < uprightNeeds(edge)
  const places = turned ? turnedPlaces(edge, LEAST_TURNED_IN * inchPx) : uprightPlaces(edge)
  const waiting = places.find((_, i) => i !== activeIndex)
  const along = (start: number, w: number) => (flipped ? lengthPx - start - w : start)
  return {
    card: { width: edge.width, depth: CARD_DEPTH_IN * inchPx, shown: (turned ? TURNED_SHOWN_IN : UPRIGHT_SHOWN_IN) * inchPx },
    turned,
    healthWords: !turned || !waiting || waiting.width >= HEALTH_WORD_IN * inchPx,
    round: { start: along(0, edge.roundWidth), width: edge.roundWidth, shown: UPRIGHT_SHOWN_IN * inchPx, covered: places.length ? Math.max(0, edge.roundWidth - places[0].start) : 0 },
    cards: places.map((card, i) => ({ ...card, start: along(card.start, card.width), raised: i === activeIndex })),
  }
}

/** The hand and the edge it lies on, unflipped: a whole card's `width`, all in Table Display pixels. */
interface Edge {
  count: number
  activeIndex: number
  lengthPx: number
  width: number
  roundWidth: number
}

type Place = Omit<HandCard, 'raised'>

/**
 * The shortest edge on which enough of each upright card shows. It takes the turn that needs the most room, one with
 * cards on both sides, whoever's turn it is: the cards must not turn and turn back as the turn goes round.
 */
function uprightNeeds({ count, width, roundWidth }: Edge): number {
  if (count < 3) return roundWidth + count * width
  // The raised card and the ones at its sides are whole.
  return roundWidth - width * OVERLAP + 3 * width + (count - 3) * LEAST_UPRIGHT * width
}

function uprightPlaces({ count, activeIndex, lengthPx, width, roundWidth }: Edge): Place[] {
  const first = activeIndex === 0 ? roundWidth : roundWidth - width * OVERLAP
  // The waiting cards make two runs, before the raised card and after it. Nothing covers the last card of a run.
  const whole = (i: number) => i === count - 1 || i === activeIndex || i === activeIndex - 1
  const wholes = Array.from({ length: count }, (_, i) => i).filter(whole).length
  const step = count > wholes ? Math.min(width * (1 - OVERLAP), (lengthPx - first - wholes * width) / (count - wholes)) : width
  let start = first
  return Array.from({ length: count }, (_, i) => {
    const place = { start, width, covered: whole(i) ? 0 : width - step, z: i === activeIndex ? count + 1 : i + 1 }
    start += width - place.covered
    return place
  })
}

/** Side by side, each waiting card as wide as its share; below `least`, the ones furthest from the raised card share a place. */
function turnedPlaces({ count, activeIndex, lengthPx, width, roundWidth }: Edge, least: number): Place[] {
  const raised = activeIndex >= 0
  const [before, after] = raised ? [activeIndex, count - 1 - activeIndex] : [0, count]
  const room = Math.max(0, lengthPx - roundWidth - (raised ? width : 0))
  const places = Math.min(before + after, Math.max(before && after ? 2 : 1, Math.floor(room / least + 1e-9)))
  const share = places ? Math.min(width, room / places) : 0
  const placesBefore = Math.min(before, Math.max(Math.floor(places / 2), places - after))
  const placesAfter = places - placesBefore
  const raisedStart = roundWidth + placesBefore * share
  const afterStart = raised ? raisedStart + width : roundWidth
  return Array.from({ length: count }, (_, i) => {
    if (i === activeIndex) return { start: raisedStart, width, covered: 0, z: count + 1 }
    // How many cards are nearer to the raised card on its side. In a pile the nearest one lies on top.
    const nearer = i < activeIndex ? activeIndex - 1 - i : i - (raised ? activeIndex + 1 : 0)
    const own = i < activeIndex ? placesBefore : placesAfter
    const at = Math.min(nearer, own - 1)
    return {
      start: i < activeIndex ? raisedStart - (at + 1) * share : afterStart + at * share,
      width: share,
      covered: nearer < own ? 0 : share,
      z: i > activeIndex && nearer >= own ? 0 : i + 1,
    }
  })
}

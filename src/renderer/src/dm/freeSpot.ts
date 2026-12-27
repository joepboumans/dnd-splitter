// Where a new Item window opens: a free spot, clear of the open windows and the fixed panels (#395).
import type { Point, Rect } from '../../../core/types'
import { MARGIN } from './hotbarPlace'

/** What a new window has to fit in, in page pixels. */
export interface Room {
  window: { width: number; height: number }
  /** What it never covers while there is another place. */
  panels: Rect[]
  /** Where its top right corner goes when that is free, else as near to it as can be. */
  near: Point
}

interface Size {
  width: number
  height: number
}

/** Between a new window and what it keeps clear of, and the edges of the DM View. */
const GAP = MARGIN
/** The sizes tried, in this order: from what a window likes to the smallest that can be read. */
const SIZES: Size[] = [0, 1, 2, 3, 4, 5, 6].map((step) => ({ width: 400 - 20 * step, height: 560 - 60 * step }))

/** Whether they have `gap` or more between them. */
const apart = (a: Rect, b: Rect, gap = GAP) => a.x + a.width + gap <= b.x || b.x + b.width + gap <= a.x || a.y + a.height + gap <= b.y || b.y + b.height + gap <= a.y

/** How much of `a` lies under `b`, in square pixels. */
const shared = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))

/** How much of the title bar of a window it has to cover a new one leaves in sight, to bring that one back by. */
const STEP = 30
const BAR_HEIGHT = 36
const hidesBar = (place: Rect, { x, y, width }: Rect) => shared(place, { x, y, width, height: BAR_HEIGHT }) > (width - STEP) * BAR_HEIGHT

/**
 * Every place for a window of `size` that is clear of `blocks` and lies against the wished place, an edge of the DM View or one
 * of `marks` (or a step from its corner): the free place nearest to anywhere is always one of these.
 */
function places({ window, near }: Room, size: Size, blocks: Rect[], marks: Rect[]): Rect[] {
  const [right, bottom] = [window.width - GAP - size.width, window.height - GAP - size.height]
  const xs = [near.x - size.width, GAP, right, ...marks.flatMap((b) => [b.x - GAP - size.width, b.x + b.width + GAP, b.x - STEP, b.x + STEP])]
  const ys = [near.y, GAP, bottom, ...marks.flatMap((b) => [b.y - GAP - size.height, b.y + b.height + GAP, b.y - STEP, b.y + STEP])]
  const fit = (all: number[], last: number) => [...new Set(all)].filter((at) => at >= GAP && at <= last)
  return fit(xs, right)
    .flatMap((x) => fit(ys, bottom).map((y) => ({ x, y, ...size })))
    .filter((place) => blocks.every((b) => apart(place, b)))
}

/** The place with the lowest score, compared number by number. */
const best = (all: Rect[], score: (place: Rect) => number[]) =>
  all
    .map((place) => ({ place, score: score(place) }))
    .reduce((a, b) => {
      const at = a.score.findIndex((n, i) => n !== b.score[i])
      return at >= 0 && b.score[at] < a.score[at] ? b : a
    }).place

/**
 * The place and size of a new window: the largest size with a spot clear of `windows` and the panels, there the spot nearest
 * `room.near`, not over `from` (what it was opened from, such as a Note Pin) if it can. When not even the smallest fits, the
 * largest that is clear of the panels, hiding no title bar if it can and over as little of the windows as can be; then the smallest, over the panels too.
 * Always whole in the DM View.
 */
export function freeSpot(room: Room, windows: Rect[], from?: Rect): Rect {
  const everything = [...room.panels, ...windows]
  const smallest = SIZES[SIZES.length - 1]
  const score = (place: Rect) => [
    windows.filter((w) => hidesBar(place, w)).length,
    everything.reduce((sum, b) => sum + shared(place, b), 0),
    from && !apart(place, from) ? 1 : 0,
    Math.hypot(place.x + place.width - room.near.x, place.y - room.near.y),
  ]
  const tries: { blocks: Rect[]; sizes: Size[] }[] = [
    { blocks: everything, sizes: SIZES },
    { blocks: room.panels, sizes: SIZES },
    { blocks: [], sizes: [smallest] },
  ]
  for (const { blocks, sizes } of tries)
    for (const size of sizes) {
      const found = places(room, size, blocks, from ? [...everything, from] : everything)
      if (found.length) return best(found, score)
    }
  // A DM View hardly larger than the window itself.
  return { x: 0, y: 0, ...smallest }
}

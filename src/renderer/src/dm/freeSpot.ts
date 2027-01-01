// Where a new Item window opens: a free spot, clear of the open windows and the fixed panels (#395).
import type { Rect } from '../../../core/types'
import { clampFloat } from '../../../shared/floatRect'
import { apart, type Room, type Size } from './freeArea'
import { MARGIN } from './hotbarPlace'

/** Between a new window and what it keeps clear of, and the edges of the DM View; left out where nothing else fits clear. */
const GAP = MARGIN
/** The sizes tried, in this order: from what a window likes to the smallest that can be read. */
const SIZES: Size[] = [0, 1, 2, 3, 4, 5, 6].map((step) => ({ width: 400 - 20 * step, height: 560 - 60 * step }))

/** How much of `a` lies under `b`, in square pixels. */
const overlapArea = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))

/** How far two boxes lie apart; 0 where they touch or overlap. */
const between = (a: Rect, b: Rect) =>
  Math.hypot(Math.max(0, b.x - a.x - a.width, a.x - b.x - b.width), Math.max(0, b.y - a.y - a.height, a.y - b.y - b.height))

/** How much of the title bar of a window it has to cover a new one leaves in sight, to bring that one back by. */
const BAR_IN_SIGHT = 30
const BAR_HEIGHT = 36
const hidesBar = (place: Rect, { x, y, width }: Rect) => overlapArea(place, { x, y, width, height: BAR_HEIGHT }) > (width - BAR_IN_SIGHT) * BAR_HEIGHT

/**
 * Every place for a window of `size` that is `gap` clear of `blocks` and lies against the wished place (its top in line with the open Vault's), an edge of the DM View or one
 * of `marks` (or just far enough from its corner to leave its title bar in sight): the free place nearest to anywhere is always one of these.
 */
function places({ window, top, wishedCorner, beside }: Room, size: Size, gap: number, blocks: Rect[], marks: Rect[]): Rect[] {
  const [right, bottom] = [window.width - gap - size.width, window.height - gap - size.height]
  const xs = [wishedCorner.x - size.width, gap, right, ...marks.flatMap((b) => [b.x - gap - size.width, b.x + b.width + gap, b.x - BAR_IN_SIGHT, b.x + BAR_IN_SIGHT])]
  const ys = [beside?.y ?? wishedCorner.y, Math.max(top, gap), bottom, ...marks.flatMap((b) => [b.y - gap - size.height, b.y + b.height + gap, b.y - BAR_IN_SIGHT, b.y + BAR_IN_SIGHT])]
  const fit = (all: number[], first: number, last: number) => [...new Set(all)].filter((at) => at >= first && at <= last)
  return fit(xs, gap, right)
    .flatMap((x) => fit(ys, Math.max(top, gap), bottom).map((y) => ({ x, y, ...size })))
    .filter((place) => blocks.every((b) => apart(place, b, gap)))
}

/** The largest place right under a folded Vault's title bar (#400), their right edges in line, or else their left ones; undefined when nothing fits there. */
function rightUnder({ window, panels, wishedCorner: { x: right, y } }: Room, bar: Rect, windows: Rect[]): Rect | undefined {
  const fits = (p: Rect) => p.x >= GAP && p.x + p.width <= window.width - GAP && p.y + p.height <= window.height - GAP && [...panels, ...windows].every((b) => apart(p, b, GAP))
  return SIZES.flatMap((size) => [right - size.width, bar.x].map((x) => ({ x, y, ...size }))).find(fits)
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
 * The place and size of a new window: right under `room.under` if it can; else the largest size with a spot clear of `windows` and the panels, if need be right against
 * them, there the spot nearest `room.beside`, the open Vault, or without it `room.wishedCorner`, not over `from` (what it was opened from, such as a Note Pin) if it can. When not even the smallest fits, the
 * largest that is clear of the panels, hiding no title bar if it can and over as little of the windows as can be; then the smallest, over the panels too.
 * Always whole in the DM View, and not above `room.top`.
 */
export function freeSpot(room: Room, windows: Rect[], from?: Rect): Rect {
  const under = room.under && rightUnder(room, room.under, windows)
  if (under) return under
  const everything = [...room.panels, ...windows]
  const smallest = SIZES[SIZES.length - 1]
  const score = (gap: number) => (place: Rect) => [
    windows.filter((w) => hidesBar(place, w)).length,
    everything.reduce((sum, b) => sum + overlapArea(place, b), 0),
    from && !apart(place, from, gap) ? 1 : 0,
    ...(room.beside ? [between(place, room.beside), Math.abs(place.y - room.beside.y)] : []),
    Math.hypot(place.x + place.width - room.wishedCorner.x, place.y - room.wishedCorner.y),
  ]
  const tries: { blocks: Rect[]; gap: number; sizes: Size[] }[] = [
    { blocks: everything, gap: GAP, sizes: SIZES },
    { blocks: everything, gap: 0, sizes: SIZES },
    { blocks: room.panels, gap: GAP, sizes: SIZES },
    { blocks: room.panels, gap: 0, sizes: SIZES },
    { blocks: [], gap: GAP, sizes: [smallest] },
  ]
  for (const { blocks, gap, sizes } of tries)
    for (const size of sizes) {
      const found = places(room, size, gap, blocks, from ? [...everything, from] : everything)
      if (found.length) return best(found, score(gap))
    }
  // A DM View hardly larger than the window itself.
  return { x: 0, y: room.top, ...smallest }
}

/** The largest box in `area` that is `gap` clear of every one of `blocks`. */
function largestClear(area: Rect, blocks: Rect[], gap: number): Rect {
  let clear = [area]
  for (const b of blocks)
    clear = clear.flatMap((a) => {
      if (apart(a, b, gap)) return [a]
      const [left, top, right, bottom] = [b.x - gap, b.y - gap, b.x + b.width + gap, b.y + b.height + gap]
      const [areaRight, areaBottom] = [a.x + a.width, a.y + a.height]
      return [
        { ...a, width: left - a.x },
        { ...a, x: right, width: areaRight - right },
        { ...a, height: top - a.y },
        { ...a, y: bottom, height: areaBottom - bottom },
      ].filter((part) => part.width > 0 && part.height > 0)
    })
  return clear.reduce((a, b) => (b.width * b.height > a.width * a.height ? b : a), { ...area, width: 0, height: 0 })
}

/**
 * Where a Story Board first opens (#524): as high as the largest free box between the panels and two thirds as wide, at least `least`. It may cover the
 * windows, which a click brings back. At the left of that box, where the next Item window finds room beside it; at the right when that covers less of the Vault.
 */
export function boardSpot({ window, top, panels, beside, under }: Room, least: { w: number; h: number }): Rect {
  const vault = beside ?? under
  const isVault = (b: Rect) => !!vault && b.x === vault.x && b.y === vault.y && b.width === vault.width && b.height === vault.height
  const y = Math.max(top, GAP)
  const view = { x: GAP, y, width: window.width - 2 * GAP, height: window.height - GAP - y }
  const free = largestClear(view, panels.filter((b) => !isVault(b)), GAP)
  const w = Math.max(least.w, (free.width * 2) / 3)
  const [left, right] = [free.x, free.x + free.width - w].map((x) => {
    const at = clampFloat({ x, y: free.y, w, h: free.height }, view, least)
    return { x: at.x, y: at.y, width: at.w, height: at.h }
  })
  return vault && overlapArea(right, vault) < overlapArea(left, vault) ? right : left
}

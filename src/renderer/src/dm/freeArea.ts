// The free area: what the fixed panels leave uncovered of the DM View's window (ADR-0038). Fitting the Map and
// bringing a Token into sight use it. Floating windows (an Item window, the Vault) don't count for it, but a
// new Item window opens clear of those too (`roomNow`, #395). All in page pixels, which are the Map canvas's too, as it fills the window.
import type { Point, Rect } from '../../../core/types'
import { floatingRoom } from './floatingRoom'
import { MARGIN } from './hotbarPlace'

export interface Size {
  width: number
  height: number
}

/** What a new Item window has to fit in, in page pixels. */
export interface Room {
  window: Size
  /** The highest it may lie: windows are drawn below the Dock (`floatingRoom`). */
  top: number
  /** What it never covers while there is another place. */
  panels: Rect[]
  /** Where its top right corner goes when that is free, else as near to it as can be. With the Vault open, `beside` counts first. */
  wishedCorner: Point
  /** The open Vault, where it stands now: the window goes as near to it as can be, their tops in line where they can (#403). */
  beside?: Rect
  /** The title bar of the Vault the item was opened from, which folded to it (#400). `wishedCorner` is then right under it, and the window goes there when it fits. */
  under?: Rect
}

/** How large the Vault first opens, at the right edge (`firstVaultBox`); while it is closed the first new Item window opens beside that place. */
export const VAULT_FIRST = { w: 330, h: 560 }

/** A fixed panel's box, and the edge of the window it takes its room from. */
export interface Cover {
  edge: 'left' | 'right' | 'top' | 'bottom'
  box: Rect
}

/** The least room to fit the Map in: beside a panel that would leave it less, it would be a sliver, so that panel covers it. */
export const FIT_ROOM = 280
/** The least room to bring a Token into sight in: about one Token. */
export const SIGHT_ROOM = 40

/** The Combat column with the Combat Tracker closed and no Details: one low bar at the top, with the Map free under it. */
const ONLY_TURN_BAR = ':has(.turn-bar:only-child)'

interface Panel {
  at: string
  /** The edge the free area ends at this panel on. */
  edge?: Cover['edge']
  /** Takes no room, but can still lie over a Token. */
  loose?: true
  /** A new Item window opens clear of it. */
  windowsAvoid?: true
}

/**
 * What lies over the Map, and for what it counts. Of those with an `edge` the most important come first: a later one is left out
 * when it would leave less than asked for. The Send box takes room only where it stands above the Hotbar; beside it, it is in a corner.
 */
const PANELS: Panel[] = [
  { at: '.map-tabs', edge: 'top', windowsAvoid: true },
  { at: '.dock', edge: 'top', windowsAvoid: true },
  { at: `.combat-column${ONLY_TURN_BAR}`, edge: 'top', windowsAvoid: true },
  { at: '.hotbar', edge: 'bottom', windowsAvoid: true },
  { at: '.map-gap:has(+ .hotbar-place:not(.beside)) .send-box-stack', edge: 'bottom' },
  { at: '.under-dock', edge: 'right', windowsAvoid: true },
  { at: `.combat-column:not(${ONLY_TURN_BAR})`, edge: 'left', windowsAvoid: true },
  // The Send box with its warnings, wherever it stands.
  { at: '.send-box-stack', loose: true, windowsAvoid: true },
  // A tool's options or a Map box.
  { at: '.above-hotbar > *', loose: true, windowsAvoid: true },
  { at: '.vault', windowsAvoid: true },
]

/** Whether two boxes have `gap` or more between them; without a gap, whether they do not overlap. */
export const apart = (a: Rect, b: Rect, gap = 0) =>
  a.x + a.width + gap <= b.x || b.x + b.width + gap <= a.x || a.y + a.height + gap <= b.y || b.y + b.height + gap <= a.y

/** What `covers` leave of a `window`, at least `room` wide and high; see {@link PANELS} for their order. */
export function freeArea(window: Size, covers: Cover[], room: number): Rect {
  let [left, top, right, bottom] = [0, 0, window.width, window.height]
  for (const { edge, box } of covers) {
    if (!box.width || !box.height) continue
    const l = edge === 'left' ? Math.max(left, box.x + box.width) : left
    const t = edge === 'top' ? Math.max(top, box.y + box.height) : top
    const r = edge === 'right' ? Math.min(right, box.x) : right
    const b = edge === 'bottom' ? Math.min(bottom, box.y) : bottom
    if (r - l >= room && b - t >= room) [left, top, right, bottom] = [l, t, r, b]
  }
  return { x: left, y: top, width: right - left, height: bottom - top }
}

const boxOf = (at: string): Rect | null => {
  const r = document.querySelector(at)?.getBoundingClientRect()
  return r ? { x: r.x, y: r.y, width: r.width, height: r.height } : null
}

/** The free area of the DM View as it is drawn now. */
export function freeAreaNow(room = FIT_ROOM): Rect {
  const covers = PANELS.flatMap(({ at, edge }) => {
    const box = edge && boxOf(at)
    return box ? [{ edge, box }] : []
  })
  return freeArea({ width: window.innerWidth, height: window.innerHeight }, covers, room)
}

/** Whether `box` lies whole in `area` with no loose box over it. */
export function inSight(box: Rect, area: Rect): boolean {
  const inside = box.x >= area.x && box.y >= area.y && box.x + box.width <= area.x + area.width && box.y + box.height <= area.y + area.height
  return inside && !PANELS.some(({ at, loose }) => {
    const over = loose && boxOf(at)
    return !!over && !apart(box, over)
  })
}

/** The box around those of `elements` that are drawn, in whole pixels; undefined when none is. */
export function boxAround(...elements: (Element | null)[]): Rect | undefined {
  const boxes = elements.flatMap((el) => el?.getBoundingClientRect() ?? []).filter((r) => r.width && r.height)
  if (!boxes.length) return undefined
  const [x, y] = [Math.floor(Math.min(...boxes.map((r) => r.left))), Math.floor(Math.min(...boxes.map((r) => r.top)))]
  return { x, y, width: Math.ceil(Math.max(...boxes.map((r) => r.right))) - x, height: Math.ceil(Math.max(...boxes.map((r) => r.bottom))) - y }
}

/**
 * What a new Item window has to fit in, as the DM View is drawn now: beside the Vault, or while that is closed beside what is open
 * under the Dock, or the Vault's first place while nothing is; `underVault`: under the Vault, folded.
 */
export function roomNow(underVault = false): Room {
  const panels = PANELS.flatMap(({ at, windowsAvoid }) => (windowsAvoid && boxAround(document.querySelector(at))) || [])
  const [dock, under] = [boxOf('.dock'), boxOf('.under-dock')]
  const view = { width: window.innerWidth, height: window.innerHeight }
  const vault = boxAround(document.querySelector('.vault'))
  const bar = underVault ? vault : undefined
  return {
    window: view,
    top: floatingRoom(view, dock, null).y,
    panels,
    under: bar,
    beside: underVault ? undefined : vault,
    wishedCorner: bar ? { x: bar.x + bar.width, y: bar.y + bar.height + MARGIN } : {
      x: (under?.width && under.height ? Math.floor(under.x) : window.innerWidth - MARGIN - VAULT_FIRST.w) - MARGIN,
      y: Math.ceil((dock?.y ?? 0) + (dock?.height ?? 0)) + MARGIN,
    },
  }
}

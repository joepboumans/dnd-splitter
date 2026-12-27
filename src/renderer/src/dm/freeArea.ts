// The free area: what the fixed panels leave uncovered of the DM View's window (ADR-0038). Fitting the Map and
// bringing a Token into sight use it. Floating windows (an Item window, the popped-out Notes drawer) don't count for it, but a
// new Item window opens clear of them too (`roomNow`, #395). All in page pixels, which are the Map canvas's too, as it fills the window.
import type { Rect } from '../../../core/types'
import { DEFAULT_PANEL_WIDTHS } from '../../../shared/panelWidths'
import type { Room } from './freeSpot'
import { MARGIN } from './hotbarPlace'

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

/**
 * The panels that take room, the most important first: a later one is left out when it would leave less than asked for. The Send
 * box is one only where it stands above the Hotbar; beside it, it is in a corner.
 */
const FIXED_PANELS: { at: string; edge: Cover['edge'] }[] = [
  { at: '.map-tabs', edge: 'top' },
  { at: '.dock', edge: 'top' },
  { at: `.combat-column${ONLY_TURN_BAR}`, edge: 'top' },
  { at: '.hotbar', edge: 'bottom' },
  { at: '.map-gap:has(+ .hotbar-place:not(.beside)) .send-box-stack', edge: 'bottom' },
  { at: '.under-dock', edge: 'right' },
  { at: `.combat-column:not(${ONLY_TURN_BAR})`, edge: 'left' },
]
/** Boxes that take no room but can still lie over a Token: the Send box with its warnings, and a tool's options or a Map box. */
const LOOSE_BOXES = ['.send-box-stack', '.above-hotbar']

/** What `covers` leave of a `window`, at least `room` wide and high; see {@link FIXED_PANELS} for their order. */
export function freeArea(window: { width: number; height: number }, covers: Cover[], room: number): Rect {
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
  const covers = FIXED_PANELS.flatMap(({ at, edge }) => {
    const box = boxOf(at)
    return box ? [{ edge, box }] : []
  })
  return freeArea({ width: window.innerWidth, height: window.innerHeight }, covers, room)
}

/** Whether `box` lies whole in `area` with no loose box over it. */
export function inSight(box: Rect, area: Rect): boolean {
  const inside = box.x >= area.x && box.y >= area.y && box.x + box.width <= area.x + area.width && box.y + box.height <= area.y + area.height
  return inside && !LOOSE_BOXES.some((at) => {
    const c = boxOf(at)
    return !!c && box.x < c.x + c.width && c.x < box.x + box.width && box.y < c.y + c.height && c.y < box.y + box.height
  })
}

/** What a new Item window opens clear of, besides the other ones: every fixed panel wherever it stands, what is right above the Hotbar, and the popped-out Notes. */
const IN_THE_WAY = ['.map-tabs', '.dock', '.under-dock', '.combat-column', '.hotbar', '.above-hotbar > *', '.send-box-stack', '.notes-drawer.floating']

/** What a new Item window has to fit in, as the DM View is drawn now: beside what is open under the Dock, or the Library's place there while nothing is. */
export function roomNow(): Room {
  const panels = IN_THE_WAY.flatMap((at) => {
    const box = boxOf(at)
    if (!box?.width || !box.height) return []
    const [x, y] = [Math.floor(box.x), Math.floor(box.y)]
    return [{ x, y, width: Math.ceil(box.x + box.width) - x, height: Math.ceil(box.y + box.height) - y }]
  })
  const [dock, under] = [boxOf('.dock'), boxOf('.under-dock')]
  return {
    window: { width: window.innerWidth, height: window.innerHeight },
    panels,
    near: {
      x: (under?.width && under.height ? Math.floor(under.x) : window.innerWidth - MARGIN - DEFAULT_PANEL_WIDTHS.libraryDrawer) - MARGIN,
      y: Math.ceil((dock?.y ?? 0) + (dock?.height ?? 0)) + MARGIN,
    },
  }
}

import type { Point } from '../../../core/types'

/** Where the canvas's top left corner is on the page, in CSS pixels. */
export interface CanvasOrigin {
  left: number
  top: number
}

/**
 * The view the DM panned or zoomed to (the world's offset on the canvas, in CSS pixels) after the canvas moved on the
 * page from `from` to `to`: as far from the column's left edge as before, so the Combat Tracker or a docked detail
 * window opening pushes the Map along instead of covering it, and closing it brings the Map back (#216). Up and down
 * the Map stays where it was on the page. A window resize or a wider right panel moves only the canvas's far edges and
 * leaves the Map alone.
 */
export function keepViewInColumn(world: Point, from: CanvasOrigin, to: CanvasOrigin): Point {
  return { x: world.x, y: world.y - (to.top - from.top) }
}

/**
 * The same, with the Map staying where it was on the page both ways. For while the DM presses on the Map: what is
 * dragged stays under the pointer when the press opens the detail window, and so does what is double-clicked.
 */
export function keepViewOnPage(world: Point, from: CanvasOrigin, to: CanvasOrigin): Point {
  return { x: world.x - (to.left - from.left), y: world.y - (to.top - from.top) }
}

/**
 * A view `keepViewOnPage` held while the canvas moved from `from` to `to`, put back where `keepViewInColumn` would have
 * it. What the DM panned or zoomed meanwhile stays.
 */
export function returnViewToColumn(world: Point, from: CanvasOrigin, to: CanvasOrigin): Point {
  return { x: world.x + (to.left - from.left), y: world.y }
}

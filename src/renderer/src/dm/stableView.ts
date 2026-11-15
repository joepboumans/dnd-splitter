import type { Point } from '../../../core/types'

/** Where the canvas's top left corner is on the page, in CSS pixels. */
export interface CanvasOrigin {
  left: number
  top: number
}

/**
 * The Map's new position on the canvas (the world's offset, in CSS pixels) after the canvas moved on the page from
 * `from` to `to`, so the Map stays where it was on screen. A window resize or a wider right panel moves only the
 * canvas's far edges and leaves the Map alone; the Combat Tracker or a docked detail window moving the near edges is
 * undone the same way, so the DM's view never jumps.
 */
export function keepViewInPlace(world: Point, from: CanvasOrigin, to: CanvasOrigin): Point {
  return { x: world.x - (to.left - from.left), y: world.y - (to.top - from.top) }
}

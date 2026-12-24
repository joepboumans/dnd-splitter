import type { Rect } from '../../../core/types'

/** How far past the Map edge anything is drawn at most, in steps of half the Map's longer side, on each side. */
const MAX_STEPS = 4

/**
 * How much of the plane around the Map the Fog and Backdrop past the Map edge are drawn over, in Map pixels. It
 * starts one step (half the Map's longer side) past every edge and grows in whole steps to take in `want`, the part
 * that can be seen, up to MAX_STEPS. It never shrinks, so it rarely changes and a Table View rectangle easing between two
 * places stays inside it.
 */
export function grownExtent(current: Rect | null, map: { x?: number; y?: number; width: number; height: number }, want: Rect | null): Rect {
  const step = Math.max(map.width, map.height) / 2
  const mx = map.x ?? 0
  const my = map.y ?? 0
  let x0 = mx - step
  let y0 = my - step
  let x1 = mx + map.width + step
  let y1 = my + map.height + step
  for (const r of [current, want]) {
    if (!r) continue
    x0 = Math.min(x0, r.x)
    y0 = Math.min(y0, r.y)
    x1 = Math.max(x1, r.x + r.width)
    y1 = Math.max(y1, r.y + r.height)
  }
  const limit = MAX_STEPS * step
  x0 = Math.max(mx - limit, mx + Math.floor((x0 - mx) / step) * step)
  y0 = Math.max(my - limit, my + Math.floor((y0 - my) / step) * step)
  x1 = Math.min(mx + map.width + limit, mx + map.width + Math.ceil((x1 - mx - map.width) / step) * step)
  y1 = Math.min(my + map.height + limit, my + map.height + Math.ceil((y1 - my - map.height) / step) * step)
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
}

/** A square around a rectangle's centre that holds it at any rotation: what a turning Table View rectangle can show. */
export function anyRotation(r: Rect): Rect {
  const half = Math.hypot(r.width, r.height) / 2
  const cx = r.x + r.width / 2
  const cy = r.y + r.height / 2
  return { x: cx - half, y: cy - half, width: 2 * half, height: 2 * half }
}

export function sameRect(a: Rect | null, b: Rect | null): boolean {
  return !!a && !!b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
}

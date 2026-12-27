/** The place and size of a window floating over the Map (FloatingBox.tsx). */
export interface FloatRect {
  x: number
  y: number
  w: number
  h: number
}

/**
 * A floating window kept whole inside `view`, the app window or the room in it, no smaller than it can be used at (`least`), in
 * whole pixels. Where it doesn't fit, its top left stays in.
 */
export function clampFloat(rect: FloatRect, view: { x?: number; y?: number; width: number; height: number }, least: { w: number; h: number }): FloatRect {
  const { x: left = 0, y: top = 0 } = view
  const w = Math.round(Math.max(least.w, Math.min(rect.w, view.width)))
  const h = Math.round(Math.max(least.h, Math.min(rect.h, view.height)))
  const x = Math.round(Math.max(left, Math.min(rect.x, left + view.width - w)))
  const y = Math.round(Math.max(top, Math.min(rect.y, top + view.height - h)))
  return { x, y, w, h }
}

// The dark edge of lines and rings on the Map (#428), the same in every Theme: it shows them on a light Map.
import type { Graphics, StrokeStyle } from 'pixi.js'

/** The dark of an edge, and of the text on a tab. */
export const INK = '#11111b'
export const INK_ALPHA = 0.85

/**
 * Puts a circle to stroke on `g`. Give one that is stroked over another at the same radius `over`: it then starts a quarter
 * turn further. Where both start at the same angle, a graphics card can let the lower one show through there, as a hairline
 * across the ring (#377; seen with Direct3D on an NVIDIA card).
 */
export function circle(g: Graphics, x: number, y: number, radius: number, over = false): Graphics {
  if (!over) return g.circle(x, y, radius)
  return g.save().setTransform(0, 1, -1, 0, x, y).circle(0, 0, radius).restore()
}

/** A line to stroke: `draw` puts its path on the Graphics, without stroking it; `over` is for `circle`. */
export type Line = StrokeStyle & { width: number; draw: (over: boolean) => unknown }

/**
 * Strokes lines on `g`, each with a dark edge reaching `edge` past it on both sides. The edges all go under the lines,
 * so lines given together never cut into one another: the last is on top.
 */
export function strokeEdged(g: Graphics, edge: number, ...lines: Line[]) {
  for (const { draw, ...style } of lines) {
    // A path starts where the last one ended, and an arc joins to that.
    g.beginPath()
    draw(false)
    g.stroke({ ...style, color: INK, alpha: (style.alpha ?? 1) * INK_ALPHA, width: style.width + 2 * edge })
  }
  for (const { draw, ...style } of lines) {
    g.beginPath()
    draw(true)
    g.stroke(style)
  }
}

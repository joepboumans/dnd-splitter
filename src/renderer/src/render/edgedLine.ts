// The dark edge of lines and rings on the Map (#428), the same in every Theme: it shows them on a light Map.
import type { Graphics, StrokeStyle } from 'pixi.js'

/** The dark of an edge, and of the text on a tab. */
export const INK = '#11111b'
export const INK_ALPHA = 0.85

/** A line to stroke: `draw` puts its path on the Graphics, without stroking it. */
export type Line = StrokeStyle & { width: number; draw: () => unknown }

/**
 * Strokes lines on `g`, each with a dark edge reaching `edge` past it on both sides. The edges all go under the lines,
 * so lines given together never cut into one another: the last is on top.
 */
export function strokeEdged(g: Graphics, edge: number, ...lines: Line[]) {
  for (const { draw, ...style } of lines) {
    // A path starts where the last one ended, and an arc joins to that.
    g.beginPath()
    draw()
    g.stroke({ ...style, color: INK, alpha: (style.alpha ?? 1) * INK_ALPHA, width: style.width + 2 * edge })
  }
  for (const { draw, ...style } of lines) {
    g.beginPath()
    draw()
    g.stroke(style)
  }
}

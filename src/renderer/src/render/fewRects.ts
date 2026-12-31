import type { Rect } from '../../../core/types'

const areaOf = ({ width, height }: Rect) => width * height

function around(a: Rect, b: Rect): Rect {
  const [x, y] = [Math.min(a.x, b.x), Math.min(a.y, b.y)]
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y }
}

/**
 * Rectangles that cover all of `rects`, at most `most` of them: two are joined into one round both when that is no larger than
 * the two together, and past `most` the two that waste least.
 */
export function fewRects(rects: Rect[], most: number): Rect[] {
  const left = [...rects]
  for (;;) {
    let best = { waste: Infinity, i: 0, j: 0 }
    for (let i = 0; i < left.length; i++) {
      for (let j = i + 1; j < left.length; j++) {
        const waste = areaOf(around(left[i], left[j])) - areaOf(left[i]) - areaOf(left[j])
        if (waste < best.waste) best = { waste, i, j }
      }
    }
    if (best.waste === Infinity || (best.waste > 0 && left.length <= most)) return left
    left[best.i] = around(left[best.i], left[best.j])
    left.splice(best.j, 1)
  }
}

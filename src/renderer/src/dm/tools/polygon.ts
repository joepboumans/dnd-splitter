import { snapToGrid } from '../../../../core/grid'
import type { Point, ShapeInput } from '../../../../core/types'
import { emptyPreview, samePoint, type MapTool, type PointerInput, type ToolContext } from './context'

/** How close (screen pixels) a click must be to the first corner to close the Shape; the ring drawn around it. */
const CLOSE_RADIUS_PX = 8

/**
 * Polygon: click Grid corners (Shift: place the corner exactly where you click, off the Grid); click the first corner,
 * double-click or press Enter to finish the Shape. Right-click or Backspace takes back the last corner.
 */
export function polygonTool(ctx: ToolContext): MapTool {
  let corners: { at: Point; offGrid: boolean }[] = []
  let hover: PointerInput | null = null

  /** Where a click at `input` puts a corner: the nearest Grid intersection, or with Shift the pointer itself. */
  function cornerAt(input: PointerInput): Point {
    return input.shift ? input.map : snapToGrid(input.map, ctx.model().calibration)
  }

  function finish(): boolean {
    if (corners.length < 3) return false
    const points = corners.map((c) => c.at)
    const shape: ShapeInput = corners.some((c) => c.offGrid)
      ? { kind: 'polygon', points, offGrid: corners.map((c) => c.offGrid) }
      : { kind: 'polygon', points }
    corners = []
    ctx.callbacks.onShapeDrawn(shape)
    return true
  }

  return {
    cursor: 'crosshair',
    press(input) {
      const corner = cornerAt(input)
      const first = corners[0]
      if (
        corners.length >= 3 &&
        (samePoint(first.at, corner) || Math.hypot(first.at.x - input.map.x, first.at.y - input.map.y) <= CLOSE_RADIUS_PX * ctx.screenPx())
      ) {
        finish()
        return true
      }
      const last = corners[corners.length - 1]
      if (!last || !samePoint(last.at, corner)) corners.push({ at: corner, offGrid: input.shift })
      return true
    },
    move(input) {
      hover = input
    },
    release() {},
    doubleClick: finish,
    finish,
    /** Right-click (and Backspace, via the map view): takes back the last corner clicked. */
    secondaryClick() {
      if (corners.length === 0) return false
      corners.pop()
      return true
    },
    cancel() {
      corners = []
    },
    // Each click is a whole gesture, so a lost pointer keeps the corners clicked so far.
    endDrag() {},
    busy: () => corners.length > 0,
    preview() {
      const preview = emptyPreview()
      const next = hover && cornerAt(hover)
      const points = corners.map((c) => c.at)
      if (points.length > 0) {
        preview.lines.push({ points: next ? [...points, next] : points, closed: false })
        for (const at of points) preview.dots.push({ at, radius: 4, style: 'solid' })
        preview.dots.push({ at: points[0], radius: CLOSE_RADIUS_PX, style: 'ring' })
      }
      if (next) preview.dots.push({ at: next, radius: 4, style: 'faint' })
      return preview
    },
  }
}

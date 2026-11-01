import { snapToGrid } from '../../../../core/grid'
import type { Point } from '../../../../core/types'
import { emptyPreview, samePoint, type MapTool, type ToolContext } from './context'

/** Polygon: click Grid corners; click the first corner, double-click or press Enter to finish the Shape. */
export function polygonTool(ctx: ToolContext): MapTool {
  let corners: Point[] = []
  let hover: Point | null = null

  function finish(): boolean {
    if (corners.length < 3) return false
    const points = corners
    corners = []
    ctx.callbacks.onShapeDrawn({ kind: 'polygon', points })
    return true
  }

  return {
    cursor: 'crosshair',
    press(input) {
      const snapped = snapToGrid(input.map, ctx.model().calibration)
      if (corners.length >= 3 && samePoint(corners[0], snapped)) {
        finish()
        return true
      }
      const last = corners[corners.length - 1]
      if (!last || !samePoint(last, snapped)) corners.push(snapped)
      return true
    },
    move(input) {
      hover = input.map
    },
    release() {},
    doubleClick: finish,
    finish,
    cancel() {
      corners = []
    },
    // Each click is a whole gesture, so a lost pointer keeps the corners clicked so far.
    endDrag() {},
    busy: () => corners.length > 0,
    preview() {
      const preview = emptyPreview()
      const snappedHover = hover && snapToGrid(hover, ctx.model().calibration)
      if (corners.length > 0) {
        preview.lines.push({ points: snappedHover ? [...corners, snappedHover] : corners, closed: false })
        for (const at of corners) preview.dots.push({ at, radius: 4, style: 'solid' })
        preview.dots.push({ at: corners[0], radius: 8, style: 'ring' })
      }
      if (snappedHover) preview.dots.push({ at: snappedHover, radius: 4, style: 'faint' })
      return preview
    },
  }
}

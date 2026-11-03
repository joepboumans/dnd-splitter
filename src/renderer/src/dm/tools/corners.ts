import type { Point } from '../../../../core/types'
import { emptyPreview, offGridFlag, PointDrag, run, type MapTool, type ToolContext } from './context'

/**
 * Edit corners: drag a corner of a selected Area's Shapes. It snaps to the Grid, or with Shift stays Off-Grid where
 * it is dragged; a click without a drag changes nothing.
 */
export function cornersTool(ctx: ToolContext): MapTool {
  let drag: { areaId: string; shapeId: string; cornerIndex: number; corner: PointDrag } | null = null

  const selectedAreas = () => ctx.model().areas.filter((a) => ctx.selection().areaIds.includes(a.id))

  function cornerAt(p: Point) {
    const radius = 10 * ctx.screenPx()
    for (const area of selectedAreas()) {
      for (const shape of area.shapes) {
        const cornerIndex = shape.points.findIndex((c) => Math.hypot(c.x - p.x, c.y - p.y) <= radius)
        if (cornerIndex >= 0) return { areaId: area.id, shapeId: shape.id, cornerIndex, corner: shape.points[cornerIndex] }
      }
    }
    return null
  }

  return {
    cursor: 'crosshair',
    press(input) {
      const hit = cornerAt(input.map)
      if (!hit) return false
      drag = { ...hit, corner: new PointDrag(hit.corner, input) }
      return true
    },
    move(input) {
      drag?.corner.move(input, ctx.model().calibration)
    },
    release(input) {
      const d = drag
      drag = null
      if (!d?.corner.isDrag) return
      d.corner.release(input, ctx.model().calibration)
      void run(ctx, {
        type: 'moveShapeCorner',
        areaId: d.areaId,
        shapeId: d.shapeId,
        cornerIndex: d.cornerIndex,
        to: d.corner.at,
        ...offGridFlag(d.corner.offGrid),
      })
    },
    cancel() {
      drag = null
    },
    busy: () => drag !== null,
    preview() {
      const preview = emptyPreview()
      for (const area of selectedAreas()) {
        for (const shape of area.shapes) for (const at of shape.points) preview.dots.push({ at, radius: 6, style: 'handle' })
      }
      if (drag?.corner.isDrag) preview.dots.push({ at: drag.corner.at, radius: 8, style: 'faint' })
      return preview
    },
  }
}

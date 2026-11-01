import { snapToGrid } from '../../../../core/grid'
import type { Point } from '../../../../core/types'
import { emptyPreview, run, type MapTool, type ToolContext } from './context'

/** Edit corners: drag a corner of a selected Area's Shapes; it snaps to the Grid on release. */
export function cornersTool(ctx: ToolContext): MapTool {
  let drag: { areaId: string; shapeId: string; cornerIndex: number; to: Point } | null = null

  const selectedAreas = () => ctx.model().areas.filter((a) => ctx.selection().areaIds.includes(a.id))

  function cornerAt(p: Point) {
    const radius = 10 * ctx.screenPx()
    for (const area of selectedAreas()) {
      for (const shape of area.shapes) {
        const cornerIndex = shape.points.findIndex((c) => Math.hypot(c.x - p.x, c.y - p.y) <= radius)
        if (cornerIndex >= 0) return { areaId: area.id, shapeId: shape.id, cornerIndex }
      }
    }
    return null
  }

  return {
    cursor: 'crosshair',
    press(input) {
      const hit = cornerAt(input.map)
      if (!hit) return false
      drag = { ...hit, to: input.map }
      return true
    },
    move(input) {
      if (drag) drag.to = input.map
    },
    release() {
      const d = drag
      drag = null
      if (d) void run(ctx, { type: 'moveShapeCorner', areaId: d.areaId, shapeId: d.shapeId, cornerIndex: d.cornerIndex, to: d.to })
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
      if (drag) preview.dots.push({ at: snapToGrid(drag.to, ctx.model().calibration), radius: 8, style: 'faint' })
      return preview
    },
  }
}

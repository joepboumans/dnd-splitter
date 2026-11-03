import { snapToGrid } from '../../../../core/grid'
import type { Point } from '../../../../core/types'
import { emptyPreview, run, type MapTool, type PointerInput, type ToolContext } from './context'
import { DRAG_THRESHOLD_PX } from './markerDrag'

/**
 * Edit corners: drag a corner of a selected Area's Shapes. It snaps to the Grid, or with Shift stays Off-Grid where
 * it is dragged; a click without a drag changes nothing.
 */
export function cornersTool(ctx: ToolContext): MapTool {
  let drag: {
    areaId: string
    shapeId: string
    cornerIndex: number
    startCorner: Point
    startMap: Point
    startScreen: Point
    dragged: boolean
    /** Where release puts the corner: snapped, or as dragged with Shift (`offGrid`). */
    to: Point
    offGrid: boolean
  } | null = null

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
      const { corner, ...at } = hit
      drag = { ...at, startCorner: corner, startMap: input.map, startScreen: input.screen, dragged: false, to: corner, offGrid: false }
      return true
    },
    move(input: PointerInput) {
      if (!drag) return
      // A press that has not moved is a click: it leaves an Off-Grid corner where it is.
      if (Math.hypot(input.screen.x - drag.startScreen.x, input.screen.y - drag.startScreen.y) > DRAG_THRESHOLD_PX) drag.dragged = true
      if (!drag.dragged) return
      const moved = { x: drag.startCorner.x + input.map.x - drag.startMap.x, y: drag.startCorner.y + input.map.y - drag.startMap.y }
      // Shift keeps it Off-Grid; letting go of Shift mid-drag snaps it again.
      drag.offGrid = input.shift
      drag.to = input.shift ? moved : snapToGrid(moved, ctx.model().calibration)
    },
    release() {
      const d = drag
      drag = null
      if (!d?.dragged) return
      void run(ctx, {
        type: 'moveShapeCorner',
        areaId: d.areaId,
        shapeId: d.shapeId,
        cornerIndex: d.cornerIndex,
        to: d.to,
        ...(d.offGrid ? { offGrid: true } : {}),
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
      if (drag?.dragged) preview.dots.push({ at: drag.to, radius: 8, style: 'faint' })
      return preview
    },
  }
}

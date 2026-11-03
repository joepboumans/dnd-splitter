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
    /** Where the corner is dragged to, before snapping. */
    moved: Point
    /** Where release puts the corner: snapped, or as dragged with Shift (`offGrid`). */
    to: Point
    offGrid: boolean
  } | null = null

  /** Shift keeps the dragged corner Off-Grid; without it, it snaps. */
  function place(d: NonNullable<typeof drag>, shift: boolean) {
    d.offGrid = shift
    d.to = shift ? d.moved : snapToGrid(d.moved, ctx.model().calibration)
  }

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
      drag = { ...at, startCorner: corner, startMap: input.map, startScreen: input.screen, dragged: false, moved: corner, to: corner, offGrid: false }
      return true
    },
    move(input: PointerInput) {
      if (!drag) return
      // A press that has not moved is a click: it leaves an Off-Grid corner where it is.
      if (Math.hypot(input.screen.x - drag.startScreen.x, input.screen.y - drag.startScreen.y) > DRAG_THRESHOLD_PX) drag.dragged = true
      if (!drag.dragged) return
      drag.moved = { x: drag.startCorner.x + input.map.x - drag.startMap.x, y: drag.startCorner.y + input.map.y - drag.startMap.y }
      // Letting go of Shift mid-drag snaps it again.
      place(drag, input.shift)
    },
    release(input) {
      const d = drag
      drag = null
      if (!d?.dragged) return
      // What Shift says at release wins, even without a move since it changed.
      place(d, input.shift)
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

import { isTableScale, wheelZoom } from '../../../../core/playerZoom'
import type { Point } from '../../../../core/types'
import { emptyPreview, run, type MapTool, type ToolContext } from './context'

/**
 * Table View: drag the Table View rectangle (whole Squares at Table Scale, freely when zoomed, ADR 0009),
 * and scroll over it to change the Player Zoom. Elsewhere, dragging and scrolling move the DM's own view.
 */
export function tableViewRectTool(ctx: ToolContext): MapTool {
  let drag: { startMap: Point; startTopLeft: Point; lastSquare: string } | null = null
  /**
   * The Player Zoom the wheel has reached before snapping, so scrolling carries on past a notch. `asked` is the zoom
   * it last asked for and `seen` the zoom it started that step from; when the model shows neither, the zoom was
   * changed some other way (keys, slider, Fit Map) and the wheel starts again from there.
   */
  let wheel: { raw: number; asked: number; seen: number } | null = null

  const inside = (p: Point) => {
    const r = ctx.model().tableViewRect.mapRect
    return p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height
  }

  return {
    cursor: 'move',
    press(input) {
      if (!inside(input.map)) return false
      const { mapRect: r, square } = ctx.model().tableViewRect
      drag = { startMap: input.map, startTopLeft: { x: r.x, y: r.y }, lastSquare: `${square.col},${square.row}` }
      return true
    },
    move(input) {
      if (!drag) return
      const { tableViewRect, calibration } = ctx.model()
      const topLeft = { x: drag.startTopLeft.x + input.map.x - drag.startMap.x, y: drag.startTopLeft.y + input.map.y - drag.startMap.y }
      // At Table Scale the Table View rectangle snaps to whole Squares; zoomed, it follows the pointer (ADR 0009).
      const step = isTableScale(tableViewRect.zoom) ? calibration.pixelsPerSquare : 1
      const key = `${Math.round(topLeft.x / step)},${Math.round(topLeft.y / step)}`
      if (key === drag.lastSquare) return
      drag.lastSquare = key
      void run(ctx, { type: 'moveTableViewRect', topLeft })
    },
    release() {
      drag = null
    },
    /** Over the Table View rectangle the wheel zooms it, snapping to notches unless Shift is held (ADR 0009). */
    wheel(p, delta, shift) {
      if (!inside(p)) return false
      const { tableViewRect, playerZoom } = ctx.model()
      const zoom = tableViewRect.zoom
      const raw = wheel && (wheel.asked === zoom || wheel.seen === zoom) ? wheel.raw : zoom
      // Shift+wheel scrolls sideways on some systems, so take whichever way it moved.
      const next = wheelZoom(raw, delta.y || delta.x, shift, playerZoom.min)
      wheel = { raw: next.raw, asked: next.zoom, seen: zoom }
      if (next.zoom !== zoom) void run(ctx, { type: 'zoomTableViewRect', zoom: next.zoom })
      return true
    },
    cancel() {
      drag = null
    },
    busy: () => drag !== null,
    preview: emptyPreview,
  }
}

import { snapToGrid } from '../../../../core/grid'
import type { ClearingStroke, Point } from '../../../../core/types'
import { emptyPreview, pastDragThreshold, run, samePoint, type MapTool, type PointerInput, type ToolContext } from './context'
import { rectangleDragLabel } from './dragSizing'
import type { FogTool } from './rail'

/** The Fog brush's radius: `[` and `]` step it by 2.5 ft between these (ADR-0030). */
export const FOG_BRUSH_FT = { min: 2.5, max: 30, step: 2.5, start: 5 }

/** The brush radius one `[` (-1) or `]` (+1) away. */
export function steppedFogBrush(ft: number, by: -1 | 1): number {
  return Math.min(FOG_BRUSH_FT.max, Math.max(FOG_BRUSH_FT.min, ft + by * FOG_BRUSH_FT.step))
}

/**
 * The Fog tool (ADR-0030): a drag clears Fog, Shift+drag brushes it back over Clearings. Fog rectangle snaps to the
 * Grid; Fog brush is round and Off-Grid, painting along the drag, or stamping one circle on a click.
 */
export function fogTool(mode: FogTool, ctx: ToolContext): MapTool {
  let drag: { press: PointerInput; op: ClearingStroke['op']; points: Point[] } | null = null
  let hover: PointerInput | null = null

  const radius = () => (ctx.fogBrushFt() / 5) * ctx.model().calibration.pixelsPerSquare

  /** The stroke the drag would make if let go now, or null for none. */
  function stroke(): ClearingStroke | null {
    if (!drag) return null
    const { op, points } = drag
    if (mode === 'fogBrush') {
      const isClick = points.length === 1
      return isClick ? { op, kind: 'circle', centre: points[0], radius: radius() } : { op, kind: 'brush', points, radius: radius() }
    }
    const { calibration } = ctx.model()
    const a = snapToGrid(points[0], calibration)
    const b = snapToGrid(points[points.length - 1], calibration)
    if (a.x === b.x || a.y === b.y) return null
    return { op, kind: 'rectangle', x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) }
  }

  return {
    cursor: 'crosshair',
    press(input) {
      hover = input
      drag = { press: input, op: input.shift ? 'fog' : 'clear', points: [input.map] }
      return true
    },
    move(input) {
      hover = input
      if (!drag) return
      const { points } = drag
      if (mode === 'fogRectangle') points[1] = input.map
      else if (points.length > 1 || pastDragThreshold(drag.press.screen, input.screen)) {
        // A point every quarter radius is enough for a round brush and keeps the stroke small.
        const last = points[points.length - 1]
        if (Math.hypot(input.map.x - last.x, input.map.y - last.y) >= radius() / 4) points.push(input.map)
      }
    },
    release(input) {
      if (drag && mode === 'fogBrush' && drag.points.length > 1 && !samePoint(drag.points[drag.points.length - 1], input.map)) drag.points.push(input.map)
      const s = stroke()
      drag = null
      if (s) void run(ctx, { type: 'addClearingStroke', stroke: s })
    },
    cancel() {
      drag = null
    },
    busy: () => drag !== null,
    draftClearing: stroke,
    preview() {
      const preview = emptyPreview()
      const { calibration } = ctx.model()
      if ((drag?.op ?? (hover?.shift ? 'fog' : 'clear')) === 'fog') preview.fogBack = true
      if (mode === 'fogBrush') {
        if (hover) preview.lines.push({ points: [hover.map], closed: true, radius: radius() })
      } else if (drag && drag.points.length > 1) {
        const [from, to] = drag.points
        const a = snapToGrid(from, calibration)
        const b = snapToGrid(to, calibration)
        preview.lines.push({ points: [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }], closed: true })
        if (!samePoint(a, b)) preview.label = { text: rectangleDragLabel(from, to, calibration), at: to }
      } else if (hover) {
        preview.dots.push({ at: snapToGrid(hover.map, calibration), radius: 4, style: 'faint' })
      }
      return preview
    },
  }
}

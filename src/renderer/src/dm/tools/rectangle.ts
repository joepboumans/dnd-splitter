import { snapToGrid } from '../../../../core/grid'
import type { Point } from '../../../../core/types'
import { emptyPreview, samePoint, type MapTool, type ToolContext } from './context'
import { rectangleDragLabel } from './dragSizing'

/** Rectangle: drag from one Grid corner to the opposite one; the label shows Squares across × down. */
export function rectangleTool(ctx: ToolContext): MapTool {
  let drag: { from: Point; to: Point } | null = null
  let hover: Point | null = null

  return {
    cursor: 'crosshair',
    press(input) {
      drag = { from: input.map, to: input.map }
      return true
    },
    move(input) {
      hover = input.map
      if (drag) drag.to = input.map
    },
    release() {
      const d = drag
      drag = null
      if (!d) return
      const { calibration } = ctx.model()
      const a = snapToGrid(d.from, calibration)
      const b = snapToGrid(d.to, calibration)
      // A Rectangle with no width or no height is no Shape.
      if (a.x !== b.x && a.y !== b.y) ctx.callbacks.onShapeDrawn({ kind: 'rectangle', from: d.from, to: d.to })
    },
    cancel() {
      drag = null
    },
    busy: () => drag !== null,
    preview() {
      const preview = emptyPreview()
      const { calibration } = ctx.model()
      if (drag) {
        const a = snapToGrid(drag.from, calibration)
        const b = snapToGrid(drag.to, calibration)
        const points = [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }]
        preview.lines.push({ points, closed: true })
        if (!samePoint(a, b)) preview.label = { text: rectangleDragLabel(drag.from, drag.to, calibration), at: drag.to }
      } else if (hover) {
        preview.dots.push({ at: snapToGrid(hover, calibration), radius: 4, style: 'faint' })
      }
      return preview
    },
  }
}

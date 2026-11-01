import type { Point } from '../../../../core/types'
import { emptyPreview, type MapTool, type ToolContext } from './context'

/** Calibrate: click two Grid corners; the right panel then asks how many Squares apart they are. */
export function calibrateTool(ctx: ToolContext): MapTool {
  let points: Point[] = []
  return {
    cursor: 'crosshair',
    showsGrid: true,
    press(input) {
      points = [...points, input.map].slice(-2)
      ctx.callbacks.onCalibrationPoints(points)
      return true
    },
    move() {},
    release() {},
    cancel() {
      points = []
    },
    // Each click is a whole gesture, so a lost pointer keeps the corners clicked so far.
    endDrag() {},
    busy: () => points.length > 0,
    preview() {
      const preview = emptyPreview()
      preview.crosses = points
      return preview
    },
  }
}

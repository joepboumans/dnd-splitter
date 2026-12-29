import { Graphics, type FillStyle } from 'pixi.js'
import type { Calibration, Rect } from '../../../core/types'

/** Draws the Grid lines over a rectangle in Map pixels: the Map itself, or the Backdrop past its edge, only where `through` is not clear. */
export function drawGrid(g: Graphics, calibration: Calibration, rect: Rect, colour: number, alpha: number, through: Pick<FillStyle, 'texture' | 'matrix' | 'textureSpace'> = {}) {
  g.clear()
  const { pixelsPerSquare: pps, offsetX, offsetY } = calibration
  if (!(pps > 2) || rect.width <= 0 || rect.height <= 0) return
  const right = rect.x + rect.width
  const bottom = rect.y + rect.height
  for (let x = offsetX + Math.ceil((rect.x - offsetX) / pps) * pps; x <= right; x += pps) g.moveTo(x, rect.y).lineTo(x, bottom)
  for (let y = offsetY + Math.ceil((rect.y - offsetY) / pps) * pps; y <= bottom; y += pps) g.moveTo(rect.x, y).lineTo(right, y)
  g.stroke({ color: colour, alpha, width: 1, pixelLine: true, ...through })
}

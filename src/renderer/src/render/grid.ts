import { Graphics } from 'pixi.js'
import type { Calibration } from '../../../core/types'

/** Draws the Grid lines over a Map of the given size, in Map pixels. */
export function drawGrid(g: Graphics, calibration: Calibration, width: number, height: number, colour: number, alpha: number) {
  g.clear()
  const { pixelsPerSquare: pps, offsetX, offsetY } = calibration
  if (!(pps > 2)) return
  for (let x = offsetX; x <= width; x += pps) g.moveTo(x, 0).lineTo(x, height)
  for (let y = offsetY; y <= height; y += pps) g.moveTo(0, y).lineTo(width, y)
  g.stroke({ color: colour, alpha, width: 1, pixelLine: true })
}

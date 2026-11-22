// The Grid: every conversion between Map pixels, Squares and feet for a Calibration. The Session and the DM Screen's
// previews both use these, so what the DM sees mid-drag is what the Session stores.
import type { Calibration, Point } from './types'

/** One Square is 5 ft by 5 ft. */
export const FEET_PER_SQUARE = 5

/** A position on the Grid in Squares from the Grid origin; fractional between intersections. */
export interface SquarePosition {
  col: number
  row: number
}

/** The nearest Grid intersection, in Map pixels. */
export function snapToGrid(p: Point, c: Calibration): Point {
  return fromSquares({ col: Math.round((p.x - c.offsetX) / c.pixelsPerSquare), row: Math.round((p.y - c.offsetY) / c.pixelsPerSquare) }, c)
}

/**
 * The nearest half-Square point, in Map pixels: a Grid intersection, the midpoint of a Square edge or a Square
 * centre. Effect Marker Origins snap here, so an odd-Square-wide Line or cube can cover whole Squares.
 */
export function snapToHalfSquare(p: Point, c: Calibration): Point {
  const half = (v: number) => Math.round(v * 2) / 2
  const { col, row } = toSquares(p, c)
  return fromSquares({ col: half(col), row: half(row) }, c)
}

/** Where a Map pixel is on the Grid, in (fractional) Squares. */
export function toSquares(p: Point, c: Calibration): SquarePosition {
  return { col: (p.x - c.offsetX) / c.pixelsPerSquare, row: (p.y - c.offsetY) / c.pixelsPerSquare }
}

/** The Map pixel at a Grid position. */
export function fromSquares({ col, row }: SquarePosition, c: Calibration): Point {
  return { x: c.offsetX + col * c.pixelsPerSquare, y: c.offsetY + row * c.pixelsPerSquare }
}

/** Map pixels per foot at a Calibration's pixels per Square. */
export function pxPerFoot(pixelsPerSquare: number): number {
  return pixelsPerSquare / FEET_PER_SQUARE
}

/** Checks a Calibration and moves its offset into [0, pixelsPerSquare). */
export function normaliseCalibration(c: Calibration): Calibration {
  if (!(c.pixelsPerSquare > 0) || !Number.isFinite(c.pixelsPerSquare)) throw new Error('Pixels per Square must be positive')
  return {
    pixelsPerSquare: c.pixelsPerSquare,
    offsetX: positiveMod(c.offsetX, c.pixelsPerSquare),
    offsetY: positiveMod(c.offsetY, c.pixelsPerSquare),
  }
}

/** `value` modulo `modulus`, always in [0, modulus). */
export function positiveMod(value: number, modulus: number): number {
  const r = value % modulus
  return r < 0 ? r + modulus : r === 0 ? 0 : r
}

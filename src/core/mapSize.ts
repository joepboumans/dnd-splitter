// Map size in Squares: the DM types how many Squares the Map is, and the Grid is fitted to the image from that.
import type { Calibration, MapInfo } from './types'

/** How far the two sides may disagree on pixels per Square before the size is refused (2%). */
const TOLERANCE = 0.02

/**
 * The Calibration for a Map the DM says is `a` by `b` Squares. The larger number goes to the image's longer side,
 * so the order the DM types them in does not matter. The Grid starts at the image's top-left corner. Throws when
 * the size does not match the image's proportions, rather than guessing which side is right.
 */
export function calibrationFromMapSize(map: Pick<MapInfo, 'width' | 'height'>, a: number, b: number): Calibration {
  for (const v of [a, b]) {
    if (!(v > 0) || !Number.isFinite(v)) throw new Error('Map size must be a positive number of Squares')
  }
  const [longSquares, shortSquares] = a >= b ? [a, b] : [b, a]
  const longPx = Math.max(map.width, map.height)
  const shortPx = Math.min(map.width, map.height)
  const fromLong = longPx / longSquares
  const fromShort = shortPx / shortSquares
  if (Math.abs(fromLong - fromShort) / Math.max(fromLong, fromShort) > TOLERANCE) {
    throw new Error(
      `A ${longSquares} × ${shortSquares} Square Map doesn't match this ${longPx} × ${shortPx} px image ` +
        `(${round(fromLong)} vs ${round(fromShort)} px per Square). Check the size, or set pixels per Square by hand.`,
    )
  }
  return { pixelsPerSquare: (fromLong + fromShort) / 2, offsetX: 0, offsetY: 0 }
}

/** How many Squares across and down the Map image is with this Calibration. */
export function mapSizeInSquares(map: Pick<MapInfo, 'width' | 'height'>, calibration: Calibration): { across: number; down: number } {
  return { across: map.width / calibration.pixelsPerSquare, down: map.height / calibration.pixelsPerSquare }
}

/** A Square count for display: whole when it is (nearly) whole, else one decimal. */
export function formatSquares(n: number): string {
  const whole = Math.round(n)
  return Math.abs(n - whole) < 0.05 ? String(whole) : n.toFixed(1)
}

function round(v: number) {
  return Math.round(v * 100) / 100
}

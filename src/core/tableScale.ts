// Table Scale: one Square measures one inch on the Player Display's glass.
import type { DisplaySettings } from './types'

export const CM_PER_INCH = 2.54

/** A Player Display resolution in real panel pixels. */
export interface Resolution {
  widthPx: number
  heightPx: number
}

/** The unit the DM types the Player Display's diagonal in; the Session always stores cm. */
export type DiagonalUnit = 'in' | 'cm'

export const inchesToCm = (inches: number) => inches * CM_PER_INCH
export const cmToInches = (cm: number) => cm / CM_PER_INCH

/** Display pixels per inch, which is one Square at Table Scale. */
export function pixelsPerInch({ widthPx, heightPx, diagonalCm }: DisplaySettings): number {
  return Math.hypot(widthPx, heightPx) / cmToInches(diagonalCm)
}

/** Whole Squares that fit across and down the Player Display at Table Scale. */
export function squaresThatFit(display: DisplaySettings): { across: number; down: number } {
  const ppi = pixelsPerInch(display)
  // Tolerate float noise so an exact fit (e.g. 40.0000000001 or 39.9999999999) counts as whole.
  const whole = (px: number) => Math.floor(px / ppi + 1e-9)
  return { across: whole(display.widthPx), down: whole(display.heightPx) }
}

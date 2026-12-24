import { cmToInches, inchesToCm, pixelsPerInch, squaresThatFit, type DiagonalUnit, type Resolution } from '../../../core/tableScale'
import { formatSquares, mapSizeInSquares } from '../../../core/mapSize'
import type { Calibration, DisplaySettings, MapInfo } from '../../../core/types'

/**
 * The Table View settings dialog's readout, e.g. "≈ 96 PPI · 30 × 17 Squares", plus the Map's size in Squares when there
 * is one, so the DM sees how much of it fits at once: "≈ 96 PPI · 19 × 11 of the Map's 21 × 27 Squares".
 */
export function tableScaleReadout(display: DisplaySettings, map?: { map: Pick<MapInfo, 'width' | 'height'>; calibration: Calibration }): string {
  const { across, down } = squaresThatFit(display)
  const ppi = `≈ ${Math.round(pixelsPerInch(display))} PPI · ${across} × ${down}`
  if (!map) return `${ppi} Squares`
  const size = mapSizeInSquares(map.map, map.calibration)
  return `${ppi} of the Map's ${formatSquares(size.across)} × ${formatSquares(size.down)} Squares`
}

/** The stored diagonal (always cm) shown in the DM's chosen unit. */
export function diagonalInUnit(diagonalCm: number, unit: DiagonalUnit): number {
  return unit === 'in' ? cmToInches(diagonalCm) : diagonalCm
}

/** A diagonal typed in the DM's chosen unit, as the Session stores it (cm). */
export function diagonalToCm(value: number, unit: DiagonalUnit): number {
  return unit === 'in' ? inchesToCm(value) : value
}

/**
 * Where the resolution Table Scale uses comes from: the DM's typed one, the Player Display's own, or, Windowed with
 * nothing typed, whatever the Project last held (normally the resolution last detected).
 */
export function resolutionSource(detected: Resolution | null, override: Resolution | null): 'typed' | 'detected' | 'last detected' {
  if (override) return 'typed'
  return detected ? 'detected' : 'last detected'
}

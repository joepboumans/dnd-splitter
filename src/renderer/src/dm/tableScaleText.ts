import { cmToInches, inchesToCm, pixelsPerInch, squaresThatFit, type DiagonalUnit, type Resolution } from '../../../core/tableScale'
import type { DisplaySettings } from '../../../core/types'

/** The Player Screen dialog's readout, e.g. "≈ 96 PPI · 30 × 17 Squares". */
export function tableScaleReadout(display: DisplaySettings): string {
  const { across, down } = squaresThatFit(display)
  return `≈ ${Math.round(pixelsPerInch(display))} PPI · ${across} × ${down} Squares`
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

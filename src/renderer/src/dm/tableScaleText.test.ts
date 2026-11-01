import { describe, expect, it } from 'vitest'
import { inchesToCm } from '../../../core/tableScale'
import { diagonalInUnit, diagonalToCm, resolutionSource, tableScaleReadout } from './tableScaleText'

describe('Table Scale readout', () => {
  it('shows the pixels per inch and the whole Squares that fit', () => {
    const display = { widthPx: 3840, heightPx: 2160, diagonalCm: inchesToCm(Math.hypot(40, 22.5)) }

    expect(tableScaleReadout(display)).toBe('≈ 96 PPI · 40 × 22 Squares')
  })

  it('adds the Map size in Squares, so the DM sees how much of the Map fits at once', () => {
    const display = { widthPx: 1920, heightPx: 1080, diagonalCm: 58 }
    const map = { map: { width: 1050, height: 1350 }, calibration: { pixelsPerSquare: 50, offsetX: 0, offsetY: 0 } }

    expect(tableScaleReadout(display, map)).toBe("≈ 96 PPI · 19 × 11 of the Map's 21 × 27 Squares")
  })

  it('rounds the pixels per inch to a whole number', () => {
    expect(tableScaleReadout({ widthPx: 2560, heightPx: 1440, diagonalCm: inchesToCm(27) })).toMatch(/^≈ 109 PPI · /)
  })
})

describe('diagonal unit', () => {
  it('shows the stored diagonal in the chosen unit', () => {
    expect(diagonalInUnit(81.28, 'in')).toBeCloseTo(32, 6)
    expect(diagonalInUnit(81.28, 'cm')).toBe(81.28)
  })

  it('stores a typed diagonal in cm whichever unit it was typed in', () => {
    expect(diagonalToCm(32, 'in')).toBeCloseTo(81.28, 6)
    expect(diagonalToCm(58, 'cm')).toBe(58)
  })
})

describe('where the Player Display resolution comes from', () => {
  const detected = { widthPx: 3840, heightPx: 2160 }
  const typed = { widthPx: 1920, heightPx: 1080 }

  it('says a typed resolution is typed, over a detected one or Windowed', () => {
    expect(resolutionSource(detected, typed)).toBe('typed')
    expect(resolutionSource(null, typed)).toBe('typed')
  })

  it('says a resolution read from the Player Display is detected', () => {
    expect(resolutionSource(detected, null)).toBe('detected')
  })

  it('says Windowed with nothing typed keeps the resolution last detected, rather than passing it off as typed', () => {
    expect(resolutionSource(null, null)).toBe('last detected')
  })
})

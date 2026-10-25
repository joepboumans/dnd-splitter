import { describe, expect, it } from 'vitest'
import { inchesToCm } from '../../../core/tableScale'
import { diagonalInUnit, diagonalToCm, tableScaleReadout } from './tableScaleText'

describe('Table Scale readout', () => {
  it('shows the pixels per inch and the whole Squares that fit', () => {
    const display = { widthPx: 3840, heightPx: 2160, diagonalCm: inchesToCm(Math.hypot(40, 22.5)) }

    expect(tableScaleReadout(display)).toBe('≈ 96 PPI · 40 × 22 Squares')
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

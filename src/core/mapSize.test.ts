import { describe, expect, it } from 'vitest'
import { calibrationFromMapSize, formatSquares, mapSizeInSquares } from './mapSize'

describe('Map size in Squares', () => {
  it('fits the Grid to a 21 × 27 Square Map, the larger number on the longer side', () => {
    const portrait = { width: 2100, height: 2700 }
    expect(calibrationFromMapSize(portrait, 21, 27)).toEqual({ pixelsPerSquare: 100, offsetX: 0, offsetY: 0 })
    // Typed the other way round: same answer.
    expect(calibrationFromMapSize(portrait, 27, 21)).toEqual({ pixelsPerSquare: 100, offsetX: 0, offsetY: 0 })
    expect(calibrationFromMapSize({ width: 2700, height: 2100 }, 21, 27).pixelsPerSquare).toBe(100)
  })

  it('works for a square Map', () => {
    expect(calibrationFromMapSize({ width: 1400, height: 1400 }, 20, 20).pixelsPerSquare).toBe(70)
  })

  it('tolerates a pixel or two of rounding in the image', () => {
    expect(calibrationFromMapSize({ width: 2101, height: 2700 }, 21, 27).pixelsPerSquare).toBeCloseTo(100.02, 2)
  })

  it('refuses a size that does not match the image proportions', () => {
    expect(() => calibrationFromMapSize({ width: 2100, height: 2700 }, 20, 30)).toThrow(/doesn't match/)
  })

  it('refuses sizes that are not positive', () => {
    expect(() => calibrationFromMapSize({ width: 2100, height: 2700 }, 0, 27)).toThrow(/positive/)
  })

  it('says how many Squares the Map is with a Calibration', () => {
    expect(mapSizeInSquares({ width: 2100, height: 2700 }, { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 })).toEqual({ across: 21, down: 27 })
  })

  it('shows whole Square counts without decimals', () => {
    expect(formatSquares(21.0001)).toBe('21')
    expect(formatSquares(19.9)).toBe('19.9')
  })
})

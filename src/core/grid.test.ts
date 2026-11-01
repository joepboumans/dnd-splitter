import { describe, expect, it } from 'vitest'
import { fromSquares, normaliseCalibration, positiveMod, pxPerFoot, snapToGrid, toSquares } from './grid'

const c = { pixelsPerSquare: 50, offsetX: 10, offsetY: 20 }

describe('Grid', () => {
  it('snaps to the nearest intersection, offset included', () => {
    expect(snapToGrid({ x: 34, y: 44 }, c)).toEqual({ x: 10, y: 20 })
    expect(snapToGrid({ x: 36, y: 46 }, c)).toEqual({ x: 60, y: 70 })
    expect(snapToGrid({ x: -20, y: 80 }, c)).toEqual({ x: -40, y: 70 })
  })

  it('turns Map pixels into Squares and back', () => {
    expect(toSquares({ x: 135, y: 45 }, c)).toEqual({ col: 2.5, row: 0.5 })
    expect(fromSquares({ col: 2.5, row: 0.5 }, c)).toEqual({ x: 135, y: 45 })
  })

  it('measures feet at 5 ft per Square', () => {
    expect(pxPerFoot(50)).toBe(10)
  })

  it('moves the offset into one Square and refuses a non-positive size', () => {
    expect(normaliseCalibration({ pixelsPerSquare: 50, offsetX: -10, offsetY: 120 })).toEqual({ pixelsPerSquare: 50, offsetX: 40, offsetY: 20 })
    expect(() => normaliseCalibration({ pixelsPerSquare: 0, offsetX: 0, offsetY: 0 })).toThrow()
  })

  it('positiveMod never returns -0 or a negative', () => {
    expect(Object.is(positiveMod(-50, 50), 0)).toBe(true)
    expect(positiveMod(-1, 50)).toBe(49)
  })
})

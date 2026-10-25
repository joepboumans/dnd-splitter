import { describe, expect, it } from 'vitest'
import { cmToInches, inchesToCm, pixelsPerInch, squaresThatFit, usableResolution } from './tableScale'

describe('Table Scale maths', () => {
  it('works out pixels per inch from the resolution and the diagonal', () => {
    // A 27" 2560x1440 monitor is the textbook ~108.8 PPI.
    expect(pixelsPerInch({ widthPx: 2560, heightPx: 1440, diagonalCm: inchesToCm(27) })).toBeCloseTo(108.79, 2)
    // 3840x2160 on an 80 cm diagonal.
    expect(pixelsPerInch({ widthPx: 3840, heightPx: 2160, diagonalCm: 80 })).toBeCloseTo(139.9, 1)
  })

  it('converts the diagonal between inches and cm', () => {
    expect(inchesToCm(32)).toBeCloseTo(81.28, 5)
    expect(cmToInches(81.28)).toBeCloseTo(32, 5)
    expect(cmToInches(inchesToCm(23.8))).toBeCloseTo(23.8, 10)
  })

  it('counts the whole Squares that fit on the Player Display at one Square per inch', () => {
    // 3840x2160 at exactly 96 PPI is 40 x 22.5 inches.
    const diagonalCm = inchesToCm(Math.hypot(40, 22.5))

    expect(squaresThatFit({ widthPx: 3840, heightPx: 2160, diagonalCm })).toEqual({ across: 40, down: 22 })
  })

  it('counts the same Squares whatever pixel count describes the same glass', () => {
    const glass = { diagonalCm: inchesToCm(43) }

    expect(squaresThatFit({ ...glass, widthPx: 3840, heightPx: 2160 })).toEqual(squaresThatFit({ ...glass, widthPx: 1920, heightPx: 1080 }))
  })
})

describe('usableResolution', () => {
  it('rounds a resolution to whole panel pixels', () => {
    expect(usableResolution({ widthPx: 3839.6, heightPx: 2160.2 })).toEqual({ widthPx: 3840, heightPx: 2160 })
  })

  it('refuses one that is not a positive number of pixels either way, even once rounded', () => {
    for (const r of [null, undefined, 'x', {}, { widthPx: 0, heightPx: 1080 }, { widthPx: 1920, heightPx: -5 }, { widthPx: 0.4, heightPx: 1080 }, { widthPx: NaN, heightPx: 1080 }, { widthPx: Infinity, heightPx: 1080 }, { widthPx: '1920', heightPx: 1080 }]) {
      expect(usableResolution(r)).toBeNull()
    }
  })
})

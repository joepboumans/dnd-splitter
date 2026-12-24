import { describe, expect, it } from 'vitest'
import { pixelsPerInch } from '../../../core/tableScale'
import { physicalResolution } from '../../../main/displays'
import { playerFit } from './layout'

describe('Table Scale on the Table View window', () => {
  // A 27" 4K panel; the OS reports its size divided by the display scaling, and so does the browser's CSS pixel.
  const panel = { widthPx: 3840, heightPx: 2160 }
  const diagonalCm = 27 * 2.54

  /** How many physical panel pixels one Square covers when the Table View window fills the display at `scaleFactor`. */
  function panelPxPerSquare(scaleFactor: number) {
    const reported = { width: panel.widthPx / scaleFactor, height: panel.heightPx / scaleFactor }
    const display = { ...physicalResolution({ bounds: reported, scaleFactor }), diagonalCm }
    const squarePx = pixelsPerInch(display)
    const cssPxPerSquare = squarePx * playerFit({ width: reported.width, height: reported.height }, display)
    return cssPxPerSquare * scaleFactor
  }

  it.each([1, 1.25, 1.5])('keeps one Square per inch of glass at %d× display scaling', (scaleFactor) => {
    expect(panelPxPerSquare(scaleFactor)).toBeCloseTo(Math.hypot(3840, 2160) / 27, 6)
  })

  it('letterboxes a Windowed Table View window to fit the Player Display shape', () => {
    expect(playerFit({ width: 960, height: 1000 }, { widthPx: 1920, heightPx: 1080 })).toBe(0.5)
    expect(playerFit({ width: 2000, height: 540 }, { widthPx: 1920, heightPx: 1080 })).toBe(0.5)
  })
})

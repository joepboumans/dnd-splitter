import { describe, expect, it } from 'vitest'
import { physicalResolution, tableScaleResolution } from './displays'

const display = (width: number, height: number, scaleFactor: number) => ({ bounds: { x: 0, y: 0, width, height }, scaleFactor })

describe('physicalResolution', () => {
  it('is the reported size when display scaling is 100%', () => {
    expect(physicalResolution(display(1920, 1080, 1))).toEqual({ widthPx: 1920, heightPx: 1080 })
  })

  it('undoes 125% display scaling', () => {
    expect(physicalResolution(display(1536, 864, 1.25))).toEqual({ widthPx: 1920, heightPx: 1080 })
  })

  it('undoes 150% display scaling, so a 4K panel reads as 3840x2160', () => {
    expect(physicalResolution(display(2560, 1440, 1.5))).toEqual({ widthPx: 3840, heightPx: 2160 })
  })

  it('rounds to whole panel pixels when the scaled size is not exact', () => {
    // 1366x768 at 125% is reported as 1093x614.
    expect(physicalResolution(display(1093, 614, 1.25))).toEqual({ widthPx: 1366, heightPx: 768 })
  })
})

describe('tableScaleResolution', () => {
  const detected = { widthPx: 3840, heightPx: 2160 }
  const typed = { widthPx: 2560, heightPx: 1600 }

  it('uses the Player Display resolution when the DM has not typed one', () => {
    expect(tableScaleResolution(detected, null)).toEqual(detected)
  })

  it('uses the typed resolution over the detected one', () => {
    expect(tableScaleResolution(detected, typed)).toEqual(typed)
  })

  it('uses the typed resolution when Windowed, where nothing is detected', () => {
    expect(tableScaleResolution(null, typed)).toEqual(typed)
  })

  it('has nothing to go on when Windowed and nothing is typed', () => {
    expect(tableScaleResolution(null, null)).toBeNull()
  })
})

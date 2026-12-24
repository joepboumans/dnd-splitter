import { describe, expect, it } from 'vitest'
import { fitMapZoom, minPlayerZoom, snapZoom, stepZoom, wheelZoom, zoomLabel } from './playerZoom'

describe('Player Zoom notches', () => {
  it('snaps to a notch within 10% of it', () => {
    expect(snapZoom(0.95)).toBe(1)
    expect(snapZoom(1.08)).toBe(1)
    expect(snapZoom(0.48)).toBe(1 / 2)
    expect(snapZoom(0.13)).toBe(1 / 8)
  })

  it('stays free between notches', () => {
    expect(snapZoom(0.7)).toBe(0.7)
    expect(snapZoom(1.5)).toBe(1.5)
  })

  it('steps to the next notch in and out, from a notch or from between two', () => {
    expect(stepZoom(1, -1, 1 / 8)).toBe(1 / 2)
    expect(stepZoom(1, 1, 1 / 8)).toBe(2)
    expect(stepZoom(0.7, 1, 1 / 8)).toBe(1)
    expect(stepZoom(0.7, -1, 1 / 8)).toBe(1 / 2)
    expect(stepZoom(2, 1, 1 / 8)).toBe(2)
    expect(stepZoom(1 / 8, -1, 1 / 8)).toBe(1 / 8)
  })

  it('takes one more step out to Fit Map when that is below ⅛×', () => {
    expect(stepZoom(1 / 8, -1, 0.05)).toBe(0.05)
    expect(stepZoom(0.05, 1, 0.05)).toBe(1 / 8)
  })
})

describe('Player Zoom by mouse wheel', () => {
  it('scrolls past a notch: the snap shows the notch, but the wheel keeps its own unsnapped zoom', () => {
    let raw = 1
    let shown = 1
    // Small steps out from 1×: the first few stay on 1×, then the zoom leaves it.
    for (let i = 0; i < 20; i++) ({ raw, zoom: shown } = wheelZoom(raw, 10, false, 1 / 8))
    expect(raw).toBeLessThan(0.8)
    expect(shown).toBe(raw)
  })

  it('does not snap with Shift held', () => {
    expect(wheelZoom(1, 10, true, 1 / 8).zoom).toBeLessThan(1)
    expect(wheelZoom(1, 10, false, 1 / 8).zoom).toBe(1)
  })

  it('stays within the allowed range', () => {
    expect(wheelZoom(2, -1000, false, 1 / 8).zoom).toBe(2)
    expect(wheelZoom(1 / 8, 1000, false, 1 / 8).zoom).toBe(1 / 8)
  })
})

describe('Fit Map', () => {
  const calibration = { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 }
  const display = { diagonalCm: 58, widthPx: 1920, heightPx: 1080 }

  it('fits the Map’s tighter side on the glass', () => {
    // 100 Map px per Square at 100 display px per Square: one Map pixel per display pixel at 1×.
    expect(fitMapZoom({ width: 3840, height: 1080 }, calibration, display, 0, 100)).toBeCloseTo(0.5)
    expect(fitMapZoom({ width: 1920, height: 2160 }, calibration, display, 0, 100)).toBeCloseTo(0.5)
  })

  it('swaps the glass sides when the Table View rectangle is turned 90°', () => {
    expect(fitMapZoom({ width: 1080, height: 3840 }, calibration, display, 90, 100)).toBeCloseTo(0.5)
  })

  it('has nothing to fit without a Map', () => {
    expect(fitMapZoom(null, calibration, display, 0, 100)).toBeNull()
    expect(minPlayerZoom(null)).toBe(1 / 8)
  })
})

describe('Player Zoom labels', () => {
  it('names the notches as fractions and anything else as a decimal', () => {
    expect(zoomLabel(1)).toBe('1×')
    expect(zoomLabel(2)).toBe('2×')
    expect(zoomLabel(1 / 2)).toBe('½×')
    expect(zoomLabel(1 / 3)).toBe('⅓×')
    expect(zoomLabel(1 / 8)).toBe('⅛×')
    expect(zoomLabel(0.42)).toBe('0.42×')
    expect(zoomLabel(0.056)).toBe('0.056×')
  })
})

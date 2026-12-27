import { describe, expect, it } from 'vitest'
import { clampFloat } from './floatRect'

const view = { width: 1600, height: 900 }
const least = { w: 360, h: 240 }

describe('keeping a floating window inside the app window', () => {
  it('leaves a window that fits where it is', () => {
    expect(clampFloat({ x: 100, y: 80, w: 640, h: 600 }, view, least)).toEqual({ x: 100, y: 80, w: 640, h: 600 })
  })

  it('pulls a window dragged past an edge back in', () => {
    expect(clampFloat({ x: 1400, y: 700, w: 640, h: 600 }, view, least)).toEqual({ x: 960, y: 300, w: 640, h: 600 })
    expect(clampFloat({ x: -50, y: -20, w: 640, h: 600 }, view, least)).toEqual({ x: 0, y: 0, w: 640, h: 600 })
  })

  it('shrinks a window bigger than the app window, but not below its smallest size', () => {
    expect(clampFloat({ x: 0, y: 0, w: 2000, h: 1200 }, view, least)).toEqual({ x: 0, y: 0, w: 1600, h: 900 })
    expect(clampFloat({ x: 10, y: 10, w: 100, h: 50 }, view, least)).toEqual({ x: 10, y: 10, w: 360, h: 240 })
  })

  it('rounds to whole pixels', () => {
    expect(clampFloat({ x: 10.4, y: 10.6, w: 500.5, h: 400.2 }, view, least)).toEqual({ x: 10, y: 11, w: 501, h: 400 })
  })
})

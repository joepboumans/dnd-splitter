import { describe, expect, it } from 'vitest'
import { edgeColour, isBackdropColour } from './backdrop'
import type { MapPixels } from './types'

/** Pixels where `colourAt(x, y)` gives each pixel's RGBA. */
function pixels(width: number, height: number, colourAt: (x: number, y: number) => number[]): MapPixels {
  const rgba = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) rgba.set(colourAt(x, y), (y * width + x) * 4)
  return { width, height, rgba }
}

const grid = (pixelsPerSquare: number, offsetX = 0, offsetY = 0) => ({ pixelsPerSquare, offsetX, offsetY })

describe('edgeColour', () => {
  it('averages the outermost ring of Squares and ignores the middle', () => {
    // 10 x 10 Squares of 10 px; the ring is red, the middle blue.
    const p = pixels(100, 100, (x, y) => (x < 10 || x >= 90 || y < 10 || y >= 90 ? [200, 0, 0, 255] : [0, 0, 255, 255]))
    expect(edgeColour(p, { width: 100, height: 100 }, grid(10))).toBe('#c80000')
  })

  it('works from a downscaled copy of the Map', () => {
    // A 1000 px Map with 100 px Squares, sampled from a 100 px copy.
    const p = pixels(100, 100, (x, y) => (x < 10 || x >= 90 || y < 10 || y >= 90 ? [0, 120, 0, 255] : [255, 255, 255, 255]))
    expect(edgeColour(p, { width: 1000, height: 1000 }, grid(100))).toBe('#007800')
  })

  it('takes a sliver of a Square at the edge together with the whole Square next to it', () => {
    // Grid lines at x = 3, 13, ...: the 3 px sliver on the left is too thin alone, so the ring runs to x = 13.
    const p = pixels(100, 100, (x) => (x < 13 ? [0, 0, 0, 255] : [255, 255, 255, 255]))
    const colour = edgeColour(p, { width: 100, height: 100 }, grid(10, 3, 0))
    // The ring leaves out x 13..93 and y 10..90. The left band (13 columns) is black; the rest of the ring is white.
    const ring = 100 * 100 - 80 * 80
    const white = ring - 13 * 100
    const v = Math.round((white * 255) / ring)
    expect(colour).toBe('#' + v.toString(16).padStart(2, '0').repeat(3))
  })

  it('treats a Map under two Squares across as all ring', () => {
    const p = pixels(4, 4, () => [10, 20, 30, 255])
    expect(edgeColour(p, { width: 40, height: 40 }, grid(30))).toBe('#0a141e')
  })

  it('leaves transparent pixels out, and is black when there is nothing to sample', () => {
    const half = pixels(100, 100, (x) => (x < 50 ? [255, 0, 0, 255] : [0, 255, 0, 0]))
    expect(edgeColour(half, { width: 100, height: 100 }, grid(10))).toBe('#ff0000')
    const clear = pixels(10, 10, () => [255, 255, 255, 0])
    expect(edgeColour(clear, { width: 10, height: 10 }, grid(1))).toBe('#000000')
  })
})

describe('isBackdropColour', () => {
  it('accepts #rrggbb only', () => {
    expect(isBackdropColour('#a0B1c2')).toBe(true)
    expect(isBackdropColour('#abc')).toBe(false)
    expect(isBackdropColour('red')).toBe(false)
    expect(isBackdropColour(null)).toBe(false)
  })
})

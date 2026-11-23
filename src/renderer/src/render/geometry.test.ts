import { describe, expect, it } from 'vitest'
import { dashSegments } from './geometry'

describe('dashSegments', () => {
  it('dashes each edge of a closed polygon, closing edge included', () => {
    const square = [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
      { x: 30, y: 30 },
      { x: 0, y: 30 },
    ]
    const dashes = dashSegments(square, 10, 5)

    expect(dashes[0]).toEqual([{ x: 0, y: 0 }, { x: 10, y: 0 }])
    expect(dashes[1]).toEqual([{ x: 15, y: 0 }, { x: 25, y: 0 }])
    // The gap from 25 to 30 ends at the corner, so the next dash starts down the side.
    expect(dashes[2]).toEqual([{ x: 30, y: 0 }, { x: 30, y: 10 }])
    // 120 of outline in a 15-long pattern: 80 of it drawn.
    const drawn = dashes.reduce((sum, [a, b]) => sum + Math.hypot(b.x - a.x, b.y - a.y), 0)
    expect(drawn).toBeCloseTo(80)
    expect(dashes.some(([a]) => a.x === 0 && a.y > 0)).toBe(true)
  })

  it('draws nothing for a degenerate polygon or dash', () => {
    expect(dashSegments([{ x: 0, y: 0 }], 10, 5)).toEqual([])
    expect(dashSegments([{ x: 0, y: 0 }, { x: 10, y: 0 }], 0, 5)).toEqual([])
  })
})

describe('dashSegments of an open line', () => {
  it('leaves out the closing edge, as for a Path', () => {
    const dashes = dashSegments([{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 30 }], 10, 5, false)
    const drawn = dashes.reduce((sum, [a, b]) => sum + Math.hypot(b.x - a.x, b.y - a.y), 0)
    // 60 of line in a 15-long pattern: 40 of it drawn, none back along the diagonal.
    expect(drawn).toBeCloseTo(40)
    expect(dashes.every(([a, b]) => a.x === b.x || a.y === b.y)).toBe(true)
  })
})

describe('dashSegments across a corner', () => {
  it('splits a dash that runs past a corner onto the next edge', () => {
    const triangle = [
      { x: 0, y: 0 },
      { x: 6, y: 0 },
      { x: 6, y: 20 },
    ]
    const [first, second] = dashSegments(triangle, 10, 5)

    expect(first).toEqual([{ x: 0, y: 0 }, { x: 6, y: 0 }])
    expect(second).toEqual([{ x: 6, y: 0 }, { x: 6, y: 4 }])
  })
})

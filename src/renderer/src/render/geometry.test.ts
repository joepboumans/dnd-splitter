import { describe, expect, it } from 'vitest'
import { pointInPolygon } from '../../../core/geometry'
import type { Point } from '../../../core/types'
import { arrowhead, dashSegments, edgeSteps, lineFrom, segmentsIn, tickedDashes, ticksFrom } from './geometry'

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

const polygon = (...corners: [number, number][]): Point[] => corners.map(([x, y]) => ({ x, y }))
const length = ([a, b]: [Point, Point]) => Math.hypot(b.x - a.x, b.y - a.y)
const SQUARE = polygon([0, 0], [70, 0], [70, 70], [0, 70])

/** A hidden Area's ticks: one every 14, 7 long, none shorter than 3. */
const inside = (outline: Point[]) => ticksFrom(edgeSteps(outline, 14), outline, 7, 3)

describe('ticksFrom a closed outline', () => {
  it('puts them square on each edge and evenly along it, pointing in whichever way the corners go round', () => {
    for (const outline of [SQUARE, [...SQUARE].reverse()]) {
      const ticks = inside(outline)
      expect(ticks).toHaveLength(20)
      const top = ticks.filter(([a]) => a.y === 0).sort(([a], [b]) => a.x - b.x)
      expect(top.map(([a]) => a.x)).toEqual([7, 21, 35, 49, 63])
      expect(top[2]).toEqual([{ x: 35, y: 0 }, { x: 35, y: 7 }])
    }
  })

  it('keeps every tick inside: at sharp corners, in a notch, in a very small Area and where an outline crosses itself', () => {
    const outlines = {
      needle: polygon([0, 0], [400, 20], [0, 40]),
      notched: polygon([0, 0], [100, 0], [100, 100], [52, 100], [50, 4], [48, 100], [0, 100]),
      small: polygon([0, 0], [9, 0], [9, 9], [0, 9]),
      thin: polygon([0, 0], [300, 0], [300, 7], [0, 7]),
      bowtie: polygon([0, 0], [100, 100], [100, 0], [0, 100]),
    }
    for (const [name, outline] of Object.entries(outlines)) {
      const ticks = inside(outline)
      expect(ticks.length, name).toBeGreaterThan(0)
      for (const tick of ticks) {
        const [a, b] = tick
        // Past its tip too: each reaches at most halfway to the other side, so ticks from two sides never meet.
        for (const t of [0.05, 0.5, 1, 1.5]) {
          expect(pointInPolygon({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, outline), `${name} ${JSON.stringify(tick)} at ${t}`).toBe(true)
        }
        expect(length(tick)).toBeLessThanOrEqual(7 + 1e-9)
        expect(length(tick)).toBeGreaterThanOrEqual(3)
      }
    }
  })

  it('leaves out ticks too short to see, so an Area of a few pixels is only its outline', () => {
    expect(inside(polygon([0, 0], [5, 0], [5, 5], [0, 5]))).toEqual([])
    expect(inside(polygon([0, 0], [70, 0]))).toEqual([])
  })

  it('spaces them along a round outline of short edges as along a long one', () => {
    const circle = Array.from({ length: 100 }, (_, i) => ({ x: 70 * Math.cos((i * Math.PI) / 50), y: 70 * Math.sin((i * Math.PI) / 50) }))
    // 440 round, one every 14.
    expect(inside(circle).length).toBeGreaterThan(25)
    expect(inside(circle).length).toBeLessThan(35)
  })
})

describe('ticksFrom the dashes of an Inverse Area', () => {
  /** An Inverse Area's: dashes of 36 with gaps of 10, and a tick about every 12 along a dash. */
  const outside = (outline: Point[], others: Point[][] = []) => ticksFrom(tickedDashes(outline, 36, 10, 12).steps, outline, 7, 3, others)

  it('puts three on each long dash and none in the gaps', () => {
    // 460 round: ten dashes.
    const wide = polygon([0, 0], [138, 0], [138, 92], [0, 92])
    expect(tickedDashes(wide, 36, 10, 12).dashes[0]).toEqual([{ x: 0, y: 0 }, { x: 36, y: 0 }])
    const ticks = outside(wide)
    expect(ticks).toHaveLength(30)
    const top = ticks.slice(0, 9).map(([foot, tip]) => [foot.x, foot.y, tip.y].map((v) => Math.round(v * 1000) / 1000))
    expect(top).toEqual([6, 18, 30, 52, 64, 76, 98, 110, 122].map((x) => [x, 0, -7]))
  })

  it('keeps every tick outside: at sharp corners, in a notch, round a circle and on a very small Area', () => {
    const outlines = {
      needle: polygon([0, 0], [400, 20], [0, 40]),
      notched: polygon([0, 0], [100, 0], [100, 100], [52, 100], [50, 4], [48, 100], [0, 100]),
      small: polygon([0, 0], [9, 0], [9, 9], [0, 9]),
      circle: Array.from({ length: 100 }, (_, i) => ({ x: 70 * Math.cos((i * Math.PI) / 50), y: 70 * Math.sin((i * Math.PI) / 50) })),
    }
    for (const [name, outline] of Object.entries(outlines)) {
      const ticks = outside(outline)
      expect(ticks.length, name).toBeGreaterThan(3)
      for (const [a, b] of ticks) {
        for (const t of [0.05, 0.5, 1]) expect(pointInPolygon({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, outline), `${name} at ${t}`).toBe(false)
      }
    }
    expect(outside(outlines.circle)).toHaveLength(30)
  })

  it('still dashes a very small outline, and draws nothing for one without a length', () => {
    expect(outside(polygon([0, 0], [9, 0], [9, 9], [0, 9]))).toHaveLength(4)
    expect(tickedDashes(polygon([5, 5], [5, 5]), 36, 10, 12)).toEqual({ dashes: [], steps: [] })
  })

  it('leaves out one that would reach into another Shape', () => {
    const beside = polygon([75, 0], [145, 0], [145, 70], [75, 70])
    const ticks = outside(SQUARE, [beside])
    expect(ticks.length).toBeGreaterThan(8)
    for (const [, tip] of ticks) for (const shape of [SQUARE, beside]) expect(pointInPolygon(tip, shape)).toBe(false)
    expect(ticks.some(([, tip]) => tip.x > 70)).toBe(false)
    expect(ticks.some(([, tip]) => tip.x < 0)).toBe(true)
  })
})

describe('segmentsIn', () => {
  it('keeps the segments that may show in a rectangle', () => {
    const inView: [Point, Point] = [{ x: -5, y: 5 }, { x: 15, y: 5 }]
    const beyond: [Point, Point] = [{ x: 20, y: 5 }, { x: 30, y: 5 }]
    expect(segmentsIn([inView, beyond], { x: 0, y: 0, width: 10, height: 10 })).toEqual([inView])
  })
})

describe('lineFrom', () => {
  it('starts a line where it first leaves the circle round its start, however many of its points are inside', () => {
    expect(lineFrom(polygon([0, 0], [100, 0], [100, 100]), 30)).toEqual(polygon([30, 0], [100, 0], [100, 100]))
    expect(lineFrom(polygon([0, 0], [20, 0], [20, 100]), 25)).toEqual(polygon([20, 15], [20, 100]))
  })

  it('leaves nothing of a line that stays inside', () => {
    expect(lineFrom(polygon([0, 0], [20, 0]), 30)).toEqual([])
    expect(lineFrom(polygon([0, 0], [0, 0]), 30)).toEqual([])
  })
})

describe('arrowhead', () => {
  it('points along the last stretch, with its tip short of the end and the line stopping at its back', () => {
    const { line, corners } = arrowhead(polygon([0, 0], [100, 0], [100, 100]), 30, 16)!
    expect(corners[0].x).toBeCloseTo(100)
    expect(corners[0].y).toBeCloseTo(70)
    // Its back corners are level, either side of the line.
    expect(corners[1].y).toBeCloseTo(54)
    expect(corners[2].y).toBeCloseTo(54)
    expect(corners[1].x + corners[2].x).toBeCloseTo(200)
    expect(line).toHaveLength(3)
    expect(line[2].x).toBeCloseTo(100)
    expect(line[2].y).toBeCloseTo(54)
  })

  it('stays on a last stretch shorter than the Token is wide', () => {
    const { line, corners } = arrowhead(polygon([0, 0], [0, 100], [70, 100]), 120, 16)!
    expect(corners[0]).toEqual({ x: 16, y: 100 })
    expect(line).toEqual(polygon([0, 0], [0, 100], [0, 100]))
    const tiny = arrowhead(polygon([0, 0], [0, 100], [5, 100]), 120, 16)!
    expect(tiny.corners[0]).toEqual({ x: 5, y: 100 })
    expect(tiny.line[2]).toEqual({ x: 0, y: 100 })
  })

  it('is nothing on a Path that goes nowhere', () => {
    expect(arrowhead(polygon([5, 5]), 10, 16)).toBeNull()
    expect(arrowhead(polygon([5, 5], [5, 5]), 10, 16)).toBeNull()
  })
})

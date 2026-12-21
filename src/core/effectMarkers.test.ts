// Growing in: a newly placed Effect Marker reaches its full size from its origin in 1 s (#285).
import { describe, expect, it } from 'vitest'
import { effectMarkerView, growthOf, grownMarker } from './effectMarkers'
import type { EffectKind } from './types'

/** A 20 ft marker (10 ft wide if a line) at (100, 100) pointing right, at 50 px per Square: 200 px, and 100 px wide. */
const placed = (kind: EffectKind, rotation = 0) =>
  effectMarkerView({ id: 'm', kind, origin: { x: 100, y: 100 }, sizeFt: 20, widthFt: 10, rotation, colour: '#ff0000', label: '', hiddenFromPlayers: false }, 50)

const outline = (kind: EffectKind, u: number, rotation = 0) => grownMarker(placed(kind, rotation), u).outline.map((p) => [Math.round(p.x), Math.round(p.y)])

describe('the outline of an Effect Marker growing in', () => {
  it('a sphere grows from its centre', () => {
    expect([0, 0.5, 1].map((u) => grownMarker(placed('sphere'), u))).toMatchObject([
      { radiusPx: 0, origin: { x: 100, y: 100 } },
      { radiusPx: 100, origin: { x: 100, y: 100 } },
      { radiusPx: 200, origin: { x: 100, y: 100 } },
    ])
  })

  it('a cube grows from its middle, not from the face its Origin is on', () => {
    expect(outline('cube', 0)).toEqual([[200, 100], [200, 100], [200, 100], [200, 100]])
    expect(outline('cube', 0.5)).toEqual([[150, 50], [250, 50], [250, 150], [150, 150]])
    expect(outline('cube', 1)).toEqual([[100, 0], [300, 0], [300, 200], [100, 200]])
  })

  it('a line lengthens from its Origin at full width', () => {
    expect(outline('line', 0)).toEqual([[100, 50], [100, 50], [100, 150], [100, 150]])
    expect(outline('line', 0.5)).toEqual([[100, 50], [200, 50], [200, 150], [100, 150]])
    expect(outline('line', 1)).toEqual([[100, 50], [300, 50], [300, 150], [100, 150]])
    // Pointing down, its width is still the 100 px across.
    expect(outline('line', 0.5, 90)).toEqual([[150, 100], [150, 200], [50, 200], [50, 100]])
  })

  it('a cone lengthens, and so widens, from its tip', () => {
    expect(outline('cone', 0)).toEqual([[100, 100], [100, 100], [100, 100]])
    expect(outline('cone', 0.5)).toEqual([[100, 100], [200, 50], [200, 150]])
    expect(outline('cone', 1)).toEqual([[100, 100], [300, 0], [300, 200]])
  })
})

describe('how far an Effect Marker has grown', () => {
  it('is full size 1 s after it was placed, fast at first', () => {
    expect(growthOf({ placedAt: 5000 }, 5000)).toBe(0)
    expect(growthOf({ placedAt: 5000 }, 5500)).toBeCloseTo(0.875)
    expect(growthOf({ placedAt: 5000 }, 6000)).toBe(1)
    expect(growthOf({ placedAt: 5000 }, 60_000)).toBe(1)
  })

  it('is always full size for a marker not placed since the Project was opened', () => {
    expect(growthOf({}, 5000)).toBe(1)
  })
})

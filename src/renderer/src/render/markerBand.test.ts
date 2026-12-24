import { describe, expect, it } from 'vitest'
import { effectMarkerView, grownMarker } from '../../../core/effectMarkers'
import type { EffectKind } from '../../../core/types'
import { textureOf } from '../../../core/markerTexture'
import { liveBandSquares, markerBand, outwardBand } from './markerBand'

describe('which Marker Texture an Effect Marker gets', () => {
  const textures = { spells: new Map([['my-fireball', 'own']]), damageTypes: new Map([['fire' as const, 'flames']]) }

  it("is its Spell's own, else its damage type's, else none", () => {
    expect(textureOf({ spellId: 'my-fireball', damageType: 'fire' }, textures)).toBe('own')
    expect(textureOf({ spellId: 'srd:fireball', damageType: 'fire' }, textures)).toBe('flames')
    expect(textureOf({ damageType: 'fire' }, textures)).toBe('flames')
    expect(textureOf({ damageType: 'thunder' }, textures)).toBeNull()
    expect(textureOf({}, textures)).toBeNull()
  })
})

describe('the band a Marker Texture is drawn on', () => {
  /** A 20 ft marker at (0, 0) pointing right, at 50 px per Square: 200 px. */
  const marker = (kind: EffectKind) =>
    effectMarkerView({ id: 'm', kind, origin: { x: 0, y: 0 }, sizeFt: 20, widthFt: 10, rotation: 0, colour: '#ff0000', label: '', hiddenFromPlayers: false }, 50)
  const points = (values: number[]) => Array.from({ length: values.length / 2 }, (_, i) => [values[i * 2], values[i * 2 + 1]])
  const round = (n: number) => Math.round(n * 1000) / 1000 + 0

  it('straddles the outline of a cube, with mitred corners', () => {
    // The cube covers (0, -100) to (200, 100); a 20 px band reaches 10 px to each side.
    const { positions } = markerBand(marker('cube'), 20, 8)!
    const corners = new Set(points(positions).map(([x, y]) => `${round(x)},${round(y)}`))
    expect(corners).toEqual(new Set(['-10,-110', '10,-90', '210,-110', '190,-90', '210,110', '190,90', '-10,110', '10,90']))
  })

  it('stays within its width of the circle of a sphere', () => {
    const { positions } = markerBand(marker('sphere'), 20, 8)!
    const distances = points(positions).map(([x, y]) => Math.hypot(x, y))
    expect(Math.min(...distances)).toBeGreaterThan(189)
    expect(Math.max(...distances)).toBeLessThan(211)
  })

  it('tiles the texture along the outline by distance, a whole number of times so it closes without a seam', () => {
    // 800 px around, in tiles of 20 × 8 = 160 px: 5 of them, 1.25 to a side, measured on the outline itself.
    const { uvs } = markerBand(marker('cube'), 20, 8)!
    const along = points(uvs).map(([u]) => u)
    const side = (i: number) => along.slice(i * 4, i * 4 + 4)
    const middle = (i: number) => side(i).reduce((a, b) => a + b, 0) / 4
    expect([0, 1, 2, 3].map(middle)).toEqual([0.625, 1.875, 3.125, 4.375])
    // The outer edge runs past the corner and the inner one stops short of it by the same 10 px, so nothing is skewed.
    expect(Math.min(...side(1))).toBeCloseTo(1.25 - 10 / 160)
    expect(Math.max(...side(1))).toBeCloseTo(2.5 + 10 / 160)
  })

  it('is never less than one whole tile', () => {
    const { uvs } = markerBand(marker('cube'), 20, 1000)!
    const along = points(uvs).map(([u]) => u)
    expect(Math.max(...along)).toBeCloseTo(1, 1)
  })

  it('is nothing for a marker that has not started to grow', () => {
    expect(markerBand({ ...marker('sphere'), radiusPx: 0 }, 20, 8)).toBeNull()
  })
})

describe('the band a live Marker Texture is drawn on, from the true boundary outward', () => {
  const at = { x: 40, y: -30 }
  const marker = (kind: EffectKind, sizeFt = 20, widthFt = 10) =>
    effectMarkerView({ id: 'm', kind, origin: at, sizeFt, widthFt, rotation: 25, colour: '#ff0000', label: '', hiddenFromPlayers: false }, 50)
  type View = ReturnType<typeof marker>
  const vertices = ({ positions, uvs }: { positions: number[]; uvs: number[] }) =>
    Array.from({ length: positions.length / 2 }, (_, i) => ({ x: positions[i * 2], y: positions[i * 2 + 1], u: uvs[i * 2], v: uvs[i * 2 + 1] }))
  const sides = ({ outline }: View) => outline.map((a, i) => ({ a, b: outline[(i + 1) % outline.length] }))
  /** How far a point is from the edge of the marker's area, whichever side it is on. */
  const fromBoundary = (view: View, p: { x: number; y: number }) => {
    if (view.kind === 'sphere') return Math.abs(Math.hypot(p.x - at.x, p.y - at.y) - view.radiusPx!)
    return Math.min(
      ...sides(view).map(({ a, b }) => {
        const [dx, dy] = [b.x - a.x, b.y - a.y]
        const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)))
        return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy)
      }),
    )
  }
  /** Whether a point is in the marker's area; its outlines are convex and run clockwise on screen. */
  const inside = (view: View, p: { x: number; y: number }) =>
    view.kind === 'sphere' ? Math.hypot(p.x - at.x, p.y - at.y) < view.radiusPx! : sides(view).every(({ a, b }) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 0)

  for (const kind of ['sphere', 'cube', 'cone', 'line'] as const) {
    it(`has its inner edge on the boundary of a ${kind} and its outer edge its width outside, corners included`, () => {
      const view = marker(kind)
      const all = vertices(outwardBand(view, 40, 8)!)
      const inner = all.filter((p) => p.v === 1)
      const outer = all.filter((p) => p.v === 0)
      expect(inner.length + outer.length).toBe(all.length)
      for (const p of inner) expect(fromBoundary(view, p)).toBeCloseTo(0, 6)
      for (const p of outer) {
        expect(fromBoundary(view, p)).toBeCloseTo(40, 6)
        expect(inside(view, p)).toBe(false)
      }
      // Each corner of the area is a corner of the band's inner edge, and the band is round there on the outside.
      for (const corner of view.outline) {
        const to = (points: typeof all) => points.map((p) => Math.hypot(p.x - corner.x, p.y - corner.y))
        expect(Math.min(...to(inner))).toBeCloseTo(0, 6)
        expect(to(outer).filter((d) => Math.abs(d - 40) < 1e-6).length).toBeGreaterThan(20)
      }
    })

    it(`runs its texture round a ${kind} without a jump, a whole number of tiles`, () => {
      const outer = vertices(outwardBand(marker(kind), 40, 8)!).filter((p) => p.v === 0)
      const tiles = Math.max(...outer.map((p) => p.u))
      expect(tiles).toBeGreaterThan(0.5)
      expect(tiles).toBeCloseTo(Math.round(tiles), 9)
      // Where two pieces of the band meet, on the outside, they are at the same place in the texture.
      const met = new Map<string, number[]>()
      for (const { x, y, u } of outer) {
        const key = `${Math.round(x * 100)},${Math.round(y * 100)}`
        met.set(key, [...(met.get(key) ?? []), u])
      }
      for (const us of met.values()) {
        expect(us.length).toBe(2)
        const jump = Math.abs(us[0] - us[1])
        expect(Math.min(jump, Math.abs(jump - tiles))).toBeLessThan(1e-9)
      }
    })
  }

  it('is nothing for a marker that has not started to grow', () => {
    expect(outwardBand({ ...marker('sphere'), radiusPx: 0 }, 40, 8)).toBeNull()
    expect(outwardBand(grownMarker(marker('cone'), 0), 40, 8)).toBeNull()
  })

  it('is 0.8 Square wide, and narrower on a marker less than 10 ft across, also while it grows', () => {
    expect(liveBandSquares(marker('sphere', 20))).toBe(0.8)
    expect(liveBandSquares(marker('cube', 10))).toBe(0.8)
    expect(liveBandSquares(marker('sphere', 5))).toBe(0.8)
    expect(liveBandSquares(marker('line', 100, 5))).toBe(0.4)
    expect(liveBandSquares(marker('cube', 5))).toBe(0.4)
    expect(liveBandSquares(marker('cone', 5))).toBe(0.4)
    expect(liveBandSquares(grownMarker(marker('cube', 20), 0.1))).toBe(0.8)
  })
})

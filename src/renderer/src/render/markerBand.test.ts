import { describe, expect, it } from 'vitest'
import { effectMarkerView } from '../../../core/effectMarkers'
import type { EffectKind } from '../../../core/types'
import { textureOf } from '../../../core/markerTexture'
import { markerBand } from './markerBand'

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

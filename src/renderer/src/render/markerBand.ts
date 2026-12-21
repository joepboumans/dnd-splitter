// The band along an Effect Marker's outline that its Marker Texture is drawn on (#285): pure geometry, no Pixi, so it
// can be unit-tested.
import type { DamageType } from '../../../core/areaEffects'
import type { EffectMarkerView, Point } from '../../../core/types'

/** The Marker Textures there are, of whatever kind `T` a caller keeps them as. */
export interface MarkerTextures<T> {
  spells: ReadonlyMap<string, T>
  damageTypes: ReadonlyMap<DamageType, T>
}

/** An Effect Marker's Marker Texture: its Spell's own, else its damage type's, else null for a plain line. */
export function textureOf<T>({ spellId, damageType }: Pick<EffectMarkerView, 'spellId' | 'damageType'>, { spells, damageTypes }: MarkerTextures<T>): T | null {
  return (spellId && spells.get(spellId)) || (damageType && damageTypes.get(damageType)) || null
}

/** How many straight pieces a sphere's circle is drawn in. */
const CIRCLE_POINTS = 96

export interface Band {
  positions: number[]
  uvs: number[]
  indices: number[]
}

/**
 * A strip `width` wide along the middle of a marker's outline, with the texture's u running along it (1 per tile, which
 * is `aspect` times as long as the strip is wide, or a little more or less so a whole number fits) and v across it, 0 on
 * the outside. Null while the marker has no size yet.
 */
export function markerBand(marker: EffectMarkerView, width: number, aspect: number): Band | null {
  // Every outline runs clockwise on screen (see `effectOutline`), so its outside is always on the same hand.
  const points = marker.kind === 'sphere' ? circle(marker.origin, marker.radiusPx ?? 0) : marker.outline
  const edges = points.map((from, i) => {
    const to = points[(i + 1) % points.length]
    const length = Math.hypot(to.x - from.x, to.y - from.y)
    return { from, length, x: (to.x - from.x) / length, y: (to.y - from.y) / length }
  })
  if (edges.some((e) => !(e.length > 1e-6))) return null
  const total = edges.reduce((sum, e) => sum + e.length, 0)
  const perPx = Math.max(1, Math.round(total / (width * aspect))) / total
  const half = width / 2
  // How far past the corner between two edges the outside of the band meets, and short of it the inside does.
  const mitres = edges.map((e, i) => {
    const before = edges.at(i - 1)!
    return (half * (before.x * e.y - before.y * e.x)) / (1 + before.x * e.x + before.y * e.y)
  })
  const band: Band = { positions: [], uvs: [], indices: [] }
  let along = 0
  edges.forEach((e, i) => {
    const start = mitres[i]
    const end = mitres[(i + 1) % mitres.length]
    const add = (at: number, across: 1 | -1) => {
      band.positions.push(e.from.x + e.x * at + e.y * half * across, e.from.y + e.y * at - e.x * half * across)
      band.uvs.push((along + at) * perPx, (1 - across) / 2)
    }
    add(-start, 1)
    add(start, -1)
    add(e.length + end, 1)
    add(e.length - end, -1)
    band.indices.push(...[0, 1, 2, 2, 1, 3].map((n) => i * 4 + n))
    along += e.length
  })
  return band
}

function circle({ x, y }: Point, radius: number): Point[] {
  return Array.from({ length: CIRCLE_POINTS }, (_, i) => {
    const angle = (i / CIRCLE_POINTS) * 2 * Math.PI
    return { x: x + Math.cos(angle) * radius, y: y + Math.sin(angle) * radius }
  })
}

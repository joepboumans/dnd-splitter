// The Fog Edge (ADR-0033): how the Fog ends along Areas and Clearings, per Map.
import type { FogEdge, FogEdgeStyle } from './types'

export const FOG_EDGE_STYLES: FogEdgeStyle[] = ['plain', 'ragged', 'curling', 'tendrils']

/** What a Map without a Fog Edge of its own has: as narrow as before Fog Edges. */
export const DEFAULT_FOG_EDGE: Readonly<FogEdge> = { style: 'plain', softness: 0.03, reach: 0.3, speed: 1, density: 1 }

/** Softness and reach in Squares, speed as a multiple. */
export const FOG_EDGE_RANGES = {
  softness: { min: 0, max: 0.5 },
  reach: { min: 0, max: 0.5 },
  speed: { min: 0, max: 3 },
  density: { min: 0.1, max: 3 },
} as const

export type FogEdgeNumber = keyof typeof FOG_EDGE_RANGES
const NUMBERS = Object.keys(FOG_EDGE_RANGES) as FogEdgeNumber[]

/** The softness that switching away from Plain starts at, while Plain's is still the default. */
const SOFTNESS_AFTER_PLAIN = 0.2

/** Which numbers a style uses; the others are kept for when the style is switched back. */
export function fogEdgeNumbersOf(style: FogEdgeStyle): FogEdgeNumber[] {
  if (style === 'plain') return ['softness']
  if (style === 'ragged') return ['softness', 'reach']
  return style === 'curling' ? ['softness', 'reach', 'speed'] : NUMBERS
}

/** A Fog Edge with some fields changed by the DM: numbers are kept in range, and a new style brings its own reach. */
export function changedFogEdge(edge: FogEdge, changes: Partial<FogEdge>): FogEdge {
  const next = { ...edge }
  const { style } = changes
  if (style !== undefined && style !== edge.style) {
    if (!FOG_EDGE_STYLES.includes(style)) throw new Error('Not a Fog Edge style')
    next.style = style
    if (style !== 'plain') next.reach = style === 'tendrils' ? 0.5 : 0.3
    if (edge.style === 'plain' && edge.softness === DEFAULT_FOG_EDGE.softness) next.softness = SOFTNESS_AFTER_PLAIN
  }
  for (const key of NUMBERS) {
    const value = changes[key]
    if (value === undefined) continue
    if (!Number.isFinite(value)) throw new Error('A Fog Edge needs finite numbers')
    const { min, max } = FOG_EDGE_RANGES[key]
    next[key] = Math.min(max, Math.max(min, value))
  }
  return next
}

// The Fog Edge (ADR-0035): how the Fog ends along Areas and Clearings, per Map.
import type { FogEdge, FogEdgeStyle } from './types'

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

/** Per style which numbers it uses (the others are kept for when the style is switched back) and the reach it starts at. */
const STYLES: Record<FogEdgeStyle, { numbers: FogEdgeNumber[]; reach?: number }> = {
  plain: { numbers: ['softness'] },
  ragged: { numbers: ['softness', 'reach'], reach: 0.3 },
  curling: { numbers: ['softness', 'reach', 'speed'], reach: 0.3 },
  tendrils: { numbers: NUMBERS, reach: 0.5 },
}

/** In this order the Fog Edge's shader numbers them: see fogEdge.ts in render. */
export const FOG_EDGE_STYLES = Object.keys(STYLES) as FogEdgeStyle[]

export const fogEdgeNumbersOf = (style: FogEdgeStyle): FogEdgeNumber[] => STYLES[style].numbers

/** A Fog Edge with some fields changed by the DM: numbers are kept in range, and a new style brings its own reach. */
export function changedFogEdge(edge: FogEdge, changes: Partial<FogEdge>): FogEdge {
  const next = { ...edge }
  const { style } = changes
  if (style !== undefined && style !== edge.style) {
    if (!FOG_EDGE_STYLES.includes(style)) throw new Error('Not a Fog Edge style')
    next.style = style
    next.reach = STYLES[style].reach ?? next.reach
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

/** A Fog Edge as read from a Project file, which may hold anything: what is no Fog Edge gets the defaults. */
export function storedFogEdge(stored: unknown): FogEdge {
  const { style, ...rest } = Object(stored) as Partial<FogEdge>
  const base = changedFogEdge(DEFAULT_FOG_EDGE, style && FOG_EDGE_STYLES.includes(style) ? { style, softness: DEFAULT_FOG_EDGE.softness } : {})
  return changedFogEdge(base, Object.fromEntries(Object.entries(rest).filter(([, value]) => Number.isFinite(value))))
}

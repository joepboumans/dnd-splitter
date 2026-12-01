// The Ping's ripples over time: pure numbers in Map px, so they can be tested without Pixi. `PingLayer` draws them.
import { PING_MS } from '../../../core/ping'

const RINGS = 3
/** How far into the Ping each ring starts after the one before, as a share of a ring's run. */
const RING_STAGGER = 0.22
/** How many ring runs fit in a Ping: the last ring is spent a little before the Ping ends. */
const RING_SPEED = 1.6

export interface PingRing {
  radius: number
  alpha: number
  width: number
}

/**
 * The rings of a Ping `elapsedMs` after it started, around a target of `radius` Map pixels: each grows from the
 * target's radius to four times it, thinning and fading, one after another; none once the Ping is over.
 */
export function pingRings(elapsedMs: number, radius: number): PingRing[] {
  if (elapsedMs < 0 || elapsedMs >= PING_MS) return []
  const k = elapsedMs / PING_MS
  const rings: PingRing[] = []
  for (let i = 0; i < RINGS; i++) {
    const q = k * RING_SPEED - i * RING_STAGGER
    if (q < 0 || q >= 1) continue
    rings.push({ radius: radius * (1 + 3 * q), alpha: (1 - q) * 0.95, width: (radius * (5 * (1 - q) + 1.5)) / 20 })
  }
  return rings
}

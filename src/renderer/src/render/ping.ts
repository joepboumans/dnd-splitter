// Ping (look A, Ripples): three gold rings spread from a Token or a Map point, then fade. Drawn in Map pixels.
import { Container, Graphics, Text } from 'pixi.js'
import { PING_MS } from '../../../core/ping'
import type { Point } from '../../../core/types'

/** Brighter and more orange than the turn highlight's #ffc83d, so a Ping on the active Token stands out from it. */
export const PING_GOLD = 0xff9d1a
/** A Ping players cannot see, on the DM Screen only. */
const PING_GREY = 0xcfcfcf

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

/** A Ping to draw: where its target is now, the target's radius, and whether players cannot see it (DM Screen only). */
export interface DrawnPing {
  id: string
  centre: Point
  radius: number
  startedAt: number
  hidden?: boolean
}

const CAPTION = "players can't see this"

/**
 * Draws Pings at `now` (wall-clock ms). A hidden one is grey with dashed rings and a caption. Call `draw` every frame
 * while `running` says some Ping is not over. Captions are turned by `turnLabels`, like the Token Labels.
 */
export class PingLayer {
  readonly view = new Container()
  private readonly rings = new Graphics()
  private readonly captions = new Container()
  private pings: DrawnPing[] = []
  private labelRotation = 0

  constructor() {
    this.view.label = 'pings'
    this.view.addChild(this.rings, this.captions)
  }

  /** Whether some Ping is still running at `now`. */
  running(now: number): boolean {
    return this.pings.some((p) => now - p.startedAt < PING_MS)
  }

  draw(pings: DrawnPing[], now: number) {
    this.pings = pings
    this.rings.clear()
    for (const child of this.captions.removeChildren()) child.destroy()
    for (const ping of pings) {
      const elapsed = now - ping.startedAt
      const colour = ping.hidden ? PING_GREY : PING_GOLD
      for (const ring of pingRings(elapsed, ping.radius)) {
        if (ping.hidden) dashedCircle(this.rings, ping.centre, ring.radius, ring.width * 3)
        else this.rings.circle(ping.centre.x, ping.centre.y, ring.radius)
        this.rings.stroke({ color: colour, alpha: ring.alpha, width: ring.width })
      }
      if (elapsed < 0 || elapsed >= PING_MS) continue
      const fade = 1 - elapsed / PING_MS
      // The steady ring round the target, fading over the whole Ping.
      if (ping.hidden) dashedCircle(this.rings, ping.centre, ping.radius * 1.2, ping.radius * 0.45)
      else this.rings.circle(ping.centre.x, ping.centre.y, ping.radius * 1.2)
      this.rings.stroke({ color: colour, alpha: fade, width: ping.radius * 0.15 })
      if (ping.hidden) this.captions.addChild(caption(ping, fade, this.labelRotation))
    }
  }

  /** Sets the captions' rotation (radians), as `TokenLayer.turnLabels` does for Token Labels, so they read upright. */
  turnLabels(labelRotation: number) {
    this.labelRotation = labelRotation
    for (const text of this.captions.children) text.rotation = labelRotation
  }
}

function caption(ping: DrawnPing, alpha: number, rotation: number): Text {
  const text = new Text({
    text: CAPTION,
    style: { fontFamily: 'system-ui, sans-serif', fontWeight: '600', fontSize: Math.max(10, ping.radius * 0.6), fill: 0xffffff, stroke: { color: 0x000000, width: 3, alpha: 0.8 } },
  })
  text.label = 'ping-caption'
  text.anchor.set(0.5, 0)
  text.position.set(ping.centre.x, ping.centre.y + ping.radius * 2.1)
  text.rotation = rotation
  text.alpha = alpha
  return text
}

/** A dashed circle as separate arcs, to stroke after. */
function dashedCircle(g: Graphics, c: Point, radius: number, dash: number) {
  const steps = Math.max(8, Math.round((2 * Math.PI * radius) / (dash * 2)))
  const step = (2 * Math.PI) / steps
  for (let i = 0; i < steps; i++) {
    const a = i * step
    g.moveTo(c.x + radius * Math.cos(a), c.y + radius * Math.sin(a))
    g.arc(c.x, c.y, radius, a, a + step / 2)
  }
}

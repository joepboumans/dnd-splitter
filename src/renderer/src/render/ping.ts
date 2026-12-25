// Ping (look A, Ripples): three rings in the Theme's colour spread from a Token or a Map point, then fade. Drawn in Map pixels.
import { Container, Graphics, Text, type StrokeStyle } from 'pixi.js'
import { PING_MS } from '../../../core/ping'
import type { Point } from '../../../core/types'
import { INK, INK_ALPHA } from './edgedLine'
import { mapColour } from './mapColours'
import { MAP_FONT } from './mapFonts'
import { pingRings, type PingRing } from './pingRings'

/** A Ping players cannot see, on the DM View only. */
const PING_GREY = 0xcfcfcf

/** A Ping to draw: where its target is now, the target's radius, and whether players cannot see it (DM View only). */
export interface DrawnPing {
  id: string
  centre: Point
  radius: number
  startedAt: number
  hidden?: boolean
}

const CAPTION = "players can't see this"

/**
 * Draws Pings at `now` (wall-clock ms), each ring with a dark edge. A hidden one is grey with dashed rings and a caption. Call `draw` every frame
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
      const colour = ping.hidden ? PING_GREY : mapColour('map-ping')
      for (const ring of pingRings(elapsed, ping.radius)) this.ring(ping, colour, ring, ring.width * 3)
      if (elapsed < 0 || elapsed >= PING_MS) continue
      const fade = 1 - elapsed / PING_MS
      // The steady ring round the target, fading over the whole Ping.
      this.ring(ping, colour, { radius: ping.radius * 1.2, alpha: fade, width: ping.radius * 0.15 }, ping.radius * 0.45)
      if (ping.hidden) this.captions.addChild(caption(ping, fade, this.labelRotation))
    }
  }

  /**
   * One ring round a Ping's target, in dashes `dash` long for a hidden one. Its dark edge is two rings beside it rather
   * than one under it (as `strokeEdged` draws), which would show through and dull the colour as the ring fades.
   */
  private ring({ centre, hidden }: DrawnPing, colour: string | number, { radius, alpha, width }: PingRing, dash: number) {
    const edge = width * 0.25
    const beside = (width + edge) / 2
    const steps = dashCount(radius, dash)
    const stroke = (r: number, style: StrokeStyle) => {
      if (hidden) dashedCircle(this.rings, centre, r, steps)
      else this.rings.circle(centre.x, centre.y, r)
      this.rings.stroke(style)
    }
    for (const r of [radius - beside, radius + beside]) stroke(r, { color: INK, alpha: alpha * INK_ALPHA, width: edge })
    stroke(radius, { color: colour, alpha, width })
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
    style: { fontFamily: MAP_FONT, fontWeight: '600', fontSize: Math.max(10, ping.radius * 0.6), fill: 0xffffff, stroke: { color: 0x000000, width: 3, alpha: 0.8 } },
  })
  text.label = 'ping-caption'
  text.anchor.set(0.5, 0)
  text.position.set(ping.centre.x, ping.centre.y + ping.radius * 2.1)
  text.rotation = rotation
  text.alpha = alpha
  return text
}

/** How many dashes about `dash` long, with gaps as long, go round a circle. */
const dashCount = (radius: number, dash: number) => Math.max(8, Math.round((2 * Math.PI * radius) / (dash * 2)))

/** A dashed circle as separate arcs, to stroke after. */
function dashedCircle(g: Graphics, c: Point, radius: number, steps: number) {
  const step = (2 * Math.PI) / steps
  for (let i = 0; i < steps; i++) {
    const a = i * step
    g.moveTo(c.x + radius * Math.cos(a), c.y + radius * Math.sin(a))
    g.arc(c.x, c.y, radius, a, a + step / 2)
  }
}

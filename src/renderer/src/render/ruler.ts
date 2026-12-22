import { Container, Graphics } from 'pixi.js'
import { rulerBars } from '../../../core/ruler'
import type { Point, RulerView } from '../../../core/types'
import { lookId } from './mapLook'
import { mapLabel } from './markers'

/** Sizes in Squares, so the Ruler grows with the Map as Effect Markers do. */
const LINE = 0.07
const BAR = 0.4
const LABEL = 0.5

/** Draws the Ruler in Map pixels, the same on both screens: a white line with bars across it, and its distance beside the middle. */
export class RulerLayer {
  readonly view = new Container()
  /** Where a button by the distance goes: the side of its text away from the line, and which side that is; null without a Ruler. */
  besideLabel: { at: Point; side: 'left' | 'right' } | null = null
  private drawnKey = ''

  draw(ruler: RulerView | null, pixelsPerSquare: number) {
    const key = JSON.stringify([ruler, pixelsPerSquare, lookId(), document.fonts.size])
    if (key === this.drawnKey) return
    this.drawnKey = key
    for (const child of this.view.removeChildren()) child.destroy()
    this.besideLabel = null
    if (!ruler) return
    const { a, b, feet } = ruler
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    if (length === 0) return
    // Across the line, on the side the distance goes: above it, or right of an upright one.
    let across = { x: (b.y - a.y) / length, y: (a.x - b.x) / length }
    if (across.y > 0 || (across.y === 0 && across.x < 0)) across = { x: -across.x, y: -across.y }

    const g = new Graphics()
    const bar = (BAR / 2) * pixelsPerSquare
    const lines = () => {
      g.beginPath().moveTo(a.x, a.y).lineTo(b.x, b.y)
      for (const u of rulerBars(feet)) {
        const p = { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u }
        g.moveTo(p.x - across.x * bar, p.y - across.y * bar).lineTo(p.x + across.x * bar, p.y + across.y * bar)
      }
      return g
    }
    // The soft dark edge: strokes on top of each other, so it is strongest at the white, which shows it on a light Map.
    for (const edge of [0.12, 0.08, 0.04]) lines().stroke({ color: 0x000000, alpha: 0.3, width: (LINE + edge) * pixelsPerSquare, cap: 'round' })
    lines().stroke({ color: 0xffffff, width: LINE * pixelsPerSquare, cap: 'round' })

    // Off-Grid always with its decimal, so the text does not change width at whole feet during a drag.
    const text = mapLabel(`${a.offGrid || b.offGrid ? feet.toFixed(1) : feet} ft`, LABEL * pixelsPerSquare)
    // Far enough that no corner of the text reaches the bars.
    const away = bar + 0.12 * pixelsPerSquare + (Math.abs(across.x) * text.width + Math.abs(across.y) * text.height) / 2
    text.position.set((a.x + b.x) / 2 + across.x * away, (a.y + b.y) / 2 + across.y * away)
    const side = across.x < 0 ? 'left' : 'right'
    this.besideLabel = { at: { x: text.x + ((side === 'left' ? -1 : 1) * text.width) / 2, y: text.y }, side }
    this.view.addChild(g, text)
  }
}

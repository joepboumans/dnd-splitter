import { Container, Graphics, Text } from 'pixi.js'
import type { EffectMarkerView } from '../../../core/types'

/** Draws Effect Markers in Map pixels: translucent fill, solid edge, a clear Origin dot and an optional label. */
export function drawMarkers(layer: Container, markers: EffectMarkerView[], pixelsPerSquare: number, opts: { selectedId?: string | null; dm?: boolean } = {}) {
  for (const child of layer.removeChildren()) child.destroy({ children: true })
  for (const marker of markers) {
    const colour = marker.colour
    const g = new Graphics()
    const faded = opts.dm && marker.hiddenFromPlayers
    if (marker.kind === 'sphere') g.circle(marker.origin.x, marker.origin.y, marker.radiusPx ?? 0)
    else g.poly(marker.outline.flatMap((p) => [p.x, p.y]))
    g.fill({ color: colour, alpha: faded ? 0.12 : 0.3 })
    g.stroke({
      color: colour,
      width: Math.max(2, pixelsPerSquare * 0.04),
      alpha: faded ? 0.5 : 0.95,
      ...(marker.id === opts.selectedId ? { color: 0xffffff } : {}),
    })
    // Origin: a ringed dot so everyone sees where the effect is measured from.
    const r = pixelsPerSquare * 0.12
    g.circle(marker.origin.x, marker.origin.y, r).fill({ color: colour }).stroke({ color: 0xffffff, width: r * 0.45 })
    layer.addChild(g)

    if (marker.label) {
      const text = new Text({
        text: marker.label,
        style: {
          fill: 0xffffff,
          fontSize: pixelsPerSquare * 0.32,
          fontFamily: 'system-ui, sans-serif',
          fontWeight: '600',
          stroke: { color: 0x000000, width: pixelsPerSquare * 0.06 },
        },
      })
      const at = labelPosition(marker)
      text.anchor.set(0.5)
      text.position.set(at.x, at.y)
      layer.addChild(text)
    }
  }
}

function labelPosition(marker: EffectMarkerView) {
  if (marker.kind === 'sphere' || marker.outline.length === 0) return { x: marker.origin.x, y: marker.origin.y - (marker.radiusPx ?? 0) * 0.5 }
  const n = marker.outline.length
  return { x: marker.outline.reduce((s, p) => s + p.x, 0) / n, y: marker.outline.reduce((s, p) => s + p.y, 0) / n }
}

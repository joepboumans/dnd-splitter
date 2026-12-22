import { Container, Graphics, Text } from 'pixi.js'
import { growthOf, grownMarker } from '../../../core/effectMarkers'
import type { EffectMarkerView, Point } from '../../../core/types'
import { dashSegments } from './geometry'
import { markerTextureBand } from './markerTextures'

/**
 * Draws Effect Markers in Map pixels: translucent fill, solid edge, a clear Origin dot and an optional label. With
 * `animations`, one just placed is drawn as far as it has grown, and its Marker Texture, if any, replaces the edge
 * (#285). A placer has none of that, only its own neutral look (ADR-0008). Returns whether any is still growing, or its upload being read (#286), and so has to be drawn again next frame.
 */
export function drawMarkers(layer: Container, markers: EffectMarkerView[], pixelsPerSquare: number, opts: { animations: boolean; selectedId?: string | null; dm?: boolean }): boolean {
  for (const child of layer.removeChildren()) child.destroy({ children: true })
  let again = false
  for (const full of markers) {
    if (full.placer) {
      layer.addChild(placerShape(full, pixelsPerSquare))
      drawLabel(layer, full, pixelsPerSquare)
      continue
    }
    const growth = opts.animations ? growthOf(full, Date.now()) : 1
    if (growth < 1) again = true
    const marker = growth < 1 ? grownMarker(full, growth) : full
    const colour = marker.colour
    const faded = opts.dm && marker.hiddenFromPlayers
    const selected = marker.id === opts.selectedId
    const outlined = () => {
      const g = new Graphics()
      return marker.kind === 'sphere' ? g.circle(marker.origin.x, marker.origin.y, marker.radiusPx ?? 0) : g.poly(marker.outline.flatMap((p) => [p.x, p.y]))
    }
    const texture = opts.animations ? markerTextureBand(marker, pixelsPerSquare) : null
    // A plain line until an upload is read.
    if (texture === 'loading') again = true
    const band = texture === 'loading' ? null : texture
    let g = outlined().fill({ color: colour, alpha: faded ? 0.12 : 0.3 })
    layer.addChild(g)
    if (band) {
      band.alpha = faded ? 0.5 : 1
      g = outlined()
      layer.addChild(band, g)
    }
    // The selected one keeps its white line, over the texture.
    if (!band || selected) g.stroke({ color: selected ? 0xffffff : colour, width: Math.max(2, pixelsPerSquare * 0.04), alpha: faded ? 0.5 : 0.95 })
    // Origin: a ringed dot so everyone sees where the effect is measured from.
    const r = pixelsPerSquare * 0.12
    g.beginPath().circle(marker.origin.x, marker.origin.y, r).fill({ color: colour }).stroke({ color: 0xffffff, width: r * 0.45 })
    drawLabel(layer, marker, pixelsPerSquare)
  }
  return again
}

/** A placer: a dashed white outline on a dark one, so it reads on light Maps too, a faint white fill and a white Origin dot. */
function placerShape(marker: EffectMarkerView, pixelsPerSquare: number): Graphics {
  const { origin, radiusPx = 0 } = marker
  const outline: Point[] =
    marker.kind === 'sphere'
      ? Array.from({ length: 128 }, (_, i) => ({ x: origin.x + Math.cos((i / 64) * Math.PI) * radiusPx, y: origin.y + Math.sin((i / 64) * Math.PI) * radiusPx }))
      : marker.outline
  const width = Math.max(3, pixelsPerSquare * 0.05)
  const g = new Graphics()
  g.poly(outline.flatMap((p) => [p.x, p.y])).fill({ color: 0xffffff, alpha: 0.15 }).stroke({ color: 0x000000, width: width * 2, alpha: 0.65 })
  g.beginPath()
  for (const [a, b] of dashSegments(outline, pixelsPerSquare * 0.3, pixelsPerSquare * 0.2)) g.moveTo(a.x, a.y).lineTo(b.x, b.y)
  g.stroke({ color: 0xffffff, width })
  const r = pixelsPerSquare * 0.12
  return g.beginPath().circle(origin.x, origin.y, r).fill({ color: 0xffffff }).stroke({ color: 0x000000, width: r * 0.45, alpha: 0.65 })
}

function drawLabel(layer: Container, marker: EffectMarkerView, pixelsPerSquare: number) {
  if (!marker.label) return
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

function labelPosition(marker: EffectMarkerView) {
  if (marker.kind === 'sphere' || marker.outline.length === 0) return { x: marker.origin.x, y: marker.origin.y - (marker.radiusPx ?? 0) * 0.5 }
  const n = marker.outline.length
  return { x: marker.outline.reduce((s, p) => s + p.x, 0) / n, y: marker.outline.reduce((s, p) => s + p.y, 0) / n }
}

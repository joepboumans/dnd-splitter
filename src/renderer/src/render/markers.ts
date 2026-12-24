import { Container, Graphics, Text } from 'pixi.js'
import { growthOf, grownMarker } from '../../../core/effectMarkers'
import type { EffectMarkerView } from '../../../core/types'
import { MAP_FONT } from './mapFonts'
import { markerColour, markerTextureBand } from './markerTextures'
import { drawPlacer } from './placer'

/**
 * Draws Effect Markers in Map pixels: translucent fill, solid edge, a clear Origin dot and an optional label. With
 * `animations`, one just placed is drawn as far as it has grown, and its Marker Texture, if any, replaces the edge
 * (#285). A placer has none of that, only its own look (ADR-0008). Returns whether any is still growing, or its texture
 * not ready to be drawn (#286), and so has to be drawn again next frame. One nobody coloured is in its texture's picked colour (#453).
 */
export function drawMarkers(layer: Container, markers: EffectMarkerView[], pixelsPerSquare: number, opts: { animations: boolean; selectedId?: string | null; dm?: boolean }): boolean {
  for (const child of layer.removeChildren()) child.destroy({ children: true })
  let again = false
  for (const full of markers) {
    if (full.placer) {
      drawPlacer(layer, full, pixelsPerSquare, opts.animations)
      drawLabel(layer, full, pixelsPerSquare)
      continue
    }
    const growth = opts.animations ? growthOf(full, Date.now()) : 1
    if (growth < 1) again = true
    const marker = growth < 1 ? grownMarker(full, growth) : full
    const colour = markerColour(marker)
    const faded = opts.dm && marker.hiddenFromPlayers
    const selected = marker.id === opts.selectedId
    const outlined = () => {
      const g = new Graphics()
      return marker.kind === 'sphere' ? g.circle(marker.origin.x, marker.origin.y, marker.radiusPx ?? 0) : g.poly(marker.outline.flatMap((p) => [p.x, p.y]))
    }
    const texture = opts.animations ? markerTextureBand(marker, pixelsPerSquare) : null
    // A plain line until an upload is read, or a built-in one's shaders are compiled.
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

function drawLabel(layer: Container, marker: EffectMarkerView, pixelsPerSquare: number) {
  if (!marker.label) return
  const text = mapLabel(marker.label, pixelsPerSquare * 0.32)
  const at = labelPosition(marker)
  text.position.set(at.x, at.y)
  layer.addChild(text)
}

/** Text on the Map as Effect Marker names are written, centred on its position. */
export function mapLabel(text: string, fontSize: number): Text {
  return new Text({
    text,
    anchor: 0.5,
    style: { fill: 0xffffff, fontSize, fontFamily: MAP_FONT, fontWeight: '600', stroke: { color: 0x000000, width: fontSize * 0.1875 } },
  })
}

function labelPosition(marker: EffectMarkerView) {
  if (marker.kind === 'sphere' || marker.outline.length === 0) return { x: marker.origin.x, y: marker.origin.y - (marker.radiusPx ?? 0) * 0.5 }
  const n = marker.outline.length
  return { x: marker.outline.reduce((s, p) => s + p.x, 0) / n, y: marker.outline.reduce((s, p) => s + p.y, 0) / n }
}

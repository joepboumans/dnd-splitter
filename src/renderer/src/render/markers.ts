import { Container, Graphics, Text } from 'pixi.js'
import { growthOf, grownMarker } from '../../../core/effectMarkers'
import type { EffectMarkerView } from '../../../core/types'
import { colour as mapColour, INK, inked, labelFont, lookId, markerColour, plate, strokeInked } from './mapLook'
import { markerTextureBand } from './markerTextures'
import { drawPlacer } from './placer'

/**
 * Draws Effect Markers in Map pixels: translucent fill, solid edge, a clear Origin dot and an optional label. With
 * `animations`, one just placed is drawn as far as it has grown, and its Marker Texture, if any, replaces the edge
 * (#285). A placer has none of that, only its own look (ADR-0008). Returns whether any is still growing, or its upload
 * being read (#286), and so has to be drawn again next frame.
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
    const colour = markerColour(marker.colour)
    const forged = lookId() === 'c'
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
    let g = outlined().fill({ color: colour, alpha: (faded ? 0.12 : 0.3) * (forged ? 0.7 : 1) })
    layer.addChild(g)
    const line = Math.max(2, pixelsPerSquare * 0.04)
    if (forged && !band) {
      // Heat toward the edge: the middle stays clear so Tokens and Map read through it.
      const inner = new Graphics()
      const mask = outlined().fill(0xffffff)
      for (let w = 0.1; w <= 1.2; w += 0.1) {
        if (marker.kind === 'sphere') inner.circle(marker.origin.x, marker.origin.y, marker.radiusPx ?? 0)
        else inner.poly(marker.outline.flatMap((p) => [p.x, p.y]))
        inner.stroke({ color: colour, width: w * pixelsPerSquare, alpha: faded ? 0.02 : 0.05 })
      }
      inner.mask = mask
      layer.addChild(inner, mask)
      g = new Graphics()
      layer.addChild(g)
    }
    if (band) {
      if (inked()) layer.addChild(outlined().stroke({ color: INK, width: pixelsPerSquare * 0.3, alpha: faded ? 0.25 : 0.55 }))
      band.alpha = faded ? 0.5 : 1
      g = outlined()
      layer.addChild(band, g)
    }
    // The selected one keeps its white line, over the texture.
    if (!band || selected) {
      const again = () => (marker.kind === 'sphere' ? g.circle(marker.origin.x, marker.origin.y, marker.radiusPx ?? 0) : g.poly(marker.outline.flatMap((p) => [p.x, p.y])))
      g = new Graphics()
      layer.addChild(g)
      strokeInked(g, again, { color: selected ? (inked() ? mapColour('selection') : 0xffffff) : colour, width: line * (selected && inked() ? 1.5 : 1), alpha: faded ? 0.5 : 0.95 }, line * 0.6)
    }
    // Origin: a ringed dot so everyone sees where the effect is measured from.
    const r = pixelsPerSquare * 0.12
    if (inked()) g.beginPath().circle(marker.origin.x, marker.origin.y, r * 1.45).fill({ color: INK })
    g.beginPath().circle(marker.origin.x, marker.origin.y, r).fill({ color: colour }).stroke({ color: 0xffffff, width: r * 0.45 })
    drawLabel(layer, marker, pixelsPerSquare, colour)
  }
  return again
}

function drawLabel(layer: Container, marker: EffectMarkerView, pixelsPerSquare: number, edge: string = mapColour('placer')) {
  if (!marker.label) return
  const text = mapLabel(marker.label, pixelsPerSquare * 0.32, edge)
  const at = labelPosition(marker)
  text.position.set(at.x, at.y)
  layer.addChild(text)
}

/** Text on the Map as Effect Marker names are written, centred on its position. */
export function mapLabel(text: string, fontSize: number, edge: string | number = 0xffffff): Container {
  const forged = lookId() === 'c'
  const written = new Text({
    text,
    anchor: 0.5,
    style: { fill: 0xffffff, fontSize, fontFamily: labelFont(), fontWeight: '600', stroke: { color: inked() ? INK : 0x000000, width: forged ? 0 : fontSize * (inked() ? 0.26 : 0.1875), join: 'round' } },
  })
  return forged ? plate(written, edge, fontSize) : written
}

function labelPosition(marker: EffectMarkerView) {
  if (marker.kind === 'sphere' || marker.outline.length === 0) return { x: marker.origin.x, y: marker.origin.y - (marker.radiusPx ?? 0) * 0.5 }
  const n = marker.outline.length
  return { x: marker.outline.reduce((s, p) => s + p.x, 0) / n, y: marker.outline.reduce((s, p) => s + p.y, 0) / n }
}

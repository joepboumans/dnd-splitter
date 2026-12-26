import { CanvasSource, Container, Graphics, Text, Texture, type Mesh } from 'pixi.js'
import { growthOf, grownMarker } from '../../../core/effectMarkers'
import type { EffectMarkerView } from '../../../core/types'
import { circle, strokeEdged } from './edgedLine'
import { mapColour } from './mapColours'
import { MAP_FONT } from './mapFonts'
import { inwardFade } from './markerBand'
import { markerColour, markerTextureBand, meshOf } from './markerTextures'
import { drawPlacer } from './placer'

/**
 * Draws Effect Markers in Map pixels: a fill that fades inward (#429), solid edge, a clear Origin dot and an optional label. With
 * `animations`, one just placed is drawn as far as it has grown, and its Marker Texture, if any, replaces the edge
 * (#285). A placer has none of that, only its own look (ADR-0008). Returns whether any is still growing, or its texture
 * not ready to be drawn (#286), and so has to be drawn again next frame. One nobody coloured is in its texture's picked colour (#453).
 * The selected one's edge is in the Theme's selection colour, over its texture if it has one.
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
    const texture = opts.animations ? markerTextureBand(marker, pixelsPerSquare) : null
    // A plain line until an upload is read, or a built-in one's shaders are compiled.
    if (texture === 'loading') again = true
    const band = texture === 'loading' ? null : texture
    const fill = fadingFill(marker, pixelsPerSquare * FADE_SQUARES)
    if (fill) {
      fill.tint = colour
      fill.alpha = faded ? 0.4 : 1
      layer.addChild(fill)
    }
    if (band) {
      band.alpha = faded ? 0.5 : 1
      layer.addChild(band)
    }
    const g = new Graphics()
    layer.addChild(g)
    const outline = (over = false) => (marker.kind === 'sphere' ? circle(g, marker.origin.x, marker.origin.y, marker.radiusPx ?? 0, over) : g.poly(marker.outline.flatMap((p) => [p.x, p.y])))
    const width = Math.max(2, pixelsPerSquare * 0.04)
    // As clear on one hidden from players: its dark edge would show through a paler line.
    if (selected) strokeEdged(g, width * 0.8, { draw: outline, color: mapColour('map-selection'), width: width * 1.5 })
    else if (!band) outline().stroke({ color: colour, width, alpha: faded ? 0.5 : 0.95 })
    // Origin: a ringed dot so everyone sees where the effect is measured from.
    const r = pixelsPerSquare * 0.12
    g.beginPath().circle(marker.origin.x, marker.origin.y, r).fill({ color: colour }).stroke({ color: 0xffffff, width: r * 0.45 })
    drawLabel(layer, marker, pixelsPerSquare)
  }
  return again
}

/** How far in from a marker's edge its fill goes on fading, in Squares. */
const FADE_SQUARES = 0.6
/** How strong the fill is at the edge, and from there on inward. */
const EDGE_ALPHA = 0.55
const MIDDLE_ALPHA = 0.2

let fade: Texture | null = null

/** The fill of every marker, white to be tinted: from the edge on the left to the middle on the right, which goes on past it. */
function fadeTexture(): Texture {
  if (fade) return fade
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 1
  const context = canvas.getContext('2d')!
  const image = context.createImageData(canvas.width, 1)
  for (let x = 0; x < canvas.width; x++) {
    const left = 1 - x / (canvas.width - 1)
    // It levels out, so no line shows where the fading ends.
    image.data.set([255, 255, 255, Math.round(255 * (MIDDLE_ALPHA + (EDGE_ALPHA - MIDDLE_ALPHA) * left ** 2))], x * 4)
  }
  context.putImageData(image, 0, 0)
  fade = new Texture({ source: new CanvasSource({ resource: canvas }) })
  return fade
}

/** A marker's fill, strongest at its edge and fading over `depth` inward, so the Map and its name read in the middle; null while it has no size yet. */
function fadingFill(marker: EffectMarkerView, depth: number): Mesh | null {
  const inside = inwardFade(marker, depth)
  return inside && meshOf(inside, fadeTexture())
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

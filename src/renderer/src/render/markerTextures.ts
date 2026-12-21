import { CanvasSource, Mesh, MeshGeometry, Texture } from 'pixi.js'
import type { DamageType } from '../../../core/areaEffects'
import type { EffectMarkerView } from '../../../core/types'
import { markerBand, textureOf, type MarkerTextures } from './markerBand'

/** How wide the band along an Effect Marker's outline is, in Squares. */
const BAND_SQUARES = 0.3
/** How long each frame of a Marker Texture shows, in ms. */
const FRAME_MS = 250

/** The built-in stand-ins' size in pixels, along and across the outline, and how many frames they have. */
const WIDTH = 256
const HEIGHT = 16
const FRAMES = 8

type Rgb = [number, number, number]
const STAND_INS: Partial<Record<DamageType, { colour: Rgb; hot: Rgb }>> = {
  fire: { colour: [255, 120, 30], hot: [255, 230, 120] },
  cold: { colour: [120, 200, 255], hot: [235, 250, 255] },
  lightning: { colour: [140, 170, 255], hot: [255, 255, 255] },
  acid: { colour: [110, 220, 60], hot: [220, 255, 140] },
  necrotic: { colour: [70, 40, 90], hot: [150, 120, 170] },
  radiant: { colour: [255, 210, 90], hot: [255, 255, 220] },
}

/** A wave with a whole number of cycles in a tile, so the tiles join up. */
const wave = (x: number, cycles: number, phase: number) => Math.sin((x / WIDTH) * 2 * Math.PI * cycles + phase)

/** How bright a stand-in is at a pixel of one of its frames, about 0 to 1, as in the prototype (#266). */
function brightness(type: DamageType, x: number, y: number, frame: number): number {
  const edge = 1 - Math.abs(y - 7.5) / 8
  const phase = (frame / FRAMES) * 2 * Math.PI
  if (type === 'lightning') return Math.abs(y - 8 - 5 * wave(x, 13, frame * 2.3) * wave(x, 3, frame)) < 1.4 ? 1 : 0.12 * edge
  if (type === 'cold') return edge * (0.55 + 0.45 * ((x * 7 + y * 13 + frame * 5) % 32 < 4 ? 1 : 0.4 + 0.2 * wave(x, 16, phase)))
  const drift = Math.sin(phase) * 0.6
  const along = y / 3 + phase
  const noise = wave(x, 8, drift * 1.7 + along) * 0.5 + wave(x, 14, drift * 3.1 - along * 1.3) * 0.3 + wave(x, 33, drift * 7.3 + along * 2.1) * 0.2
  return edge * (0.75 + 0.25 * noise)
}

function standInFrame(type: DamageType, { colour, hot }: { colour: Rgb; hot: Rgb }, frame: number): Texture {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const context = canvas.getContext('2d')!
  const image = context.createImageData(WIDTH, HEIGHT)
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const v = brightness(type, x, y, frame)
      const heat = Math.max(0, v - 0.3)
      image.data.set([...colour.map((c, i) => c + (hot[i] - c) * heat), v * 1.2 * 255], (y * WIDTH + x) * 4)
    }
  }
  context.putImageData(image, 0, 0)
  return new Texture({ source: new CanvasSource({ resource: canvas, addressModeU: 'repeat', autoGenerateMipmaps: true }) })
}

/** Each Marker Texture is its frames, all of one size and each tiling along the outline; made when first drawn. */
let textures: MarkerTextures<Texture[]> | null = null
function markerTextures(): MarkerTextures<Texture[]> {
  textures ??= {
    spells: new Map(),
    damageTypes: new Map(
      Object.entries(STAND_INS).map(([type, colours]) => [type as DamageType, Array.from({ length: FRAMES }, (_, frame) => standInFrame(type as DamageType, colours, frame))]),
    ),
  }
  return textures
}

/** The band with an Effect Marker's Marker Texture along its outline, cycling its frames in place; null without one. */
export function markerTextureBand(marker: EffectMarkerView, pixelsPerSquare: number): Mesh | null {
  const frames = textureOf(marker, markerTextures())
  const band = frames && markerBand(marker, pixelsPerSquare * BAND_SQUARES, frames[0].width / frames[0].height)
  if (!band) return null
  const geometry = new MeshGeometry({ positions: new Float32Array(band.positions), uvs: new Float32Array(band.uvs), indices: new Uint32Array(band.indices) })
  const frame = () => frames[Math.floor(performance.now() / FRAME_MS) % frames.length]
  const mesh = new Mesh({ geometry, texture: frame() })
  // Runs with each frame drawn, so it pauses with the window.
  mesh.onRender = () => (mesh.texture = frame())
  // Pixi leaves a mesh's own geometry behind when the mesh is destroyed.
  mesh.once('destroyed', () => geometry.destroy(true))
  return mesh
}

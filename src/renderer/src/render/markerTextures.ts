// The Marker Textures along Effect Markers' outlines (#285): the built-in ones, and the DM's uploads (#286).
import { CanvasSource, Mesh, MeshGeometry, Texture } from 'pixi.js'
import type { DamageType } from '../../../core/areaEffects'
import type { EffectMarkerView } from '../../../core/types'
import { frameRects, textureOf, type MarkerTexture, type MarkerTextures, type MarkerTextureUpload, type UploadedMarkerTextures } from '../../../core/markerTexture'
import { api } from '../api'
import { markerBand } from './markerBand'

/** How wide the band along an Effect Marker's outline is, in Squares. */
const BAND_SQUARES = 0.3
/** How long each frame of a Marker Texture shows, in ms. */
const FRAME_MS = 250

/** Which of `count` frames shows now, the same for every marker and preview. */
export const frameNow = (count: number) => Math.floor(performance.now() / FRAME_MS) % count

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

function standInFrame(type: DamageType, { colour, hot }: { colour: Rgb; hot: Rgb }, frame: number): HTMLCanvasElement {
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
  return canvas
}

/** A damage type's built-in Marker Texture as its frames, or null when it has none and gets a plain line. */
export function builtInFrames(type: DamageType): HTMLCanvasElement[] | null {
  const colours = STAND_INS[type]
  return colours ? Array.from({ length: FRAMES }, (_, frame) => standInFrame(type, colours, frame)) : null
}

/** Cuts an upload into its frames; rejects when the PNG cannot be read or does not divide evenly. */
export async function cutFrames({ png, frames, layout }: MarkerTextureUpload): Promise<HTMLCanvasElement[]> {
  const sheet = await createImageBitmap(new Blob([png as BlobPart], { type: 'image/png' }))
  try {
    return frameRects(sheet, { frames, layout }).map(({ x, y, width, height }) => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      canvas.getContext('2d')!.drawImage(sheet, x, y, width, height, 0, 0, width, height)
      return canvas
    })
  } finally {
    sheet.close()
  }
}

/** The frames of an uploaded Marker Texture, its sheet read from the main process. */
export async function uploadedFrames({ image, frames, layout }: MarkerTexture): Promise<HTMLCanvasElement[]> {
  const response = await api.markerTexture(image)
  if (!response.ok) throw new Error(response.error)
  return cutFrames({ png: response.bytes, frames, layout })
}

const tiling = (canvas: HTMLCanvasElement) => new Texture({ source: new CanvasSource({ resource: canvas, addressModeU: 'repeat', autoGenerateMipmaps: true }) })

/** A Marker Texture's frames ready to draw, all of one size and each tiling along the outline. */
type Frames = Texture[] | 'loading' | 'failed'
const builtIn = new Map<DamageType, Texture[] | null>()
/** By `keyOf` the upload. */
const uploaded = new Map<string, Frames>()
const keyOf = ({ image, frames, layout }: MarkerTexture) => `${image} ${frames} ${layout}`
let uploads: MarkerTextures<MarkerTexture> = { spells: new Map(), damageTypes: new Map() }

/** Sets the DM's uploads, from a screen's model, for the markers drawn after; frees the frames of those gone. */
export function setUploadedTextures({ spells, damageTypes }: UploadedMarkerTextures) {
  uploads = { spells: new Map(Object.entries(spells)), damageTypes: new Map(Object.entries(damageTypes) as [DamageType, MarkerTexture][]) }
  const used = new Set([...uploads.spells.values(), ...uploads.damageTypes.values()].map(keyOf))
  for (const [key, frames] of uploaded) {
    if (used.has(key)) continue
    if (Array.isArray(frames)) for (const frame of frames) frame.destroy(true)
    uploaded.delete(key)
  }
}

/** The frames a marker's outline has, or null for a plain line. */
function framesOf(marker: EffectMarkerView): Frames | null {
  const upload = textureOf(marker, uploads)
  if (!upload) {
    const type = marker.damageType
    if (!type) return null
    if (!builtIn.has(type)) builtIn.set(type, builtInFrames(type)?.map(tiling) ?? null)
    return builtIn.get(type)!
  }
  const key = keyOf(upload)
  const known = uploaded.get(key)
  if (known) return known
  uploaded.set(key, 'loading')
  uploadedFrames(upload).then(
    (frames) => uploaded.get(key) === 'loading' && uploaded.set(key, frames.map(tiling)),
    () => uploaded.get(key) === 'loading' && uploaded.set(key, 'failed'),
  )
  return 'loading'
}

/** The band with an Effect Marker's Marker Texture along its outline, cycling its frames in place; null without one, 'loading' until an upload is read. */
export function markerTextureBand(marker: EffectMarkerView, pixelsPerSquare: number): Mesh | 'loading' | null {
  const frames = framesOf(marker)
  if (frames === 'loading') return frames
  if (!frames || frames === 'failed') return null
  const band = markerBand(marker, pixelsPerSquare * BAND_SQUARES, frames[0].width / frames[0].height)
  if (!band) return null
  const geometry = new MeshGeometry({ positions: new Float32Array(band.positions), uvs: new Float32Array(band.uvs), indices: new Uint32Array(band.indices) })
  const frame = () => frames[frameNow(frames.length)]
  const mesh = new Mesh({ geometry, texture: frame() })
  // Runs with each frame drawn, so it pauses with the window.
  mesh.onRender = () => (mesh.texture = frame())
  // Pixi leaves a mesh's own geometry behind when the mesh is destroyed.
  mesh.once('destroyed', () => geometry.destroy(true))
  return mesh
}

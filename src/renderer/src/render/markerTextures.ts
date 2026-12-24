// The Marker Textures along Effect Markers' outlines (#285): the built-in ones, most drawn live (`liveTextures.ts`,
// #449), and the DM's uploads (#286).
import { CanvasSource, Mesh, MeshGeometry, Texture, type Renderer } from 'pixi.js'
import type { DamageType } from '../../../core/areaEffects'
import type { EffectMarkerView } from '../../../core/types'
import { defaultTexture, frameRects, textureOf, type BuiltInMarkerTexture, type ChosenMarkerTextures, type MarkerTexture, type MarkerTextures, type MarkerTextureUpload, type UploadedMarkerTexture } from '../../../core/markerTexture'
import { api } from '../api'
import { isLiveTexture, liveAspect, liveStrip, type LiveTexture } from './liveTextures'
import { liveBandSquares, markerBand, outwardBand, type Band } from './markerBand'

/** How wide the band of a Marker Texture made of frames is, in Squares; it lies over the outline. */
const BAND_SQUARES = 0.3
/** How long each frame of a Marker Texture shows, in ms. */
const FRAME_MS = 250

/** Which of `count` frames shows now, the same for every marker and preview. */
export const frameNow = (count: number) => Math.floor(performance.now() / FRAME_MS) % count

/** Cold's stand-in, until it is drawn live too (#450): its size in pixels, along and across the outline, and its frames. */
const WIDTH = 256
const HEIGHT = 16
const FRAMES = 8
const COLOUR = [120, 200, 255]
const HOT = [235, 250, 255]

/** How bright it is at a pixel of one of its frames, about 0 to 1, as in the prototype (#266). */
function brightness(x: number, y: number, frame: number): number {
  const edge = 1 - Math.abs(y - 7.5) / 8
  // A whole number of cycles in a tile, so the tiles join up.
  const wave = Math.sin((x / WIDTH) * 2 * Math.PI * 16 + (frame / FRAMES) * 2 * Math.PI)
  return edge * (0.55 + 0.45 * ((x * 7 + y * 13 + frame * 5) % 32 < 4 ? 1 : 0.4 + 0.2 * wave))
}

function standInFrame(frame: number, repainted?: string): HTMLCanvasElement {
  const colour = repainted ? [1, 3, 5].map((at) => parseInt(repainted.slice(at, at + 2), 16)) : COLOUR
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const context = canvas.getContext('2d')!
  const image = context.createImageData(WIDTH, HEIGHT)
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const v = brightness(x, y, frame)
      const heat = Math.max(0, v - 0.3)
      image.data.set([...colour.map((c, i) => c + (HOT[i] - c) * heat), v * 1.2 * 255], (y * WIDTH + x) * 4)
    }
  }
  context.putImageData(image, 0, 0)
  return canvas
}

/** What draws a built-in Marker Texture: one drawn live, or its frames. */
export function builtInTexture(texture: BuiltInMarkerTexture): LiveTexture | HTMLCanvasElement[] {
  return isLiveTexture(texture) ? texture : Array.from({ length: FRAMES }, (_, frame) => standInFrame(frame, texture.colour))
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
export async function uploadedFrames({ image, frames, layout }: UploadedMarkerTexture): Promise<HTMLCanvasElement[]> {
  const response = await api.markerTexture(image)
  if (!response.ok) throw new Error(response.error)
  return cutFrames({ png: response.bytes, frames, layout })
}

const tiling = (canvas: HTMLCanvasElement) => new Texture({ source: new CanvasSource({ resource: canvas, addressModeU: 'repeat', autoGenerateMipmaps: true }) })

/** A Marker Texture's frames ready to draw, all of one size and each tiling along the outline. */
type Frames = Texture[] | 'loading' | 'failed'
/** The frames of built-in ones that are not drawn live, by name and colour. */
const builtInFrames = new Map<string, Texture[]>()
/** By `keyOf` the upload. */
const uploaded = new Map<string, Frames>()
const keyOf = ({ image, frames, layout }: UploadedMarkerTexture) => `${image} ${frames} ${layout}`
let chosen: MarkerTextures<MarkerTexture> = { spells: new Map(), damageTypes: new Map() }

/** Sets the Marker Textures the DM chose, from a screen's model, for the markers drawn after; frees the frames of the uploads gone. */
export function setMarkerTextures({ spells, damageTypes }: ChosenMarkerTextures) {
  chosen = { spells: new Map(Object.entries(spells)), damageTypes: new Map(Object.entries(damageTypes) as [DamageType, MarkerTexture][]) }
  const used = new Set([...chosen.spells.values(), ...chosen.damageTypes.values()].flatMap((texture) => ('image' in texture ? [keyOf(texture)] : [])))
  for (const [key, frames] of uploaded) {
    if (used.has(key)) continue
    if (Array.isArray(frames)) for (const frame of frames) frame.destroy(true)
    uploaded.delete(key)
  }
}

/** The Marker Texture a marker's outline has: one drawn live, or its frames; null for a plain line. */
function outlineOf(marker: EffectMarkerView): { live: LiveTexture } | { frames: Texture[] } | 'loading' | null {
  const texture = textureOf(marker, chosen) ?? (marker.damageType ? defaultTexture(marker.damageType) : null)
  if (!texture) return null
  if ('image' in texture) {
    const frames = framesOf(texture)
    return frames === 'loading' ? frames : frames === 'failed' ? null : { frames }
  }
  if (isLiveTexture(texture)) return { live: texture }
  const key = `${texture.builtIn} ${texture.colour ?? ''}`
  let frames = builtInFrames.get(key)
  if (!frames) builtInFrames.set(key, (frames = (builtInTexture(texture) as HTMLCanvasElement[]).map(tiling)))
  return { frames }
}

/** An upload's frames, read the first time a marker needs them. */
function framesOf(upload: UploadedMarkerTexture): Frames {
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

/** The band with an Effect Marker's Marker Texture along its outline, animating in place; null without one, 'loading' until an upload is read. */
export function markerTextureBand(marker: EffectMarkerView, pixelsPerSquare: number): Mesh | 'loading' | null {
  const texture = outlineOf(marker)
  if (!texture || texture === 'loading') return texture
  if ('live' in texture) {
    const width = pixelsPerSquare * liveBandSquares(marker)
    // Sharp at every zoom: drawn as high as the band is on this screen.
    const now = (mesh: Mesh, renderer: Renderer) => {
      const { a, b } = mesh.getGlobalTransform()
      return liveStrip(texture.live, width * Math.hypot(a, b) * renderer.resolution).texture
    }
    return bandMesh(outwardBand(marker, width, liveAspect(texture.live)), now)
  }
  const { frames } = texture
  return bandMesh(markerBand(marker, pixelsPerSquare * BAND_SQUARES, frames[0].width / frames[0].height), () => frames[frameNow(frames.length)])
}

/** A band showing the texture `now` gives. */
function bandMesh(band: Band | null, now: (mesh: Mesh, renderer: Renderer) => Texture): Mesh | null {
  if (!band) return null
  const geometry = new MeshGeometry({ positions: new Float32Array(band.positions), uvs: new Float32Array(band.uvs), indices: new Uint32Array(band.indices) })
  const mesh = new Mesh({ geometry, texture: Texture.EMPTY })
  // Runs with each frame drawn, before it, so it pauses with the window.
  mesh.onRender = (renderer) => (mesh.texture = now(mesh, renderer))
  // Pixi leaves a mesh's own geometry behind when the mesh is destroyed.
  mesh.once('destroyed', () => geometry.destroy(true))
  return mesh
}

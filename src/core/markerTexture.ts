// Marker Textures (#285, #286): which one an Effect Marker's outline has, and the PNG sprite sheets the DM uploads as
// one. Pure.
import type { DamageType } from './areaEffects'
import { contentId } from './contentId'
import { readImageInfo } from './imageInfo'
import type { EffectMarkerView } from './types'

/** How a sprite sheet's frames lie: side by side, or under each other. */
export type SheetLayout = 'row' | 'column'

const isSheetLayout = (value: unknown): value is SheetLayout => value === 'row' || value === 'column'

/** An uploaded Marker Texture: a sprite sheet by its content's id, and how it is cut into frames. One frame is a still. */
export interface MarkerTexture {
  image: string
  frames: number
  layout: SheetLayout
}

/** A Marker Texture on its way into the Library or a Session, with its image. */
export interface MarkerTextureUpload {
  png: Uint8Array
  frames: number
  layout: SheetLayout
}

/** What an uploaded Marker Texture is for: a damage type, in place of its built-in one, or a Library Spell. */
export type MarkerTextureTarget = { damageType: DamageType } | { spellId: string }

/** An uploaded Marker Texture with what it is for, as the Library gives them to a Session. */
export type TargetedMarkerTexture = MarkerTextureUpload & { target: MarkerTextureTarget }

/** The Marker Textures there are, of whatever kind `T` a caller keeps them as. */
export interface MarkerTextures<T> {
  spells: ReadonlyMap<string, T>
  damageTypes: ReadonlyMap<DamageType, T>
}

/** Uploaded Marker Textures as the screens' models and the Project file hold them. */
export interface UploadedMarkerTextures {
  spells: Record<string, MarkerTexture>
  damageTypes: Partial<Record<DamageType, MarkerTexture>>
}

/** An Effect Marker's Marker Texture: its Spell's own, else its damage type's, else null for a plain line. */
export function textureOf<T>({ spellId, damageType }: Pick<EffectMarkerView, 'spellId' | 'damageType'>, { spells, damageTypes }: MarkerTextures<T>): T | null {
  return (spellId && spells.get(spellId)) || (damageType && damageTypes.get(damageType)) || null
}

/** The folder, in the Library and in a Project file, holding the uploaded sprite sheets, one `<id>.png` each. */
export const MARKER_TEXTURES_DIR = 'marker-textures'

export const MAX_FRAMES = 64
/** What every graphics card can draw, and few enough pixels that a small file cannot unpack into gigabytes. */
const MAX_SIDE = 8192
const MAX_PIXELS = 4096 * 4096

interface Size {
  width: number
  height: number
}

const isFrameCount = (frames: number) => Number.isInteger(frames) && frames >= 1 && frames <= MAX_FRAMES
const FRAME_COUNT_ERROR = `The number of frames must be a whole number from 1 to ${MAX_FRAMES}`

/** Where each frame is in a sprite sheet of this size, in order; throws when it does not divide evenly. */
export function frameRects({ width, height }: Size, { frames, layout }: { frames: number; layout: SheetLayout }): ({ x: number; y: number } & Size)[] {
  if (!isFrameCount(frames)) throw new Error(FRAME_COUNT_ERROR)
  const side = layout === 'row' ? width : height
  if (side % frames) throw new Error(`${side} px does not divide evenly into ${frames} frames`)
  const step = side / frames
  return Array.from({ length: frames }, (_, i) => (layout === 'row' ? { x: i * step, y: 0, width: step, height } : { x: 0, y: i * step, width, height: step }))
}

/** The ways a sheet of this size divides evenly; when both do, first the one whose frames are wide, as the outline is. */
export function layoutsThatFit({ width, height }: Size, frames: number): SheetLayout[] {
  const fit: SheetLayout[] = []
  if (width % frames === 0) fit.push('row')
  if (height % frames === 0) fit.push('column')
  return width / frames < height ? fit.reverse() : fit
}

/** The size of a PNG a Marker Texture can be made from; throws for any other file, or one too large to draw. */
export function sheetSize(png: Uint8Array): Size {
  let info
  try {
    info = readImageInfo(png)
  } catch {
    // Reported below, like another kind of image.
  }
  if (info?.mime !== 'image/png') throw new Error('A Marker Texture must be a PNG')
  const { width, height } = info
  if (!width || !height || width > MAX_SIDE || height > MAX_SIDE) throw new Error(`A Marker Texture must be at most ${MAX_SIDE} px wide and high`)
  if (width * height > MAX_PIXELS) throw new Error('A Marker Texture must be at most 16 megapixels')
  return { width, height }
}

/** The Marker Texture an upload makes; throws when it is not a PNG, is too large, or its frames do not fit it. */
export function checkMarkerTexture({ png, frames, layout }: MarkerTextureUpload): MarkerTexture {
  const size = sheetSize(png)
  if (!isSheetLayout(layout)) throw new Error('The frames of a Marker Texture lie in a row or a column')
  frameRects(size, { frames, layout })
  return { image: contentId('marker-texture', png), frames, layout }
}

/** What the upload box holds: a picked sheet, the frame count as typed, and the layout if the DM picked one. */
export interface SheetDraft {
  png: Uint8Array
  frames: string
  layout: SheetLayout | null
}

/** The upload the box describes and the layouts that fit it, or what is wrong with it. */
export function uploadFromDraft({ png, frames: typed, layout: picked }: SheetDraft): { ok: true; upload: MarkerTextureUpload; layouts: SheetLayout[] } | { ok: false; error: string } {
  const frames = Number(typed)
  if (!isFrameCount(frames)) return { ok: false, error: FRAME_COUNT_ERROR }
  const size = sheetSize(png)
  const layouts = layoutsThatFit(size, frames)
  if (!layouts.length) return { ok: false, error: `${size.width} × ${size.height} px does not divide evenly into ${frames} frames, in a row or a column` }
  return { ok: true, upload: { png, frames, layout: picked && layouts.includes(picked) ? picked : layouts[0] }, layouts }
}

/** A Marker Texture as `library.json` or a Project names it; anything the app would not write (a path, say) is null. */
export function readMarkerTexture(value: unknown): MarkerTexture | null {
  const { image, frames, layout } = (value ?? {}) as Record<string, unknown>
  if (typeof image !== 'string' || !/^marker-texture-[0-9a-f]+-\d+$/.test(image)) return null
  if (!isFrameCount(frames as number)) return null
  if (!isSheetLayout(layout)) return null
  return { image, frames: frames as number, layout }
}

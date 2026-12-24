// Marker Textures (#285): which one an Effect Marker's outline has, the built-in ones and the colours the DM gives them
// (#451), and the PNG sprite sheets uploaded as one (#286). Pure.
import { damageColour, defaultSpellTexture, type DamageType } from './areaEffects'
import { isHexColour } from './colour'
import { contentId } from './contentId'
import { readImageInfo } from './imageInfo'
import type { EffectMarkerView } from './types'

/** How a sprite sheet's frames lie: side by side, or under each other. */
export type SheetLayout = 'row' | 'column'

const isSheetLayout = (value: unknown): value is SheetLayout => value === 'row' || value === 'column'

/** The Marker Textures that come with the app, any of which can be used for any damage type or Spell. */
export const BUILT_IN_TEXTURES = ['fire', 'cold', 'lightning', 'acid', 'necrotic', 'radiant', 'poison', 'psychic', 'darkness', 'smoke'] as const
export type BuiltInTexture = (typeof BUILT_IN_TEXTURES)[number]

const isBuiltInTexture = (value: unknown): value is BuiltInTexture => (BUILT_IN_TEXTURES as readonly unknown[]).includes(value)

/** A built-in Marker Texture as the DM chose it: repainted in `colour` (`#rrggbb`), or in its original colours without one. */
export interface BuiltInMarkerTexture {
  builtIn: BuiltInTexture
  colour?: string
}

/** The built-in Marker Texture a damage type has until the DM chooses another; null for a plain line. */
export const defaultTexture = (damageType: DamageType): BuiltInMarkerTexture | null => (isBuiltInTexture(damageType) ? { builtIn: damageType } : null)

/** An uploaded Marker Texture: a sprite sheet by its content's id, and how it is cut into frames. One frame is a still. */
export interface UploadedMarkerTexture {
  image: string
  frames: number
  layout: SheetLayout
}

/** The Marker Texture the DM chose for a damage type or a Spell. */
export type MarkerTexture = BuiltInMarkerTexture | UploadedMarkerTexture

/** An upload on its way into the Library or a Session, with its image. */
export interface MarkerTextureUpload {
  png: Uint8Array
  frames: number
  layout: SheetLayout
}

/** A Marker Texture on its way into the Library or a Session. */
export type NewMarkerTexture = BuiltInMarkerTexture | MarkerTextureUpload

/**
 * The Library's word that the DM put a damage type back to its default, or a Spell back to From damage type (#447), so
 * that no Project brings an earlier choice back. Only the Library holds it: "never chosen" is no entry at all.
 */
export interface PutBackToDefault {
  default: true
}
export const PUT_BACK: PutBackToDefault = { default: true }

type AnyTexture = MarkerTexture | NewMarkerTexture | PutBackToDefault
/** Whether this Marker Texture, stored or on its way in, is a built-in one. */
export const isBuiltIn = <T extends AnyTexture>(texture: T | null | undefined): texture is Extract<T, BuiltInMarkerTexture> => !!texture && 'builtIn' in texture
/** Whether it is an uploaded one. */
export const isUpload = <T extends AnyTexture>(texture: T | null | undefined): texture is Exclude<T, BuiltInMarkerTexture | PutBackToDefault> => !!texture && !('builtIn' in texture) && !('default' in texture)
/** Whether it is no texture, but the default put back. */
export const isPutBack = (value: unknown): value is PutBackToDefault => (value as Partial<PutBackToDefault> | null | undefined)?.default === true

/** What a chosen Marker Texture is for: a damage type, in place of its default, or a Library Spell. */
export type MarkerTextureTarget = { damageType: DamageType } | { spellId: string }

/** A chosen Marker Texture, or a default put back, with what it is for, as the Library gives them to a Session. */
export type TargetedMarkerTexture = (NewMarkerTexture | PutBackToDefault) & { target: MarkerTextureTarget }

/** The Marker Textures the DM chose, by what they are for. */
export interface MarkerTextures {
  spells: ReadonlyMap<string, MarkerTexture>
  damageTypes: ReadonlyMap<DamageType, MarkerTexture>
}

/** Chosen Marker Textures as the screens' models and the Project file hold them. */
export interface ChosenMarkerTextures {
  spells: Record<string, MarkerTexture>
  damageTypes: Partial<Record<DamageType, MarkerTexture>>
}

/**
 * The Marker Texture an Effect Marker is drawn with, and what the DM chose it for, null for a default: its Spell's, chosen
 * or default, else its damage type's, else null for a plain line. The only place that decides this.
 */
export function textureOf({ spellId, damageType }: Pick<EffectMarkerView, 'spellId' | 'damageType'>, { spells, damageTypes }: MarkerTextures): { texture: MarkerTexture; chosenFor: MarkerTextureTarget | null } | null {
  const pick = (chosen: MarkerTexture | undefined, target: MarkerTextureTarget, byDefault: MarkerTexture | null) =>
    chosen ? { texture: chosen, chosenFor: target } : byDefault && { texture: byDefault, chosenFor: null }
  return (
    (spellId ? pick(spells.get(spellId), { spellId }, defaultSpellTexture(spellId)) : null) ??
    (damageType ? pick(damageTypes.get(damageType), { damageType }, defaultTexture(damageType)) : null)
  )
}

/** The Marker Texture an Effect Marker is drawn with; null for a plain line. */
export const drawnTexture = (marker: Pick<EffectMarkerView, 'spellId' | 'damageType'>, chosen: MarkerTextures): MarkerTexture | null => textureOf(marker, chosen)?.texture ?? null

/**
 * The colour an Effect Marker with this Marker Texture shows in (#453, ADR-0037): the one picked for the marker, else the
 * texture's picked colour, else its damage type's; null without any, for the Theme's. A marker of a damage type is still
 * stored in that type's colour, so until #424 exactly that colour counts as not picked.
 */
export function shownColour({ colour, damageType }: Pick<EffectMarkerView, 'colour' | 'damageType'>, texture: MarkerTexture | null): string | null {
  const byDefault = damageColour(damageType)
  if (colour !== null && colour !== byDefault) return colour
  return (isBuiltIn(texture) && texture.colour) || byDefault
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

/** The Marker Texture as it is stored; throws when it is a built-in one that does not exist, or no usable upload. */
export function storedMarkerTexture(texture: NewMarkerTexture): MarkerTexture {
  if (isUpload(texture)) return checkMarkerTexture(texture)
  const stored = readMarkerTexture(texture)
  if (!stored) throw new Error(`No built-in Marker Texture ${String(texture.builtIn)}`)
  return stored
}

/** The Marker Texture an upload makes; throws when it is not a PNG, is too large, or its frames do not fit it. */
export function checkMarkerTexture({ png, frames, layout }: MarkerTextureUpload): UploadedMarkerTexture {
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

/**
 * A Marker Texture as `library.json` or a Project names it; anything the app would not write (a path, say) is null. A
 * built-in one whose colour is wrong keeps its original colours.
 */
export function readMarkerTexture(value: unknown): MarkerTexture | null {
  const { builtIn, colour, image, frames, layout } = (value ?? {}) as Record<string, unknown>
  if (isBuiltInTexture(builtIn)) return { builtIn, ...(isHexColour(colour) ? { colour: colour.toLowerCase() } : {}) }
  if (typeof image !== 'string' || !/^marker-texture-[0-9a-f]+-\d+$/.test(image)) return null
  if (!isFrameCount(frames as number)) return null
  if (!isSheetLayout(layout)) return null
  return { image, frames: frames as number, layout }
}

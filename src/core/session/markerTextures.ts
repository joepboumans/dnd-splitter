// The uploaded Marker Textures a Session draws Effect Markers with (#286), as it does Condition Icons (ADR-0032): the
// Library's on this computer, which win, and the opened Project's own. Not undoable and never an Unsent Change.
import { isDamageType, type DamageType } from '../areaEffects'
import { checkMarkerTexture, readMarkerTexture, textureOf, type MarkerTexture, type MarkerTextureTarget, type MarkerTextureUpload, type UploadedMarkerTextures } from '../markerTexture'
import type { EffectMarker } from './state'

/** Textures by what they are for. */
class Textures {
  readonly spells = new Map<string, MarkerTexture>()
  readonly damageTypes = new Map<DamageType, MarkerTexture>()

  /** Sets a target's texture, or with null takes it off. */
  set(target: MarkerTextureTarget, texture: MarkerTexture | null) {
    const [map, key] = 'spellId' in target ? [this.spells as Map<string, MarkerTexture>, target.spellId] : [this.damageTypes as Map<string, MarkerTexture>, target.damageType]
    if (texture) map.set(key, texture)
    else map.delete(key)
  }

  stored(): UploadedMarkerTextures {
    return { spells: Object.fromEntries(this.spells), damageTypes: Object.fromEntries(this.damageTypes) }
  }
}

export class SessionMarkerTextures {
  /** The sprite sheets by id; only ever added to while the Project is open. */
  private readonly images = new Map<string, Uint8Array>()
  private library = new Textures()
  private readonly project = new Textures()

  /** Holds an upload's image, and gives the texture; throws when it is no sprite sheet. */
  private keep(upload: MarkerTextureUpload): MarkerTexture {
    const texture = checkMarkerTexture(upload)
    if (!this.images.has(texture.image)) this.images.set(texture.image, new Uint8Array(upload.png))
    return texture
  }

  /** Sets the Library's texture for a target; null takes it off, the Project's own too, so the default is back. */
  set(target: MarkerTextureTarget, upload: MarkerTextureUpload | null) {
    this.library.set(target, upload && this.keep(upload))
    if (!upload) this.project.set(target, null)
  }

  /** The Library's textures, in place of any Library's used before; the Project's are used where it has none. */
  useLibrary(textures: (MarkerTextureUpload & { target: MarkerTextureTarget })[]) {
    this.library = new Textures()
    for (const { target, ...upload } of textures) this.set(target, upload)
  }

  /** A Spell was deleted from the Library: its texture is the Project's own now, for the markers placed with it. */
  forgetSpell(spellId: string) {
    const texture = this.library.spells.get(spellId)
    if (!texture) return
    this.library.set({ spellId }, null)
    this.project.set({ spellId }, texture)
  }

  bytes(image: string): Uint8Array | null {
    return this.images.get(image) ?? null
  }

  private all(): Textures {
    const all = new Textures()
    for (const { spells, damageTypes } of [this.project, this.library]) {
      for (const [spellId, texture] of spells) all.set({ spellId }, texture)
      for (const [damageType, texture] of damageTypes) all.set({ damageType }, texture)
    }
    return all
  }

  /** Every upload drawn now, for the screens' models. */
  view(): UploadedMarkerTextures {
    return this.all().stored()
  }

  /** What a Project with these Effect Markers carries: only the textures drawn on one, and their images. */
  saved(markers: EffectMarker[]): { textures: UploadedMarkerTextures; images: Record<string, Uint8Array> } {
    const all = this.all()
    const used = new Textures()
    const images: Record<string, Uint8Array> = {}
    for (const { spellId, damageType } of markers) {
      const texture = textureOf({ spellId, damageType }, all)
      if (!texture) continue
      used.set(spellId && all.spells.has(spellId) ? { spellId } : { damageType: damageType! }, texture)
      images[texture.image] = this.images.get(texture.image)!
    }
    return { textures: used.stored(), images }
  }

  /** Takes in what an opened Project file carries; anything damaged or missing its image is left out. */
  open(stored: Partial<UploadedMarkerTextures> | null | undefined, images: Record<string, Uint8Array>) {
    const take = (target: MarkerTextureTarget, value: unknown) => {
      const texture = readMarkerTexture(value)
      if (!texture) return
      try {
        this.project.set(target, this.keep({ png: images[texture.image], frames: texture.frames, layout: texture.layout }))
      } catch {
        // Not a usable sprite sheet: the default is drawn.
      }
    }
    for (const [spellId, value] of Object.entries(stored?.spells ?? {})) take({ spellId }, value)
    for (const [damageType, value] of Object.entries(stored?.damageTypes ?? {})) if (isDamageType(damageType)) take({ damageType }, value)
  }
}

// The Marker Textures the DM chose, uploads (#286) and built-in ones (#451), that a Session draws Effect Markers with, as it does Condition Icons (ADR-0032): the
// Library's on this computer, which win, and the opened Project's own. Not undoable and never an Unsent Change.
import { isDamageType, type DamageType } from '../areaEffects'
import { readMarkerTexture, storedMarkerTexture, textureOf, type ChosenMarkerTextures, type MarkerTexture, type MarkerTextureTarget, type NewMarkerTexture, type TargetedMarkerTexture } from '../markerTexture'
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

  stored(): ChosenMarkerTextures {
    return { spells: Object.fromEntries(this.spells), damageTypes: Object.fromEntries(this.damageTypes) }
  }
}

export class SessionMarkerTextures {
  /** The sprite sheets by id; only ever added to while the Project is open. */
  private readonly images = new Map<string, Uint8Array>()
  private library = new Textures()
  private readonly project = new Textures()

  /** Gives the texture as it is stored, and holds an upload's image; throws when it is not usable. */
  private keep(texture: NewMarkerTexture): MarkerTexture {
    const stored = storedMarkerTexture(texture)
    if ('png' in texture && 'image' in stored && !this.images.has(stored.image)) this.images.set(stored.image, new Uint8Array(texture.png))
    return stored
  }

  /** Sets the Library's texture for a target; null takes it off, the Project's own too, so the default is back. */
  set(target: MarkerTextureTarget, texture: NewMarkerTexture | null) {
    this.library.set(target, texture && this.keep(texture))
    if (!texture) this.project.set(target, null)
  }

  /** The Library's textures, in place of any Library's used before; the Project's are used where it has none. */
  useLibrary(textures: TargetedMarkerTexture[]) {
    this.library = new Textures()
    for (const { target, ...texture } of textures) this.set(target, texture)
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

  /** Every chosen texture drawn now, for the screens' models. */
  view(): ChosenMarkerTextures {
    return this.all().stored()
  }

  /** What a Project with these Effect Markers carries: only the textures one is drawn with, and their images. */
  saved(markers: EffectMarker[]): { textures: ChosenMarkerTextures; images: Record<string, Uint8Array> } {
    const all = this.all()
    const used = new Textures()
    const images: Record<string, Uint8Array> = {}
    for (const { spellId, damageType } of markers) {
      const texture = textureOf({ spellId, damageType }, all)
      if (!texture) continue
      used.set(spellId && all.spells.has(spellId) ? { spellId } : { damageType: damageType! }, texture)
      if ('image' in texture) images[texture.image] = this.images.get(texture.image)!
    }
    return { textures: used.stored(), images }
  }

  /** Takes in what an opened Project file carries; anything damaged or missing its image is left out. */
  open(stored: Partial<ChosenMarkerTextures> | null | undefined, images: Record<string, Uint8Array>) {
    const take = (target: MarkerTextureTarget, value: unknown) => {
      const texture = readMarkerTexture(value)
      if (!texture) return
      try {
        this.project.set(target, this.keep('image' in texture ? { png: images[texture.image], frames: texture.frames, layout: texture.layout } : texture))
      } catch {
        // Not a usable sprite sheet: the default is drawn.
      }
    }
    for (const [spellId, value] of Object.entries(stored?.spells ?? {})) take({ spellId }, value)
    for (const [damageType, value] of Object.entries(stored?.damageTypes ?? {})) if (isDamageType(damageType)) take({ damageType }, value)
  }
}

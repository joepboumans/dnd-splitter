// The Marker Textures the DM chose, uploads (#286) and built-in ones (#451), that a Session draws Effect Markers with, as it does Condition Icons (ADR-0032): the
// Library's on this computer, which win, and the opened Project's own. Not undoable and never an Unsent Change.
import { isDamageType, type DamageType } from '../areaEffects'
import { isPutBack, isUpload, PUT_BACK, readMarkerTexture, storedMarkerTexture, textureOf, type ChosenMarkerTextures, type MarkerTexture, type MarkerTextureTarget, type MarkerTextureUpload, type NewMarkerTexture, type PutBackToDefault, type TargetedMarkerTexture } from '../markerTexture'
import type { EffectMarker } from './state'

/** Textures by what they are for. */
class Textures<T = MarkerTexture> {
  readonly spells = new Map<string, T>()
  readonly damageTypes = new Map<DamageType, T>()

  /** Sets a target's texture, or with null takes it off. */
  set(target: MarkerTextureTarget, texture: T | null) {
    const [map, key] = 'spellId' in target ? [this.spells as Map<string, T>, target.spellId] : [this.damageTypes as Map<string, T>, target.damageType]
    if (texture) map.set(key, texture)
    else map.delete(key)
  }

  entries(): [MarkerTextureTarget, T][] {
    return [...[...this.spells].map(([spellId, t]): [MarkerTextureTarget, T] => [{ spellId }, t]), ...[...this.damageTypes].map(([damageType, t]): [MarkerTextureTarget, T] => [{ damageType }, t])]
  }
}

const stored = ({ spells, damageTypes }: Textures): ChosenMarkerTextures => ({ spells: Object.fromEntries(spells), damageTypes: Object.fromEntries(damageTypes) })

export class SessionMarkerTextures {
  /** The sprite sheets by id; only ever added to while the Project is open. */
  private readonly images = new Map<string, Uint8Array>()
  /** A default put back wins over the Project's texture as a chosen one does (#447). */
  private library = new Textures<MarkerTexture | PutBackToDefault>()
  private readonly project = new Textures()

  /** Gives the texture as it is stored, and holds an upload's image; throws when it is not usable. */
  private keep(texture: NewMarkerTexture): MarkerTexture {
    const stored = storedMarkerTexture(texture)
    if (isUpload(texture) && isUpload(stored) && !this.images.has(stored.image)) this.images.set(stored.image, new Uint8Array(texture.png))
    return stored
  }

  /** Sets the Library's texture for a target; null puts the default back, and takes the Project's own off for good. */
  set(target: MarkerTextureTarget, texture: NewMarkerTexture | null) {
    this.library.set(target, texture ? this.keep(texture) : PUT_BACK)
    if (!texture) this.project.set(target, null)
  }

  /** The Library's textures, in place of any Library's used before; the Project's are used where it has none. */
  useLibrary(textures: TargetedMarkerTexture[]) {
    this.library = new Textures()
    for (const { target, ...texture } of textures) this.library.set(target, isPutBack(texture) ? PUT_BACK : this.keep(texture))
  }

  /** A Spell was deleted from the Library: its texture, or default put back, is the Project's own now, for the markers placed with it. */
  forgetSpell(spellId: string) {
    const texture = this.library.spells.get(spellId)
    if (!texture) return
    this.library.set({ spellId }, null)
    this.project.set({ spellId }, isPutBack(texture) ? null : texture)
  }

  /** The upload a target is drawn with, the Library's or the Project's, with its image; null when it has none. */
  upload(target: MarkerTextureTarget): MarkerTextureUpload | null {
    const all = this.all()
    const texture = 'spellId' in target ? all.spells.get(target.spellId) : all.damageTypes.get(target.damageType)
    return isUpload(texture) ? { png: this.images.get(texture.image)!, frames: texture.frames, layout: texture.layout } : null
  }

  bytes(image: string): Uint8Array | null {
    return this.images.get(image) ?? null
  }

  private all(): Textures {
    const all = new Textures()
    for (const [target, texture] of [...this.project.entries(), ...this.library.entries()]) all.set(target, isPutBack(texture) ? null : texture)
    return all
  }

  /** Every chosen texture drawn now, for the screens' models. */
  view(): ChosenMarkerTextures {
    return stored(this.all())
  }

  /** What a Project with these Effect Markers carries: only the textures one is drawn with, and their images. */
  saved(markers: EffectMarker[]): { textures: ChosenMarkerTextures; images: Record<string, Uint8Array> } {
    const all = this.all()
    const used = new Textures()
    const images: Record<string, Uint8Array> = {}
    for (const { spellId, damageType } of markers) {
      const drawn = textureOf({ spellId, damageType }, all)
      if (!drawn?.chosenFor) continue
      const { texture, chosenFor } = drawn
      used.set(chosenFor, texture)
      if (isUpload(texture)) images[texture.image] = this.images.get(texture.image)!
    }
    return { textures: stored(used), images }
  }

  /** Takes in what an opened Project file carries; anything damaged or missing its image is left out. */
  open(stored: Partial<ChosenMarkerTextures> | null | undefined, images: Record<string, Uint8Array>) {
    const take = (target: MarkerTextureTarget, value: unknown) => {
      const texture = readMarkerTexture(value)
      if (!texture) return
      try {
        this.project.set(target, this.keep(isUpload(texture) ? { png: images[texture.image], frames: texture.frames, layout: texture.layout } : texture))
      } catch {
        // Not a usable sprite sheet: the default is drawn.
      }
    }
    for (const [spellId, value] of Object.entries(stored?.spells ?? {})) take({ spellId }, value)
    for (const [damageType, value] of Object.entries(stored?.damageTypes ?? {})) if (isDamageType(damageType)) take({ damageType }, value)
  }
}

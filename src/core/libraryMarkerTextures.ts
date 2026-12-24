/**
 * The Library's Marker Textures (#286): the `markerTextures` map in `library.json`, from a damage type to the one the
 * DM chose in place of its default (a built-in one, #451, or an upload), and each Spell's own `texture`. Read leniently: an entry the app would not write is
 * ignored. A change takes the file text and returns the new text, keeping unknown fields.
 */
import { DAMAGE_TYPES, isDamageType, type DamageType } from './areaEffects'
import { isRecord, parseLibrary } from './library'
import { readMarkerTexture, type MarkerTexture, type MarkerTextureTarget } from './markerTexture'

/** Every Marker Texture `library.json` names and what it is for, even a Spell whose entry is otherwise wrong and skipped. */
export function libraryMarkerTextures(json: string): { target: MarkerTextureTarget; texture: MarkerTexture }[] {
  const { markerTextures, spells } = JSON.parse(json) as Record<string, unknown>
  const named = [
    ...DAMAGE_TYPES.map((damageType) => ({ target: { damageType }, value: isRecord(markerTextures) ? markerTextures[damageType] : null })),
    ...(Array.isArray(spells) ? spells : []).filter(isRecord).map((spell) => ({ target: { spellId: String(spell.id) }, value: spell.texture })),
  ]
  return named.flatMap(({ target, value }) => {
    const texture = readMarkerTexture(value)
    return texture ? [{ target, texture }] : []
  })
}

/** Sets a damage type's Marker Texture, or with null takes it off ("Back to default"). */
export function setDamageTypeTexture(json: string, damageType: DamageType, texture: MarkerTexture | null): string {
  if (!isDamageType(damageType)) throw new Error(`No damage type ${String(damageType)}`)
  const parsed = parseLibrary(json)
  if (!parsed.ok) throw new Error(parsed.error)
  const root = JSON.parse(json) as Record<string, unknown>
  const { [damageType]: _old, ...others } = isRecord(root.markerTextures) ? root.markerTextures : {}
  root.markerTextures = texture ? { ...others, [damageType]: texture } : others
  return `${JSON.stringify(root, null, 2)}\n`
}

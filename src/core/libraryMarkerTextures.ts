/**
 * The Library's Marker Textures (#286): the `markerTextures` map in `library.json`, from a damage type to the one the
 * DM chose in place of its default (a built-in one, #451, or an upload), and each Spell's own `texture`. A damage type's
 * last upload stays in its entry's `upload` while it has a built-in one (#447). Read leniently: an entry the app would not write is
 * ignored. A change takes the file text and returns the new text, keeping unknown fields.
 */
import { DAMAGE_TYPES, isDamageType, type DamageType } from './areaEffects'
import { isRecord, parseLibrary } from './library'
import { isPutBack, isUpload, PUT_BACK, readMarkerTexture, type MarkerTexture, type MarkerTextureTarget, type PutBackToDefault, type UploadedMarkerTexture } from './markerTexture'

/** Every Marker Texture `library.json` names, or default put back (#447), and what it is for, even a Spell whose entry is otherwise wrong and skipped. */
export function libraryMarkerTextures(json: string): { target: MarkerTextureTarget; texture: MarkerTexture | PutBackToDefault }[] {
  const { markerTextures, spells } = JSON.parse(json) as Record<string, unknown>
  const named = [
    ...DAMAGE_TYPES.map((damageType) => ({ target: { damageType }, value: isRecord(markerTextures) ? markerTextures[damageType] : null })),
    ...(Array.isArray(spells) ? spells : []).filter(isRecord).map((spell) => ({ target: { spellId: String(spell.id) }, value: spell.texture })),
  ]
  return named.flatMap(({ target, value }) => {
    const texture = isPutBack(value) ? PUT_BACK : readMarkerTexture(value)
    return texture ? [{ target, texture }] : []
  })
}

/** The upload an entry keeps while something else is chosen. */
function keptUpload(entry: unknown): UploadedMarkerTexture | null {
  const upload = isRecord(entry) ? readMarkerTexture(entry.upload) : null
  return isUpload(upload) ? upload : null
}

/** The uploads kept for damage types that now have a built-in Marker Texture, or their default (#447). */
export function libraryKeptUploads(json: string): Partial<Record<DamageType, UploadedMarkerTexture>> {
  const { markerTextures } = JSON.parse(json) as Record<string, unknown>
  if (!isRecord(markerTextures)) return {}
  return Object.fromEntries(DAMAGE_TYPES.map((damageType) => [damageType, keptUpload(markerTextures[damageType])]).filter(([, upload]) => upload))
}

/**
 * Sets a damage type's Marker Texture, or puts its default back, which a Project's own choice then does not change. The
 * Library's upload is kept, even one whose image is missing, or else `shown`, unless `texture` is another upload or null: Back to default.
 */
export function setDamageTypeTexture(json: string, damageType: DamageType, texture: MarkerTexture | PutBackToDefault | null, shown?: UploadedMarkerTexture | null): string {
  if (!isDamageType(damageType)) throw new Error(`No damage type ${String(damageType)}`)
  const parsed = parseLibrary(json)
  if (!parsed.ok) throw new Error(parsed.error)
  const root = JSON.parse(json) as Record<string, unknown>
  const entries = isRecord(root.markerTextures) ? root.markerTextures : {}
  const old = readMarkerTexture(entries[damageType])
  const upload = (isUpload(old) ? old : keptUpload(entries[damageType])) ?? shown
  root.markerTextures = { ...entries, [damageType]: texture && !isUpload(texture) && upload ? { ...texture, upload } : (texture ?? PUT_BACK) }
  return `${JSON.stringify(root, null, 2)}\n`
}

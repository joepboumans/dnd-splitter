import { RotateCcw } from 'lucide-react'
import { Fragment, useState } from 'react'
import { DAMAGE_TYPES, type DamageType } from '../../../core/areaEffects'
import { capitalise } from '../../../core/library'
import { uploadFromDraft, type MarkerTextureUpload, type SheetDraft } from '../../../core/markerTexture'
import type { DmViewModel } from '../../../core/types'
import type { LibraryView } from '../../../shared/api'
import { api } from '../api'
import { useDirty } from './dialogs'
import { MarkerTexturePreview, PickSheetButton, TextureSheetFields } from './TextureSheet'

/**
 * The Library drawer's Textures tab (#286): each damage type with its Marker Texture animating, Upload… or Replace… to
 * use a PNG sprite sheet, and ↺ to go back to the built-in one. A picked sheet opens the upload box under its row.
 */
export function LibraryTexturesTab({
  textures,
  onChanged,
  onError,
  onDirtyChange,
}: {
  /** The damage types' uploads, by the Library or the open Project. */
  textures: DmViewModel['markerTextures']['damageTypes']
  onChanged: (library: LibraryView) => void
  /** Shows what went wrong; null takes it away again. */
  onError: (error: string | null) => void
  onDirtyChange: (dirty: boolean) => void
}) {
  const [picked, setPicked] = useState<{ type: DamageType; sheet: SheetDraft } | null>(null)
  useDirty(picked !== null, onDirtyChange)
  const draft = picked && uploadFromDraft(picked.sheet)

  const save = async (damageType: DamageType, upload: MarkerTextureUpload | null) => {
    const response = await api.library({ type: 'setMarkerTexture', damageType, upload })
    if (!response.ok) return onError(response.error)
    if (picked?.type === damageType) setPicked(null)
    onChanged(response.library)
  }

  return (
    <div className="library-table library-textures">
      <p className="muted small">The animated outline of Effect Markers, by damage type. A built-in one starts at the edge of the marker’s area and reaches outward. Upload your own as a PNG with its frames in one row or one column: it lies over that edge. Kept in the Library, for every Project.</p>
      <table aria-label="Marker Textures">
        <tbody>
          {DAMAGE_TYPES.map((type) => {
            const name = capitalise(type)
            const upload = textures[type]
            return (
              <Fragment key={type}>
                <tr>
                  <td>
                    <MarkerTexturePreview label={`${name} texture`} source={upload ?? type} />
                  </td>
                  <td className="name">{name}</td>
                  <td>
                    <PickSheetButton label={`${upload ? 'Replace' : 'Upload'} the texture for ${name}`} replace={!!upload} onPicked={(sheet) => setPicked({ type, sheet })} onError={onError} />
                  </td>
                  <td className="reset">
                    <button className="icon small" aria-label={`Back to default for ${name}`} title="Back to default" disabled={!upload} onClick={() => void save(type, null)}>
                      <RotateCcw size={12} />
                    </button>
                  </td>
                </tr>
                {picked?.type === type && (
                  <tr>
                    <td colSpan={4}>
                      <div role="group" aria-label={`New texture for ${name}`}>
                        <TextureSheetFields sheet={picked.sheet} onChange={(sheet) => setPicked({ type, sheet })} />
                        <div className="row">
                          <button className="primary" disabled={!draft?.ok} onClick={() => draft?.ok && void save(type, draft.upload)}>
                            Save
                          </button>
                          <button onClick={() => setPicked(null)}>Cancel</button>
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

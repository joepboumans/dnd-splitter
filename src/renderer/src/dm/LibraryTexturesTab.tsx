import { RotateCcw } from 'lucide-react'
import { Fragment, useState } from 'react'
import { DAMAGE_TYPES, type DamageType } from '../../../core/areaEffects'
import { capitalise } from '../../../core/library'
import { defaultTexture, uploadFromDraft, type BuiltInMarkerTexture, type NewMarkerTexture, type SheetDraft } from '../../../core/markerTexture'
import type { DmViewModel } from '../../../core/types'
import type { LibraryView } from '../../../shared/api'
import { api } from '../api'
import { BuiltInTextureFields } from './BuiltInTextureFields'
import { useDirty } from './dialogs'
import { MarkerTexturePreview, PickSheetButton, TextureSheetFields } from './TextureSheet'

/**
 * The Library drawer's Textures tab (#286): each damage type with its Marker Texture animating, a built-in one and its
 * colour to choose (#451), Upload… or Replace… to use a PNG sprite sheet, and ↺ to go back to the default. A picked
 * sheet opens the upload box under its row.
 */
export function LibraryTexturesTab({
  textures,
  onChanged,
  onError,
  onDirtyChange,
}: {
  /** The Marker Textures chosen for damage types, by the Library or the open Project. */
  textures: DmViewModel['markerTextures']['damageTypes']
  onChanged: (library: LibraryView) => void
  /** Shows what went wrong; null takes it away again. */
  onError: (error: string | null) => void
  onDirtyChange: (dirty: boolean) => void
}) {
  const [picked, setPicked] = useState<{ type: DamageType; sheet: SheetDraft } | null>(null)
  /** A colour being picked, which only the preview shows until the picker closes. */
  const [trying, setTrying] = useState<{ type: DamageType; texture: BuiltInMarkerTexture } | null>(null)
  useDirty(picked !== null, onDirtyChange)
  const draft = picked && uploadFromDraft(picked.sheet)

  const save = async (damageType: DamageType, texture: NewMarkerTexture | null) => {
    const response = await api.library({ type: 'setMarkerTexture', damageType, texture })
    setTrying(null)
    if (!response.ok) return onError(response.error)
    if (picked?.type === damageType) setPicked(null)
    onChanged(response.library)
  }

  const choose = (damageType: DamageType, texture: BuiltInMarkerTexture | null) => {
    // Its default in the original colour is no choice: Back to default would have nothing to do.
    const isDefault = texture?.builtIn === defaultTexture(damageType)?.builtIn && !texture?.colour
    void save(damageType, isDefault ? null : texture)
  }

  return (
    <div className="library-table library-textures">
      <p className="muted small">The animated outline of Effect Markers, by damage type. Choose any built-in one, in its original colour or yours: it starts at the edge of the marker’s area and reaches outward. Your colour also fills markers still in their default colour. Or upload your own as a PNG with its frames in one row or one column: it lies over that edge. Kept in the Library, for every Project.</p>
      <table aria-label="Marker Textures">
        <tbody>
          {DAMAGE_TYPES.map((type) => {
            const name = capitalise(type)
            const chosen = textures[type]
            const upload = !!chosen && 'image' in chosen
            return (
              <Fragment key={type}>
                <tr>
                  <td>
                    <MarkerTexturePreview label={`${name} texture`} source={trying?.type === type ? trying.texture : (chosen ?? type)} />
                  </td>
                  <td>
                    <div className="texture-name">
                      <span className="name">{name}</span>
                      <PickSheetButton label={`${upload ? 'Replace' : 'Upload'} the texture for ${name}`} replace={upload} onPicked={(sheet) => setPicked({ type, sheet })} onError={onError} />
                      <button className="icon small reset" aria-label={`Back to default for ${name}`} title="Back to default" disabled={!chosen} onClick={() => void save(type, null)}>
                        <RotateCcw size={12} />
                      </button>
                    </div>
                    <BuiltInTextureFields of={name} texture={chosen ?? defaultTexture(type)} plain={!defaultTexture(type)} onInput={(texture) => setTrying({ type, texture })} onChange={(texture) => choose(type, texture)} />
                  </td>
                </tr>
                {picked?.type === type && (
                  <tr>
                    <td colSpan={2}>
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

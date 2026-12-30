import { ArrowCounterClockwiseIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import type { DamageType } from '../../../core/areaEffects'
import { capitalise } from '../../../core/library'
import { defaultTexture, isBuiltIn, isUpload, PUT_BACK, uploadFromDraft, type BuiltInMarkerTexture, type MarkerTexture, type NewMarkerTexture, type PutBackToDefault, type SheetDraft } from '../../../core/markerTexture'
import type { LibraryCommand, LibraryView } from '../../../shared/api'
import { api } from '../api'
import { BuiltInTextureFields } from './BuiltInTextureFields'
import { useDirty } from './dialogs'
import { MarkerTexturePreview, PickSheetButton, TextureSheetFields } from './TextureSheet'

/** What a damage type is drawn with, in a word or two, for its row in the Vault. */
export function textureSummary(chosen: MarkerTexture | undefined): string {
  if (!chosen) return 'Default'
  return isBuiltIn(chosen) ? `${capitalise(chosen.builtIn)}${chosen.colour ? ', your colour' : ''}` : 'Your upload'
}

/**
 * A damage type's Marker Texture (#286) in its Item window: it animates, with a built-in one and its colour to choose (#451),
 * Upload… or Replace… to use a PNG sprite sheet, and ↺ to go back to the default. An upload stays among the choices while a
 * built-in one is chosen (#447). Every choice counts at once, but a picked sheet, which waits for Save.
 */
export function MarkerTextureCard({ type, chosen, kept, onChanged, onError, onDirtyChange }: {
  type: DamageType
  /** The Marker Texture chosen for it, by the Library or the open Project; undefined for its default. */
  chosen: MarkerTexture | undefined
  /** Whether an upload is kept for it while another is chosen. */
  kept: boolean
  onChanged: (library: LibraryView) => void
  onError: (error: string) => void
  onDirtyChange: (dirty: boolean) => void
}) {
  const [sheet, setSheet] = useState<SheetDraft | null>(null)
  /** A colour being picked, which only the preview shows until the picker closes. */
  const [trying, setTrying] = useState<BuiltInMarkerTexture | null>(null)
  /** Why the picked file can't be used. */
  const [pickError, setPickError] = useState<string | null>(null)
  useDirty(sheet !== null, onDirtyChange)
  const draft = sheet && uploadFromDraft(sheet)
  const name = capitalise(type)
  const byDefault = defaultTexture(type)
  const hasUpload = isUpload(chosen) || kept

  const edit = async (command: Extract<LibraryCommand, { type: 'setMarkerTexture' | 'chooseKeptUpload' }>) => {
    const response = await api.library(command)
    setTrying(null)
    if (!response.ok) return onError(response.error)
    setSheet(null)
    onChanged(response.library)
  }
  const save = (texture: NewMarkerTexture | PutBackToDefault | null) => void edit({ type: 'setMarkerTexture', damageType: type, texture })

  return (
    <div className="library-details marker-texture" aria-label={`${name} Marker Texture`}>
      <div className="row wrap">
        <PickSheetButton label={`${hasUpload ? 'Replace' : 'Upload'} the texture for ${name}`} replace={hasUpload} onPicked={setSheet} onError={setPickError} />
        <button className="icon" aria-label={`Back to default for ${name}`} title="Back to default" disabled={!chosen && !kept} onClick={() => save(null)}>
          <ArrowCounterClockwiseIcon size={14} />
        </button>
      </div>
      {pickError && (
        <p className="small error" role="alert">
          {pickError}
        </p>
      )}
      {sheet && (
        <div role="group" aria-label={`New texture for ${name}`}>
          <TextureSheetFields sheet={sheet} onChange={setSheet} />
          <div className="row">
            <button className="primary" disabled={!draft?.ok} onClick={() => draft?.ok && save(draft.upload)}>
              Save
            </button>
            <button onClick={() => setSheet(null)}>Cancel</button>
          </div>
        </div>
      )}
      <h3>{name}</h3>
      <MarkerTexturePreview label={`${name} texture`} source={trying ?? chosen ?? type} />
      <BuiltInTextureFields
        of={name}
        texture={chosen ?? byDefault}
        plain={!byDefault}
        onInput={setTrying}
        // Its default in the original colour is the default put back, but unlike with Back to default its upload is kept.
        onChange={(texture) => save(texture?.builtIn === byDefault?.builtIn && !texture?.colour ? PUT_BACK : texture)}
        onKeptUpload={kept ? () => void edit({ type: 'chooseKeptUpload', damageType: type }) : undefined}
      />
      <p className="muted small">
        The animated outline of Effect Markers with this damage type. A built-in one starts at the edge of the marker’s area and reaches outward; your colour also fills markers still in their default colour. Your own is a PNG with its frames in one row or one column: it lies over that edge, and stays in the list as Your upload until you
        replace it or go back to the default with ↺. Kept in the Library, for every Project.
      </p>
    </div>
  )
}

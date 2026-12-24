import { createContext, useContext, useState } from 'react'
import { AREA_SHAPES, DAMAGE_TYPES, damageColour, type AreaShape } from '../../../core/areaEffects'
import { capitalise, type Spell } from '../../../core/library'
import { defaultTexture, isBuiltIn, isUpload, PUT_BACK, uploadFromDraft, type BuiltInMarkerTexture, type ChosenMarkerTextures, type SheetDraft } from '../../../core/markerTexture'
import { blankSpellDraft, draftFromSpell, spellFromDraft, type EditedSpellFields, type SpellDraft } from '../../../core/spellDraft'
import type { LibraryView } from '../../../shared/api'
import { api } from '../api'
import { BuiltInTextureFields } from './BuiltInTextureFields'
import { MarkerTexturePreview, PickSheetButton, TextureSheetFields } from './TextureSheet'
import { useDirty } from './dialogs'
import { EditorField } from './StatBlockEditor'

/** What `size` means for each shape, shown next to the field. */
const SIZE_HINTS: Record<AreaShape, string> = {
  sphere: 'radius',
  cone: 'length',
  line: 'length',
  cube: 'side',
  cylinder: 'radius',
}

/** Where a Spell's Marker Texture comes from. */
const TEXTURE_CHOICES = { damageType: 'From damage type', builtIn: 'Built-in', own: 'Own' } as const
type TextureChoice = keyof typeof TEXTURE_CHOICES

export const NO_TEXTURES: ChosenMarkerTextures['spells'] = {}
/** The Spells' own Marker Textures drawn now, for editing one that only the open Project has a texture for (#447). */
export const SpellTexturesContext = createContext(NO_TEXTURES)

/**
 * Creates one of the DM's own Spells (ADR-0022), or edits one, in the Library drawer. Every change is checked the way
 * loading checks the Library, and Save stays off while something is wrong, so the Library never becomes unreadable.
 */
export function SpellEditor({
  spell,
  builtIn = false,
  onSaved,
  onCancel,
  onDirtyChange,
}: {
  /** The Spell to edit, or null for a new one. */
  spell: Spell | null
  /** `spell` is a built-in one (ADR-0031): Save adds a Library copy with its name, which then replaces it. */
  builtIn?: boolean
  onSaved: (library: LibraryView, id: string) => void
  onCancel: () => void
  /** Whether the draft differs from the Spell it started from, typed or changed with a button. */
  onDirtyChange?: (dirty: boolean) => void
}) {
  const drawn = useContext(SpellTexturesContext)
  /** Its texture when only the open Project has one: shown, so the DM can take it off, but saved only when they change it. */
  const [projectTexture] = useState(() => (spell && !builtIn && !spell.texture && Object.hasOwn(drawn, spell.id) ? drawn[spell.id] : null))
  const [draft, setDraft] = useState<SpellDraft>(() => (spell ? { ...draftFromSpell(spell), ...(builtIn ? { source: '' } : {}), ...(projectTexture ? { texture: projectTexture } : {}) } : blankSpellDraft()))
  const [started] = useState(draft)
  /** The upload it was saved with, which Own uses until `sheet` holds a new one (#286). */
  const savedUpload = isUpload(started.texture) ? started.texture : null
  const startedChoice: TextureChoice = savedUpload ? 'own' : started.texture ? 'builtIn' : 'damageType'
  const [choice, setChoice] = useState(startedChoice)
  const [sheet, setSheet] = useState<SheetDraft | null>(null)
  /** Its built-in choice (#452), kept while the DM looks at another; null until they first choose Built-in. */
  const [builtInTexture, setBuiltInTexture] = useState<BuiltInMarkerTexture | null>(isBuiltIn(started.texture) ? started.texture : null)
  /** A colour being picked, which only the preview shows until the picker closes. */
  const [trying, setTrying] = useState<BuiltInMarkerTexture | null>(null)
  const own = choice === 'own'
  const chosen: SpellDraft = { ...draft, texture: own ? savedUpload : choice === 'builtIn' ? builtInTexture : null }
  const dirty = JSON.stringify(chosen) !== JSON.stringify(started) || choice !== startedChoice || (own && sheet !== null)
  useDirty(dirty, onDirtyChange)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (patch: Partial<SpellDraft>) => setDraft((d) => ({ ...d, ...patch }))
  const choose = (next: TextureChoice) => {
    setChoice(next)
    // Starts as what the marker would have anyway, or flames where that is a plain line.
    if (next === 'builtIn' && !builtInTexture) setBuiltInTexture((draft.damageType && defaultTexture(draft.damageType)) || { builtIn: 'fire' })
  }
  const result = spellFromDraft(chosen)
  const upload = own && sheet ? uploadFromDraft(sheet) : null
  const textureReady = !own || (upload ? upload.ok : savedUpload !== null)

  const save = async () => {
    if (!result.ok || !textureReady) return
    const texture = upload?.ok ? { texture: upload.upload } : {}
    const { texture: chosenTexture, ...fields } = result.spell
    const untouched = projectTexture && JSON.stringify(chosenTexture) === JSON.stringify(projectTexture)
    // One it had and has no more is put back to From damage type for good; one the Project still gives is no choice.
    const edited: EditedSpellFields = { ...fields, ...(chosenTexture && !untouched ? { texture: chosenTexture } : !chosenTexture && started.texture ? { texture: PUT_BACK } : {}) }
    setBusy(true)
    setSaveError(null)
    try {
      const response = spell && !builtIn ? await api.library({ type: 'updateSpell', spellId: spell.id, spell: edited, ...texture }) : await api.library({ type: 'createSpell', spell: edited, ...texture })
      if (!response.ok) throw new Error(response.error)
      onSaved(response.library, response.id)
    } catch (error) {
      setSaveError((error as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      className="stat-block-editor"
      aria-label={spell ? `Edit ${spell.name}` : 'New Spell'}
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <h3>{spell ? `Edit ${spell.name}` : 'New Spell'}</h3>
      <EditorField label="Name">
        <input aria-label="Name" value={draft.name} onChange={(e) => set({ name: e.target.value })} />
      </EditorField>
      <EditorField label="Shape">
        <select aria-label="Shape" value={draft.shape} onChange={(e) => set({ shape: e.target.value as AreaShape })}>
          {AREA_SHAPES.map((shape) => (
            <option key={shape} value={shape}>
              {capitalise(shape)}
            </option>
          ))}
        </select>
      </EditorField>
      <div className="editor-pair">
        <EditorField label={`Size (ft, ${SIZE_HINTS[draft.shape]})`}>
          <input aria-label="Size in feet" inputMode="numeric" value={draft.size} placeholder="20" onChange={(e) => set({ size: e.target.value })} />
        </EditorField>
        {draft.shape === 'line' && (
          <EditorField label="Width (ft)">
            <input aria-label="Width in feet" inputMode="numeric" value={draft.width} placeholder="5" onChange={(e) => set({ width: e.target.value })} />
          </EditorField>
        )}
      </div>
      <EditorField label="Damage type">
        <span className="token-swatch" style={{ background: damageColour(draft.damageType || undefined) }} />
        <select aria-label="Damage type" value={draft.damageType} onChange={(e) => set({ damageType: e.target.value as SpellDraft['damageType'] })}>
          <option value="">None</option>
          {DAMAGE_TYPES.map((type) => (
            <option key={type} value={type}>
              {capitalise(type)}
            </option>
          ))}
        </select>
      </EditorField>
      <EditorField label="Texture">
        <div className="segmented texture-choice" role="group" aria-label="Texture">
          {(Object.keys(TEXTURE_CHOICES) as TextureChoice[]).map((c) => (
            <button key={c} type="button" aria-pressed={choice === c} className={choice === c ? 'active' : ''} onClick={() => choose(c)}>
              {TEXTURE_CHOICES[c]}
            </button>
          ))}
        </div>
      </EditorField>
      {choice === 'builtIn' && builtInTexture && (
        <div className="texture-own">
          <MarkerTexturePreview label="Its own texture" source={trying ?? builtInTexture} />
          <BuiltInTextureFields
            of="this Spell"
            texture={builtInTexture}
            plain={false}
            onInput={setTrying}
            onChange={(texture) => {
              setTrying(null)
              setBuiltInTexture(texture)
            }}
          />
        </div>
      )}
      {own && (
        <div className="texture-own">
          <div className="row">
            {!sheet && savedUpload && <MarkerTexturePreview label="Its own texture" source={savedUpload} />}
            <PickSheetButton replace={!!(sheet || savedUpload)} onPicked={setSheet} onError={setSaveError} />
          </div>
          {sheet ? <TextureSheetFields sheet={sheet} onChange={setSheet} /> : !savedUpload && <p className="muted small">Upload a PNG, or choose From damage type or Built-in.</p>}
        </div>
      )}
      <EditorField label="Duration">
        <input aria-label="Duration" value={draft.duration} placeholder="Up to 1 minute" onChange={(e) => set({ duration: e.target.value })} />
      </EditorField>
      <div className="row">
        <button type="button" className="toggle concentration" aria-pressed={draft.concentration} onClick={() => set({ concentration: !draft.concentration })}>
          Concentration
        </button>
      </div>
      <EditorField label="Source">
        <input aria-label="Source" value={draft.source} placeholder="Such as XPHB; blank for your own" onChange={(e) => set({ source: e.target.value })} />
      </EditorField>
      <label className="editor-notes">
        <span className="muted">Text</span>
        <textarea aria-label="Text" rows={3} value={draft.text} onChange={(e) => set({ text: e.target.value })} />
      </label>

      {!result.ok && (
        <p className="small error" role="alert">
          {result.error}
        </p>
      )}
      {saveError && <p className="small error">{saveError}</p>}
      <div className="row">
        <button type="submit" className="primary" disabled={!result.ok || !textureReady || busy}>
          Save
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}

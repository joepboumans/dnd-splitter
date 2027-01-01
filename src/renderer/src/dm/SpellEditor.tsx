import { createContext, useContext, useState } from 'react'
import { AREA_SHAPES, DAMAGE_TYPES, damageColour, type AreaShape } from '../../../core/areaEffects'
import { capitalise, type Spell } from '../../../core/library'
import { defaultTexture, isBuiltIn, isUpload, uploadFromDraft, type BuiltInMarkerTexture, type ChosenMarkerTextures, type SheetDraft } from '../../../core/markerTexture'
import { blankSpellDraft, draftFromSpell, editedSpell, spellFromDraft, type SpellDraft } from '../../../core/spellDraft'
import { api } from '../api'
import { BuiltInTextureFields } from './BuiltInTextureFields'
import { levelName } from './characterSheetParts'
import { MarkerTexturePreview, PickSheetButton, TextureSheetFields } from './TextureSheet'
import { markerColour } from './mapColoursContext'
import { useDirty } from './dialogs'
import { EditorField, EditorForm, type EditorProps } from './EditorForm'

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

/** A cantrip is level 0. */
const SPELL_LEVELS = Array.from({ length: 10 }, (_, level) => level)

/** The details the DM types, as on the Spell's card (`spellLines`), each with an example. */
const DETAILS = [
  ['Casting time', 'castingTime', '1 action'],
  ['Range', 'range', '120 ft'],
  ['Save', 'save', 'Dex'],
  ['Duration', 'duration', 'Up to 1 minute'],
] as const

export const NO_TEXTURES: ChosenMarkerTextures['spells'] = {}
/** The Spells' own Marker Textures drawn now, for editing one that only the open Project has a texture for (#447). */
export const SpellTexturesContext = createContext(NO_TEXTURES)

/**
 * Creates one of the DM's own Spells (ADR-0022), or edits one, in an Item window. Every change is checked the way
 * loading checks the Library, and Save stays off while something is wrong, so the Library never becomes unreadable.
 */
export function SpellEditor({
  spell,
  builtIn = false,
  update,
  onSaved,
  onCancel,
  onDirtyChange,
}: EditorProps & {
  /** The Spell to edit, or null for a new one. */
  spell: Spell | null
  /** `spell` is a built-in one (ADR-0031): Save adds a Library copy with its name, which then replaces it. */
  builtIn?: boolean
}) {
  const drawn = useContext(SpellTexturesContext)
  const [draft, setDraft] = useState<SpellDraft>(() => {
    if (!spell) return blankSpellDraft()
    if (builtIn) return { ...draftFromSpell(spell), source: '' }
    // One only the open Project has is shown too, so the DM can take it off (`editedSpell`).
    return { ...draftFromSpell(spell), texture: spell.texture ?? (Object.hasOwn(drawn, spell.id) ? drawn[spell.id] : null) }
  })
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
  /** Without an area there is no Effect Marker to have a texture: no choice shows, and it keeps what it had. */
  const textured = draft.shape !== ''
  const own = textured && choice === 'own'
  const chosen: SpellDraft = { ...draft, texture: !textured ? started.texture : own ? savedUpload : choice === 'builtIn' ? builtInTexture : null }
  const dirty = JSON.stringify(chosen) !== JSON.stringify(started) || (textured && choice !== startedChoice) || (own && sheet !== null)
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
    const edited = editedSpell(result.spell, started.texture, !update)
    setBusy(true)
    setSaveError(null)
    try {
      const response = update ? await api.library({ type: 'updateSpell', spellId: update, spell: edited, ...texture }) : await api.library({ type: 'createSpell', spell: edited, ...texture })
      if (!response.ok) throw new Error(response.error)
      onSaved(response.library, response.id)
    } catch (error) {
      setSaveError((error as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <EditorForm label={spell ? `Edit ${spell.name}` : 'New Spell'} isNew={!spell} problem={result.ok ? null : result.error} error={saveError} saveOff={!textureReady || busy} onSave={() => void save()} onCancel={onCancel}>
      <EditorField label="Name">
        <input aria-label="Name" value={draft.name} onChange={(e) => set({ name: e.target.value })} />
      </EditorField>
      <EditorField label="Level">
        <select aria-label="Level" value={draft.level} onChange={(e) => set({ level: e.target.value })}>
          <option value="">Unknown</option>
          {SPELL_LEVELS.map((level) => (
            <option key={level} value={level}>
              {levelName(level)}
            </option>
          ))}
        </select>
      </EditorField>
      <EditorField label="Shape">
        <select aria-label="Shape" value={draft.shape} onChange={(e) => set({ shape: e.target.value as SpellDraft['shape'] })}>
          <option value="">No area</option>
          {AREA_SHAPES.map((shape) => (
            <option key={shape} value={shape}>
              {capitalise(shape)}
            </option>
          ))}
        </select>
      </EditorField>
      {draft.shape && (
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
      )}
      <EditorField label="Damage type">
        <span className="token-swatch" style={{ background: markerColour(damageColour(draft.damageType || undefined)) }} />
        <select aria-label="Damage type" value={draft.damageType} onChange={(e) => set({ damageType: e.target.value as SpellDraft['damageType'] })}>
          <option value="">None</option>
          {DAMAGE_TYPES.map((type) => (
            <option key={type} value={type}>
              {capitalise(type)}
            </option>
          ))}
        </select>
      </EditorField>
      {textured && (
        <EditorField label="Texture">
          <div className="segmented texture-choice" role="group" aria-label="Texture">
            {(Object.keys(TEXTURE_CHOICES) as TextureChoice[]).map((c) => (
              <button key={c} type="button" aria-pressed={choice === c} className={choice === c ? 'active' : ''} onClick={() => choose(c)}>
                {TEXTURE_CHOICES[c]}
              </button>
            ))}
          </div>
        </EditorField>
      )}
      {textured && choice === 'builtIn' && builtInTexture && (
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
      {DETAILS.map(([label, key, example]) => (
        <EditorField key={key} label={label}>
          <input aria-label={label} value={draft[key]} placeholder={example} onChange={(e) => set({ [key]: e.target.value })} />
        </EditorField>
      ))}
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
    </EditorForm>
  )
}

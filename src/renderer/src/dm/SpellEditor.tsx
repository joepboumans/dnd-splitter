import { useEffect, useState } from 'react'
import { AREA_SHAPES, DAMAGE_TYPES, damageColour, type AreaShape } from '../../../core/areaEffects'
import { capitalise, type Spell } from '../../../core/library'
import { uploadFromDraft, type SheetDraft } from '../../../core/markerTexture'
import { blankSpellDraft, draftFromSpell, spellFromDraft, type SpellDraft } from '../../../core/spellDraft'
import type { LibraryView } from '../../../shared/api'
import { api } from '../api'
import { MarkerTexturePreview, pickSheet, TextureSheetFields } from './TextureSheet'
import { EditorField } from './StatBlockEditor'

/** What `size` means for each shape, shown next to the field. */
const SIZE_HINTS: Record<AreaShape, string> = {
  sphere: 'radius',
  cone: 'length',
  line: 'length',
  cube: 'side',
  cylinder: 'radius',
}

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
  const [draft, setDraft] = useState<SpellDraft>(() => (spell ? { ...draftFromSpell(spell), ...(builtIn ? { source: '' } : {}) } : blankSpellDraft()))
  const [started] = useState(draft)
  /** Whether it has its own Marker Texture (#286): the saved one in the draft, or `sheet` once the DM uploads one. */
  const [own, setOwn] = useState(draft.texture !== null)
  const [sheet, setSheet] = useState<SheetDraft | null>(null)
  const dirty = JSON.stringify(draft) !== JSON.stringify(started) || own !== (started.texture !== null) || (own && sheet !== null)
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange])
  const [saveError, setSaveError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (patch: Partial<SpellDraft>) => setDraft((d) => ({ ...d, ...patch }))
  const result = spellFromDraft(own ? draft : { ...draft, texture: null })
  const upload = own && sheet ? uploadFromDraft(sheet) : null
  const textureReady = !own || (upload ? upload.ok : draft.texture !== null)

  const pickTexture = async () => {
    setSaveError(null)
    try {
      const picked = await pickSheet()
      if (picked) setSheet(picked)
    } catch (error) {
      setSaveError((error as Error).message)
    }
  }

  const save = async () => {
    if (!result.ok || !textureReady) return
    const texture = upload?.ok ? { texture: upload.upload } : {}
    setBusy(true)
    setSaveError(null)
    try {
      const response = spell && !builtIn ? await api.library({ type: 'updateSpell', spellId: spell.id, spell: result.spell, ...texture }) : await api.library({ type: 'createSpell', spell: result.spell, ...texture })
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
        <div className="segmented" role="group" aria-label="Texture">
          {[false, true].map((choice) => (
            <button key={String(choice)} type="button" aria-pressed={own === choice} className={own === choice ? 'active' : ''} onClick={() => setOwn(choice)}>
              {choice ? 'Own' : 'From damage type'}
            </button>
          ))}
        </div>
      </EditorField>
      {own && (
        <div className="texture-own">
          <div className="row">
            {!sheet && draft.texture && <MarkerTexturePreview label="Its own texture" source={draft.texture} />}
            <button type="button" className="small" title="Upload a PNG sprite sheet, its frames in one row or one column" onClick={() => void pickTexture()}>
              {sheet || draft.texture ? 'Replace…' : 'Upload…'}
            </button>
          </div>
          {sheet ? <TextureSheetFields sheet={sheet} onChange={setSheet} /> : !draft.texture && <p className="muted small">Upload a PNG, or choose From damage type.</p>}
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

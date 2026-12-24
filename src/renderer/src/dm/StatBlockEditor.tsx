import { BooksIcon, PlusIcon, TrashIcon, UserSquareIcon } from '@phosphor-icons/react'
import { useState, type ReactNode } from 'react'
import { FeaturePicker, SCALE_HINT } from './FeaturePicker'
import { ABILITIES, CREATURE_SIZES, DETAIL_LINES, FEATURE_SECTIONS, type DetailLine, type FeatureSection } from '../../../core/library'
import { rescaleDraft, scalingSourceOfDraft } from '../../../core/featureTemplateDraft'
import { canScale, templateOf, type ScalingSource } from '../../../core/featureTemplates'
import { blankDraft, draftFromStatBlock, statBlockFromDraft, type StatBlockDraft } from '../../../core/statBlockDraft'
import type { LibraryStatBlockView, LibraryView } from '../../../shared/api'
import { api } from '../api'
import { useDirty } from './dialogs'
import { SIZE_NAMES } from './StatBlockView'
import { prepareTokenImage } from './tokenImage'

const DETAIL_LABELS: Record<DetailLine, string> = {
  damageVulnerabilities: 'Vulnerabilities',
  damageResistances: 'Resistances',
  damageImmunities: 'Immunities',
  conditionImmunities: 'Condition imm.',
  senses: 'Senses',
  languages: 'Languages',
  challenge: 'Challenge',
}

export const SECTION_LABELS: Record<FeatureSection, string> = {
  traits: 'Traits',
  actions: 'Actions',
  bonusActions: 'Bonus Actions',
  reactions: 'Reactions',
  legendaryActions: 'Legendary Actions',
  lairActions: 'Lair Actions',
}

/** A Token Image the DM picked from a file, already shrunk to WebP (ADR-0012), stored once the Stat Block is saved. */
interface PickedImage {
  fileName: string
  webp: Uint8Array
}

/**
 * Creates a Stat Block, or edits one, in the Library drawer. Every change is checked the way loading checks the
 * Library, and Save stays off while something is wrong, so the Library never becomes unreadable.
 */
export function StatBlockEditor({
  statBlock,
  library,
  onLibraryChange,
  onSaved,
  onCancel,
  onDirtyChange,
}: {
  /** The Stat Block to edit, or null for a new one. */
  statBlock: LibraryStatBlockView | null
  /** The whole Library, whose Features and Feature Templates "Add from Library…" offers (ADR-0019). */
  library: LibraryView
  /** A change made from the editor that leaves it open, such as "Save as template". */
  onLibraryChange: (library: LibraryView) => void
  onSaved: (library: LibraryView, id: string) => void
  onCancel: () => void
  /** Whether the draft differs from the Stat Block it started from, typed or changed with a button. */
  onDirtyChange?: (dirty: boolean) => void
}) {
  const [draft, setDraft] = useState<StatBlockDraft>(() => (statBlock ? draftFromStatBlock(statBlock) : blankDraft()))
  const [picked, setPicked] = useState<PickedImage | null>(null)
  const [started] = useState(draft)
  const dirty = picked !== null || JSON.stringify(draft) !== JSON.stringify(started)
  useDirty(dirty, onDirtyChange)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  /** The section "Add from Library…" was opened from, or null. */
  const [picking, setPicking] = useState<FeatureSection | null>(null)
  // Every change fills templated Features in again from the name, ability scores and challenge (ADR-0019).
  const set = (patch: Partial<StatBlockDraft>) => setDraft((d) => rescaleDraft({ ...d, ...patch }))
  const result = statBlockFromDraft(draft)
  const scaling = scalingSourceOfDraft(draft)
  const scalable = canScale(scaling)
  const templated = FEATURE_SECTIONS.some((section) => draft[section].some((f) => f.template))

  const pickFile = async (file: File | undefined) => {
    if (!file) return
    setSaveError(null)
    try {
      const webp = await prepareTokenImage(new Uint8Array(await file.arrayBuffer()))
      setPicked({ fileName: file.name, webp })
      set({ image: '' })
    } catch (error) {
      setSaveError(`${file.name}: ${(error as Error).message}`)
    }
  }

  const save = async () => {
    if (!result.ok) return
    setBusy(true)
    setSaveError(null)
    try {
      const response = statBlock ? await api.library({ type: 'updateStatBlock', statBlockId: statBlock.id, statBlock: result.statBlock }) : await api.library({ type: 'createStatBlock', statBlock: result.statBlock })
      if (!response.ok) throw new Error(response.error)
      let library = response.library
      if (picked) {
        const stored = await api.storeLibraryImage(response.id, picked.webp)
        if (!stored.ok) throw new Error(`Saved, but the Token Image was not: ${stored.error}`)
        library = stored.library
      }
      onSaved(library, response.id)
    } catch (error) {
      setSaveError((error as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const text = (label: string, field: keyof StatBlockDraft & string, placeholder?: string) => (
    <EditorField label={label}>
      <input aria-label={label} value={draft[field] as string} placeholder={placeholder} onChange={(e) => set({ [field]: e.target.value })} />
    </EditorField>
  )

  return (
    <form
      className="stat-block-editor"
      aria-label={statBlock ? `Edit ${statBlock.name}` : 'New Stat Block'}
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <h3>{statBlock ? `Edit ${statBlock.name}` : 'New Stat Block'}</h3>
      {text('Name', 'name')}
      <EditorField label="Size">
        <select aria-label="Size" value={draft.size} onChange={(e) => set({ size: e.target.value as StatBlockDraft['size'] })}>
          {CREATURE_SIZES.map((size) => (
            <option key={size} value={size}>
              {SIZE_NAMES[size]}
            </option>
          ))}
        </select>
      </EditorField>
      {text('Type', 'type', 'humanoid (goblinoid), neutral evil')}
      {text('Source', 'source', 'MM · p. 166')}
      <div className="editor-pair">
        {text('AC', 'ac')}
        {text('AC note', 'acNote', 'leather armor, shield')}
      </div>
      <div className="editor-pair">
        {text('HP', 'hp')}
        {text('Hit Dice', 'hpFormula', '2d6')}
      </div>
      <div className="editor-pair">
        {text('Speed', 'speed', '30 ft., climb 20 ft.')}
        {text('Initiative bonus', 'initiativeBonus', 'Dex modifier')}
      </div>

      <fieldset className="editor-abilities">
        <legend>Ability scores (all six, or none)</legend>
        {ABILITIES.map((ability) => (
          <label key={ability}>
            <span>{ability.toUpperCase()}</span>
            <input
              aria-label={ability.toUpperCase()}
              inputMode="numeric"
              value={draft.abilities[ability]}
              onChange={(e) => set({ abilities: { ...draft.abilities, [ability]: e.target.value } })}
            />
          </label>
        ))}
      </fieldset>
      {text('Saving throws', 'savingThrows', 'Dex +4, Con +6')}
      {text('Skills', 'skills', 'Stealth +6, Perception +3')}
      {DETAIL_LINES.map((line) => (
        <span key={line}>{text(DETAIL_LABELS[line], line)}</span>
      ))}

      {templated && !scalable && (
        <p className="muted small" role="status">
          {SCALE_HINT}
        </p>
      )}
      {FEATURE_SECTIONS.map((section) => (
        <FeatureList
          key={section}
          label={SECTION_LABELS[section]}
          features={draft[section]}
          onChange={(features) => set({ [section]: features } as Partial<StatBlockDraft>)}
          onPick={() => setPicking(picking === section ? null : section)}
          source={scaling}
        >
          {picking === section && (
            <FeaturePicker
              section={section}
              label={SECTION_LABELS[section]}
              statBlocks={library.statBlocks}
              templates={library.featureTemplates}
              source={scaling}
              onAdd={(features) => {
                set({ [section]: [...draft[section], ...features] } as Partial<StatBlockDraft>)
                setPicking(null)
              }}
              onSaveTemplate={async (template) => {
                const response = await api.library({ type: 'saveFeatureTemplate', index: null, entry: template })
                if (!response.ok) return response.error
                onLibraryChange(response.library)
                return null
              }}
              onClose={() => setPicking(null)}
            />
          )}
        </FeatureList>
      ))}
      {draft.legendaryActions.some((f) => f.name || f.text) && text('Legendary actions per round', 'legendaryActionsPerRound', '3')}

      <EditorField label="Colour">
        {/* Not a Theme role: a Token colour, grey until the DM picks one. */}
        <input type="color" aria-label="Colour" value={draft.colour || '#808080'} onChange={(e) => set({ colour: e.target.value })} />
        {draft.colour && (
          <button type="button" className="small" onClick={() => set({ colour: '' })}>
            None
          </button>
        )}
      </EditorField>
      <EditorField label="Token Image">
        <input
          aria-label="Token Image URL"
          placeholder="https://… or pick a file"
          value={picked ? picked.fileName : draft.image}
          disabled={!!picked}
          onChange={(e) => set({ image: e.target.value })}
        />
        <label className="button icon" title="Pick an image file">
          <UserSquareIcon size={16} />
          <input type="file" accept="image/*" aria-label="Token Image file" hidden onChange={(e) => void pickFile(e.target.files?.[0])} />
        </label>
        {(picked || draft.image) && (
          <button
            type="button"
            className="small"
            onClick={() => {
              setPicked(null)
              set({ image: '' })
            }}
          >
            Remove
          </button>
        )}
      </EditorField>
      <p className="muted small">A web image is downloaded and shrunk into the Library when you save.</p>
      <label className="editor-notes">
        <span className="muted">Notes</span>
        <textarea aria-label="Notes" rows={3} value={draft.text} onChange={(e) => set({ text: e.target.value })} />
      </label>

      {!result.ok && (
        <p className="small error" role="alert">
          {result.error}
        </p>
      )}
      {saveError && <p className="small error">{saveError}</p>}
      <div className="row">
        <button type="submit" className="primary" disabled={!result.ok || busy}>
          Save
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}

/** One labelled field of a Library editor (a Stat Block's or a Spell's). */
export function EditorField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="field editor-field">
      <span>{label}</span>
      {children}
    </div>
  )
}

function FeatureList({
  label,
  features,
  onChange,
  onPick,
  source,
  children,
}: {
  label: string
  /** The monster being edited, which "Make template" works a plain Feature's template out from. */
  source: ScalingSource
  features: StatBlockDraft['traits']
  onChange: (features: StatBlockDraft['traits']) => void
  /** Opens "Add from Library…" for this section. */
  onPick: () => void
  /** The picker, while it is open for this section. */
  children?: ReactNode
}) {
  const change = (index: number, patch: Partial<StatBlockDraft['traits'][number]>) => onChange(features.map((f, i) => (i === index ? { ...f, ...patch } : f)))
  return (
    <fieldset className="editor-features" aria-label={label}>
      <legend>{label}</legend>
      {features.map((feature, index) => (
        <div key={index} className="editor-feature">
          <div className="row">
            <input aria-label={`${label} ${index + 1} name`} placeholder="Name" value={feature.name} onChange={(e) => change(index, { name: e.target.value })} />
            <button
              type="button"
              className="icon"
              aria-label={`Remove ${label} ${index + 1}`}
              onClick={() => onChange(features.filter((_, i) => i !== index))}
            >
              <TrashIcon size={14} />
            </button>
          </div>
          {feature.template !== undefined ? (
            <>
              <textarea
                aria-label={`${label} ${index + 1} template`}
                rows={2}
                value={feature.template}
                onChange={(e) => change(index, { template: e.target.value })}
              />
              <p className="feature-preview muted" aria-label={`${label} ${index + 1} text`}>
                {feature.text}
              </p>
              <button
                type="button"
                className="small"
                aria-label={`Detach ${label} ${index + 1}`}
                title="Keep this wording as plain text, no longer scaled"
                onClick={() => change(index, { template: undefined })}
              >
                Detach
              </button>
            </>
          ) : (
            <>
              <textarea aria-label={`${label} ${index + 1} text`} rows={2} value={feature.text} onChange={(e) => change(index, { text: e.target.value })} />
              {feature.text.trim() && (
                <button
                  type="button"
                  className="small"
                  aria-label={`Make template of ${label} ${index + 1}`}
                  title="Scale this Feature with the ability scores, challenge and name"
                  onClick={() => change(index, { template: templateOf(feature.text, source) })}
                >
                  Make template
                </button>
              )}
            </>
          )}
        </div>
      ))}
      <div className="row">
        <button type="button" className="small" onClick={() => onChange([...features, { name: '', text: '' }])}>
          <PlusIcon size={12} /> Add
        </button>
        <button type="button" className="small" onClick={onPick} aria-label={`Add ${label} from Library`}>
          <BooksIcon size={12} /> Add from Library…
        </button>
      </div>
      {children}
    </fieldset>
  )
}

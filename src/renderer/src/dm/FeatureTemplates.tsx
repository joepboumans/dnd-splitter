import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { fillTemplate } from '../../../core/featureTemplates'
import { FEATURE_SECTIONS, type FeatureSection } from '../../../core/library'
import { validateFeatureTemplate, type LibraryFeatureTemplate } from '../../../core/libraryFeatureTemplates'
import type { LibraryView } from '../../../shared/api'
import { api } from '../api'
import { EditorField, SECTION_LABELS } from './StatBlockEditor'

/** The monster a template is previewed on while it is written, as it is not added to one yet. */
const EXAMPLE = { name: 'Monster', abilities: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 10 }, challenge: '2' }
const EXAMPLE_NOTE = 'Example: CR 2, Str 16, Dex 14, Con 14, Int 10, Wis 12, Cha 10'

/**
 * The Library drawer's part for the DM's own Feature Templates (ADR-0019): create, edit and delete them. Editing or
 * deleting one never changes monsters that already used it; each keeps its own copy.
 */
export function FeatureTemplatesSection({ library, onChanged }: { library: LibraryView; onChanged: (library: LibraryView) => void }) {
  const [selected, setSelected] = useState<number | null>(null)
  /** The template being edited, 'new' while creating one, or null. */
  const [editing, setEditing] = useState<number | 'new' | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => setConfirmDelete(false), [selected])
  const templates = library.featureTemplates
  const current = templates.find((t) => t.index === selected) ?? null

  const remove = async (index: number) => {
    const response = await api.deleteFeatureTemplate(index)
    if (!response.ok) return setError(response.error)
    setSelected(null)
    onChanged(response.library)
  }

  return (
    <section className="library-feature-templates" aria-label="Feature Templates">
      <div className="row">
        <h3>{`Feature Templates (${templates.length})`}</h3>
        <button className="icon" aria-label="New Feature Template" onClick={() => setEditing('new')} title="New Feature Template">
          <Plus size={16} />
        </button>
      </div>
      {editing !== null ? (
        <FeatureTemplateEditor
          key={editing}
          template={editing === 'new' ? null : (templates.find((t) => t.index === editing) ?? null)}
          onSaved={(changed) => {
            setEditing(null)
            onChanged(changed)
          }}
          onCancel={() => setEditing(null)}
        />
      ) : (
        <>
          {templates.length === 0 && <p className="muted small">No Feature Templates of your own yet. Make one with +, or keep one with "Save as template" in a Stat Block's "Add from Library…".</p>}
          <ul className="list">
            {templates.map((t) => (
              <li key={t.index} className={t.index === selected ? 'selected' : undefined}>
                <span className="name" onClick={() => setSelected(t.index === selected ? null : t.index)} title="Click to see the template">
                  {t.name}
                </span>
                <span className="muted small">{SECTION_LABELS[t.section]}</span>
              </li>
            ))}
          </ul>
          {current && (
            <div className="library-details" aria-label={`${current.name} Feature Template`}>
              <div className="row">
                <button onClick={() => setEditing(current.index)} aria-label={`Edit ${current.name} template`}>
                  <Pencil size={14} /> Edit
                </button>
                {confirmDelete ? (
                  <>
                    <button className="danger" onClick={() => void remove(current.index)}>
                      Delete {current.name}
                    </button>
                    <button onClick={() => setConfirmDelete(false)}>Keep</button>
                  </>
                ) : (
                  <button
                    className="danger icon"
                    onClick={() => setConfirmDelete(true)}
                    aria-label={`Delete ${current.name} template`}
                    title="Remove it from the Library; monsters that used it keep their own copy"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
              <p className="small spell-text">{current.template}</p>
              <p className="small muted">{fillTemplate(current.template, EXAMPLE)}</p>
            </div>
          )}
        </>
      )}
      {error && <p className="small error">{error}</p>}
      {library.featureTemplateErrors.length > 0 && (
        <details className="small">
          <summary className="error">{`${library.featureTemplateErrors.length} Feature Template${library.featureTemplateErrors.length === 1 ? '' : 's'} skipped`}</summary>
          <ul className="list compact">
            {library.featureTemplateErrors.map((e) => (
              <li key={e.index}>
                <span>{e.label}</span>
                <span className="muted">{e.message}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}

function FeatureTemplateEditor({ template, onSaved, onCancel }: { template: LibraryFeatureTemplate | null; onSaved: (library: LibraryView) => void; onCancel: () => void }) {
  const [name, setName] = useState(template?.name ?? '')
  const [section, setSection] = useState<FeatureSection>(template?.section ?? 'actions')
  const [text, setText] = useState(template?.template ?? '')
  const [saveError, setSaveError] = useState<string | null>(null)
  const fields = { name, section, template: text, ...(template?.effect ? { effect: template.effect } : {}) }
  const checked = validateFeatureTemplate(fields)
  const label = template ? `Edit ${template.name} template` : 'New Feature Template'

  const save = async () => {
    if (typeof checked === 'string') return
    const response = await api.saveFeatureTemplate(template?.index ?? null, checked)
    if (response.ok) onSaved(response.library)
    else setSaveError(response.error)
  }

  return (
    <form
      className="stat-block-editor"
      aria-label={label}
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <EditorField label="Name">
        <input aria-label="Template name" value={name} onChange={(e) => setName(e.target.value)} />
      </EditorField>
      <EditorField label="Section">
        <select aria-label="Template section" value={section} onChange={(e) => setSection(e.target.value as FeatureSection)}>
          {FEATURE_SECTIONS.map((s) => (
            <option key={s} value={s}>
              {SECTION_LABELS[s]}
            </option>
          ))}
        </select>
      </EditorField>
      <textarea
        aria-label="Template text"
        rows={4}
        placeholder="Melee Weapon Attack: {atk:str} to hit, reach 5 ft., one target. Hit: {dmg:1d8+str} piercing damage."
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <p className="muted small">{'Placeholders: {atk:str}, {mod:dex}, {dc:con}, {dmg:1d6+str}, {pb}, {name}; finesse is the higher of Str and Dex.'}</p>
      {text.trim() && (
        <p className="small" aria-label="Template preview">
          <span className="muted">{`${EXAMPLE_NOTE}: `}</span>
          {fillTemplate(text, EXAMPLE)}
        </p>
      )}
      {typeof checked === 'string' && (
        <p className="small error" role="alert">
          {checked}
        </p>
      )}
      {saveError && <p className="small error">{saveError}</p>}
      <div className="row">
        <button type="submit" className="primary" disabled={typeof checked === 'string'}>
          Save
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}

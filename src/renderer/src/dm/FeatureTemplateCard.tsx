import { PencilSimpleIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { fillTemplate } from '../../../core/featureTemplates'
import { FEATURE_SECTIONS, type FeatureSection } from '../../../core/library'
import { validateFeatureTemplate, type LibraryFeatureTemplate } from '../../../core/libraryFeatureTemplates'
import type { LibraryView } from '../../../shared/api'
import { api } from '../api'
import { ConfirmDeleteButton } from './ConfirmDeleteButton'
import { useDirty } from './dialogs'
import { EditorField, SECTION_LABELS } from './StatBlockEditor'

/** The monster a template is previewed on while it is written, as it is not added to one yet. */
const EXAMPLE = { name: 'Monster', abilities: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 10 }, challenge: '2' }
const EXAMPLE_NOTE = 'Example: CR 2, Str 16, Dex 14, Con 14, Int 10, Wis 12, Cha 10'

/**
 * One of the DM's own Feature Templates (ADR-0019) as its card in an Item window: its text, filled in for an example, Edit and
 * Delete. Neither changes monsters that already used it; each keeps its own copy.
 */
export function FeatureTemplateDetails({ template, onEdit, onDelete }: { template: LibraryFeatureTemplate; onEdit: () => void; onDelete: () => void }) {
  return (
    <div className="library-details" aria-label={`${template.name} Feature Template`}>
      <div className="row wrap">
        <button onClick={onEdit} aria-label={`Edit ${template.name}`} title="Edit this Feature Template">
          <PencilSimpleIcon size={14} /> Edit
        </button>
        <ConfirmDeleteButton name={template.name} title="Remove it from the Library; monsters that used it keep their own copy" onDelete={onDelete} />
      </div>
      <h3>{template.name}</h3>
      <p className="muted small">{SECTION_LABELS[template.section]}</p>
      <p className="small spell-text">{template.template}</p>
      <p className="small muted">{`${EXAMPLE_NOTE}: ${fillTemplate(template.template, EXAMPLE)}`}</p>
    </div>
  )
}

/** Makes a Feature Template, or edits one. */
export function FeatureTemplateEditor({ template, onSaved, onCancel, onDirtyChange }: { template: LibraryFeatureTemplate | null; onSaved: (library: LibraryView, id: string) => void; onCancel: () => void; onDirtyChange: (dirty: boolean) => void }) {
  const [name, setName] = useState(template?.name ?? '')
  const [section, setSection] = useState<FeatureSection>(template?.section ?? 'actions')
  const [text, setText] = useState(template?.template ?? '')
  const [started] = useState({ name, section, text })
  useDirty(name !== started.name || section !== started.section || text !== started.text, onDirtyChange)
  const [saveError, setSaveError] = useState<string | null>(null)
  const fields = { name, section, template: text, ...(template?.effect ? { effect: template.effect } : {}) }
  const checked = validateFeatureTemplate(fields)
  const label = template ? `Edit ${template.name}` : 'New Feature Template'

  const save = async () => {
    if (typeof checked === 'string') return
    const response = await api.library({ type: 'saveFeatureTemplate', index: template?.index ?? null, entry: checked })
    // A new one goes to the end of the list.
    if (response.ok) onSaved(response.library, String(template?.index ?? Math.max(...response.library.featureTemplates.map((t) => t.index))))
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
      {template && <h3>{label}</h3>}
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

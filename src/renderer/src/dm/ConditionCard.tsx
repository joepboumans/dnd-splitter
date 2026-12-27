import { ArrowCounterClockwiseIcon, PencilSimpleIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import type { ConditionIconTarget, CustomCondition } from '../../../core/conditions'
import type { LibraryResponse, LibraryView } from '../../../shared/api'
import { api } from '../api'
import { IconPreview } from './ConditionIconPreview'
import { ConfirmDeleteButton } from './ConfirmDeleteButton'
import { useDirty } from './dialogs'
import { EditorField } from './StatBlockEditor'
import { prepareConditionIcon } from './tokenImage'

/**
 * A Condition as its card in an Item window: its Condition Icon (ADR-0032), Icon… to upload another and ↺ to go back to
 * the built-in one, or to a Custom Condition's two letters; and a Custom Condition's (ADR-0025) Edit and Delete.
 */
export function ConditionDetails({ name, target, icon, custom, onChanged, onEdit, onDelete }: {
  name: string
  target: ConditionIconTarget
  /** Its uploaded icon; undefined while it has none. */
  icon: string | undefined
  /** The Custom Condition it is, or null for a 5e condition. */
  custom: CustomCondition | null
  onChanged: (response: LibraryResponse) => void
  onEdit: () => void
  onDelete: () => void
}) {
  return (
    <div className="library-details" aria-label={`${name} Condition`}>
      <div className="row wrap">
        {custom && (
          <button onClick={onEdit} aria-label={`Edit ${name}`} title="Edit its description">
            <PencilSimpleIcon size={14} /> Edit
          </button>
        )}
        <button aria-label={`Icon for ${name}`} title={custom ? 'Upload a PNG, WebP or JPEG as its Condition Icon' : 'Upload a PNG, WebP or JPEG in place of the built-in icon'} onClick={() => void uploadIcon(target).then((r) => r && onChanged(r))}>
          Icon…
        </button>
        <button
          className="icon"
          aria-label={custom ? `Remove the icon of ${name}` : `Back to built-in for ${name}`}
          title={custom ? 'Show its two letters again' : 'Back to the built-in icon'}
          disabled={!icon}
          onClick={() => void api.library({ type: 'setConditionIcon', target, webp: null }).then(onChanged)}
        >
          <ArrowCounterClockwiseIcon size={14} />
        </button>
        {custom && <ConfirmDeleteButton name={name} title="Take it off the Library's list; chips already on Combatants stay" onDelete={onDelete} />}
      </div>
      <h3 className="row">
        <IconPreview target={target} icon={icon} /> {name}
      </h3>
      <p className="small">{custom ? custom.description || 'A Custom Condition.' : 'A 5e condition.'}</p>
      <p className="muted small">Players see its icon. Kept in the Library, for every Project.</p>
    </div>
  )
}

/** Makes a Custom Condition, or edits the description of one: its name is what the chips on Combatants know it by. */
export function ConditionEditor({ condition, onSaved, onCancel, onDirtyChange }: {
  /** The Custom Condition to edit, or null for a new one. */
  condition: CustomCondition | null
  onSaved: (library: LibraryView, name: string) => void
  onCancel: () => void
  onDirtyChange: (dirty: boolean) => void
}) {
  const [name, setName] = useState(condition?.name ?? '')
  const [description, setDescription] = useState(condition?.description ?? '')
  useDirty(name !== (condition?.name ?? '') || description !== (condition?.description ?? ''), onDirtyChange)
  const [saveError, setSaveError] = useState<string | null>(null)
  const problem = name.trim() ? null : 'Needs a name'
  const save = async () => {
    const fields = { name: name.trim(), description: description.trim() }
    const response = await api.library(condition ? { type: 'updateCustomCondition', ...fields } : { type: 'addCustomCondition', entry: { name: fields.name, ...(fields.description ? { description: fields.description } : {}) } })
    if (response.ok) onSaved(response.library, fields.name)
    else setSaveError(response.error)
  }
  const label = condition ? `Edit ${condition.name}` : 'New Custom Condition'
  return (
    <form
      className="stat-block-editor"
      aria-label={label}
      onSubmit={(e) => {
        e.preventDefault()
        if (!problem) void save()
      }}
    >
      {condition && <h3>{label}</h3>}
      {!condition && (
        <EditorField label="Name">
          <input aria-label="Name" value={name} placeholder="Such as Hexed" onChange={(e) => setName(e.target.value)} />
        </EditorField>
      )}
      <EditorField label="Description">
        <input aria-label="Description" value={description} placeholder="Optional; shown on its chip" onChange={(e) => setDescription(e.target.value)} />
      </EditorField>
      {problem && (
        <p className="small error" role="alert">
          {problem}
        </p>
      )}
      {saveError && <p className="small error">{saveError}</p>}
      <div className="row">
        <button type="submit" className="primary" disabled={!!problem}>
          Save
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}

/**
 * Lets the DM pick a PNG, WebP or JPEG, crops it to a centred square and shrinks it to 128 px WebP, then stores it in
 * the Library as `target`'s Condition Icon (ADR-0032). Null when the pick was cancelled.
 */
async function uploadIcon(target: ConditionIconTarget): Promise<LibraryResponse | null> {
  const picked = await api.pickConditionIcon()
  if (!picked.ok) return picked
  if (!picked.bytes) return null
  try {
    return await api.library({ type: 'setConditionIcon', target, webp: await prepareConditionIcon(picked.bytes) })
  } catch (error) {
    return { ok: false, error: (error as Error).message }
  }
}

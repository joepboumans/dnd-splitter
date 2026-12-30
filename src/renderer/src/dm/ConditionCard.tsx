import { ArrowCounterClockwiseIcon, PencilSimpleIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { takenConditionName, type ConditionIconTarget, type CustomCondition } from '../../../core/conditions'
import type { LibraryResponse } from '../../../shared/api'
import { api } from '../api'
import { IconPreview } from './ConditionIconPreview'
import { ConfirmDeleteButton } from './ConfirmDeleteButton'
import { useDirty } from './dialogs'
import { EditorField, EditorForm, type EditorProps } from './EditorForm'
import { prepareConditionIcon } from './tokenImage'

/**
 * A Condition as its card in an Item window: its Condition Icon (ADR-0032), Icon… to upload another and ↺ to go back to
 * the built-in one, or to a Custom Condition's two letters; and a Custom Condition's (ADR-0025) Edit and Delete.
 */
export function ConditionDetails({ name, target, icon, custom, onChanged }: {
  name: string
  target: ConditionIconTarget
  /** Its uploaded icon; undefined while it has none. */
  icon: string | undefined
  /** The description and changes of a Custom Condition, or null for a 5e condition, which is built in. */
  custom: { description?: string; onEdit: () => void; onDelete: () => void } | null
  onChanged: (response: LibraryResponse) => void
}) {
  return (
    <div className="library-details" aria-label={`${name} Condition`}>
      <div className="row wrap">
        {custom && (
          <button onClick={custom.onEdit} aria-label={`Edit ${name}`} title="Edit its description">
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
        {custom && <ConfirmDeleteButton name={name} title="Take it off the Library's list; chips already on Combatants stay" onDelete={custom.onDelete} />}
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
export function ConditionEditor({ condition, saved, update, onSaved, onCancel, onDirtyChange }: EditorProps & {
  /** The Custom Condition to edit, or null for a new one. */
  condition: CustomCondition | null
  /** Those in the Library, whose names a new one can't have. */
  saved: readonly CustomCondition[]
}) {
  const [name, setName] = useState(condition?.name ?? '')
  const [description, setDescription] = useState(condition?.description ?? '')
  useDirty(name !== (condition?.name ?? '') || description !== (condition?.description ?? ''), onDirtyChange)
  const [saveError, setSaveError] = useState<string | null>(null)
  const problem = condition ? null : name.trim() ? takenConditionName(name, saved) : 'Needs a name'
  const save = async () => {
    const fields = { name: name.trim(), description: description.trim() }
    const response = await api.library(update ? { type: 'updateCustomCondition', ...fields } : { type: 'addCustomCondition', entry: { ...condition, ...fields } })
    if (response.ok) onSaved(response.library, fields.name)
    else setSaveError(response.error)
  }
  const label = condition ? `Edit ${condition.name}` : 'New Custom Condition'
  return (
    <EditorForm label={label} isNew={!condition} problem={problem} error={saveError} onSave={() => void save()} onCancel={onCancel}>
      {!condition && (
        <EditorField label="Name">
          <input aria-label="Name" value={name} placeholder="Such as Hexed" onChange={(e) => setName(e.target.value)} />
        </EditorField>
      )}
      <EditorField label="Description">
        <input aria-label="Description" value={description} placeholder="Optional; shown on its chip" onChange={(e) => setDescription(e.target.value)} />
      </EditorField>
    </EditorForm>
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

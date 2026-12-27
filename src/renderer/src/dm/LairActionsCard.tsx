import { ArrowDownIcon, ArrowUpIcon, ListPlusIcon, PencilSimpleIcon, PlusIcon, XIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import type { LairActions } from '../../../core/libraryLairActions'
import type { LibraryView } from '../../../shared/api'
import { api } from '../api'
import { ConfirmDeleteButton } from './ConfirmDeleteButton'
import { useDirty } from './dialogs'
import { EditorField } from './StatBlockEditor'

type Action = LairActions['actions'][number]

/** What Add to Lair copies into the Project: a heading and its actions. */
export type LairList = Pick<LairActions, 'name' | 'actions'>
/** Copies lair actions into this Project's Lair (ADR-0031); false when that failed, which the DM View then says. */
export type AddToLair = (list: LairList) => Promise<boolean>

/** Says that Add to Lair did it, as the Lair may not be in sight. */
export const AddedToLair = ({ name }: { name: string }) => (
  <p className="muted small" role="status">
    Added {name} to this Project's lair actions.
  </p>
)

/** Lair Actions as their card in an Item window (#337): what they do, Add to Lair, Edit and Delete. */
export function LairActionsDetails({ entry, onAddToLair, onEdit, onDelete }: { entry: LairActions; onAddToLair: AddToLair; onEdit: () => void; onDelete: () => void }) {
  const [added, setAdded] = useState(false)
  return (
    <div className="library-details" aria-label={`${entry.name} Lair Actions`}>
      <div className="row wrap">
        <button aria-label={`Add ${entry.name} to the Lair`} title="Copy these lair actions into this Project's Lair" onClick={() => void onAddToLair(entry).then(setAdded)}>
          <ListPlusIcon size={14} /> Add to Lair
        </button>
        <button onClick={onEdit} aria-label={`Edit ${entry.name}`} title="Edit these Lair Actions">
          <PencilSimpleIcon size={14} /> Edit
        </button>
        <ConfirmDeleteButton name={entry.name} title="Remove them from the Library; Projects keep their own copy" onDelete={onDelete} />
      </div>
      {added && <AddedToLair name={entry.name} />}
      <h3>{entry.name}</h3>
      <LairActionList actions={entry.actions} />
    </div>
  )
}

/** The actions of a Lair Actions entry, as its card shows them. */
export function LairActionList({ actions }: { actions: readonly Action[] }) {
  return (
    <ul className="list compact">
      {actions.map((a, i) => (
        <li key={i} className="small">
          <strong>{a.name}.</strong> {a.text}
        </li>
      ))}
    </ul>
  )
}

/** Makes or edits Lair Actions: the name, and actions added, edited, removed and reordered. */
export function LairActionsEditor({ entry, onSaved, onCancel, onDirtyChange }: {
  entry: LairActions | null
  onSaved: (library: LibraryView, id: string) => void
  onCancel: () => void
  /** Whether the name or actions differ from those it started with, typed or changed with a button. */
  onDirtyChange?: (dirty: boolean) => void
}) {
  const [name, setName] = useState(entry?.name ?? '')
  const [actions, setActions] = useState<Action[]>(entry?.actions ?? [{ name: '', text: '' }])
  const [started] = useState(() => JSON.stringify({ name, actions }))
  const dirty = JSON.stringify({ name, actions }) !== started
  useDirty(dirty, onDirtyChange)
  const [saveError, setSaveError] = useState<string | null>(null)
  const problem = !name.trim() ? 'Needs a name' : actions.some((a) => !a.name.trim()) ? 'Each action needs a name' : null
  const setAction = (i: number, patch: Partial<Action>) => setActions((list) => list.map((a, j) => (j === i ? { ...a, ...patch } : a)))
  const move = (i: number, by: number) =>
    setActions((list) => {
      const next = [...list]
      ;[next[i], next[i + by]] = [next[i + by]!, next[i]!]
      return next
    })

  const save = async () => {
    const fields = { name, actions }
    const response = entry ? await api.library({ type: 'updateLairActions', id: entry.id, lairActions: fields }) : await api.library({ type: 'createLairActions', lairActions: fields })
    if (response.ok) onSaved(response.library, response.id)
    else setSaveError(response.error)
  }

  return (
    <form
      className="stat-block-editor"
      aria-label={entry ? `Edit ${entry.name}` : 'New Lair Actions'}
      onSubmit={(e) => {
        e.preventDefault()
        if (!problem) void save()
      }}
    >
      {entry && <h3>{`Edit ${entry.name}`}</h3>}
      <EditorField label="Name">
        <input aria-label="Name" value={name} placeholder="Such as Haunted Crypt" onChange={(e) => setName(e.target.value)} />
      </EditorField>
      {actions.map((a, i) => (
        <div key={i} className="lair-action-edit">
          <div className="row">
            <input aria-label={`Action ${i + 1} name`} value={a.name} placeholder="Lair action name" onChange={(e) => setAction(i, { name: e.target.value })} />
            <button type="button" className="icon small" aria-label={`Move action ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}>
              <ArrowUpIcon size={12} />
            </button>
            <button type="button" className="icon small" aria-label={`Move action ${i + 1} down`} disabled={i === actions.length - 1} onClick={() => move(i, 1)}>
              <ArrowDownIcon size={12} />
            </button>
            <button type="button" className="icon small danger" aria-label={`Remove action ${i + 1}`} onClick={() => setActions((list) => list.filter((_, j) => j !== i))}>
              <XIcon size={12} />
            </button>
          </div>
          <textarea aria-label={`Action ${i + 1} text`} rows={2} value={a.text} placeholder="What happens" onChange={(e) => setAction(i, { text: e.target.value })} />
        </div>
      ))}
      <button type="button" className="small" onClick={() => setActions((list) => [...list, { name: '', text: '' }])}>
        <PlusIcon size={12} /> Add action
      </button>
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

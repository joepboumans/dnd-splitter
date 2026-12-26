import { ArrowDownIcon, ArrowUpIcon, PencilSimpleIcon, PlusIcon, XIcon } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { searchLairActions, type LairActions } from '../../../core/libraryLairActions'
import type { Dispatch, LibraryView } from '../../../shared/api'
import { api } from '../api'
import { ConfirmDeleteButton } from './ConfirmDeleteButton'
import { useDirty } from './dialogs'
import { EditorField } from './StatBlockEditor'

type Action = LairActions['actions'][number]

/** A ref for the item a Library reference selected, bringing it into view. */
export const scrollToSelected = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'nearest' })

/**
 * The Library drawer's Lair Actions tab (ADR-0031): the Library's own Lair Actions, and the lair actions on its Stat
 * Blocks (read-only), searchable. Add to Lair copies one entry's actions into this Project's lair actions.
 */
export function LibraryLairActionsTab({
  library,
  reveal,
  dispatch,
  onChanged,
  onError,
  onDirtyChange,
}: {
  library: LibraryView
  /** Lair Actions a Library reference opened (#327), selected and scrolled to; a new object each time. */
  reveal?: { id: string } | null
  dispatch: Dispatch
  onChanged: (library: LibraryView) => void
  onError: (error: string) => void
  onDirtyChange: (dirty: boolean) => void
}) {
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  useEffect(() => {
    if (!reveal) return
    setQuery('')
    setSelectedId(reveal.id)
  }, [reveal])
  /** The Lair Actions being edited, 'new' while making some, or null. */
  const [editing, setEditing] = useState<string | null>(null)
  const [added, setAdded] = useState<string | null>(null)
  const own = searchLairActions(library.lairActions, query)
  const onStatBlocks = searchLairActions(
    library.statBlocks.filter((s) => s.lairActions?.length).map((s) => ({ id: s.id, name: s.name, actions: s.lairActions!.map(({ name, text }) => ({ name, text })) })),
    query,
  )

  const addToLair = (entry: Pick<LairActions, 'name' | 'actions'>) =>
    void dispatch({ type: 'addLairActions', heading: entry.name, actions: entry.actions }).then((r) => {
      if (r.ok) setAdded(entry.name)
      else onError(r.error)
    })

  if (editing) {
    const entry = editing === 'new' ? null : (library.lairActions.find((l) => l.id === editing) ?? null)
    return (
      <LairActionsEditor
        key={editing}
        entry={entry}
        onSaved={(changed) => {
          setEditing(null)
          onChanged(changed)
        }}
        onCancel={() => setEditing(null)}
        onDirtyChange={onDirtyChange}
      />
    )
  }

  const entryItem = (entry: Pick<LairActions, 'id' | 'name' | 'actions'>, editable: boolean) => (
    <li key={entry.id} className={`library-lair-entry ${entry.id === selectedId ? 'selected' : ''}`} aria-current={entry.id === selectedId || undefined} ref={entry.id === selectedId ? scrollToSelected : undefined}>
      <div className="row">
        <button className="small" aria-label={`Add ${entry.name} to the Lair`} onClick={() => addToLair(entry)} title="Copy these lair actions into this Project's Lair">
          <PlusIcon size={14} /> Add to Lair
        </button>
        <strong className="name">{entry.name}</strong>
        {editable && <LairActionsEntryButtons name={entry.name} onEdit={() => setEditing(entry.id)} onDelete={() => void api.library({ type: 'deleteLairActions', id: entry.id }).then((r) => (r.ok ? onChanged(r.library) : onError(r.error)))} />}
      </div>
      <LairActionList actions={entry.actions} />
    </li>
  )

  return (
    <section className="library-lair-actions" aria-label="Lair Actions">
      <div className="row">
        <input type="search" aria-label="Search Lair Actions" placeholder="Name or what happens" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="icon" aria-label="New Lair Actions" onClick={() => setEditing('new')} title="New Lair Actions">
          <PlusIcon size={16} />
        </button>
      </div>
      {added && (
        <p className="muted small" role="status">
          Added {added} to this Project's lair actions.
        </p>
      )}
      <h3>{`Lair Actions (${library.lairActions.length})`}</h3>
      {library.lairActions.length === 0 && <p className="muted small">None yet. Make a list with + to add it to the Lair of any Project.</p>}
      <ul className="list" aria-label="Library Lair Actions">
        {own.map((entry) => entryItem(entry, true))}
      </ul>
      <h3>On Stat Blocks</h3>
      <ul className="list" aria-label="Lair actions on Stat Blocks">
        {onStatBlocks.map((entry) => entryItem(entry, false))}
      </ul>
      {library.lairActionErrors.length > 0 && (
        <details className="small">
          <summary className="error">
            {library.lairActionErrors.length} Lair Actions skipped
          </summary>
          <ul className="list compact">
            {library.lairActionErrors.map((e) => (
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

function LairActionsEntryButtons({ name, onEdit, onDelete }: { name: string; onEdit: () => void; onDelete: () => void }) {
  return (
    <>
      <button className="icon small" onClick={onEdit} aria-label={`Edit ${name}`} title="Edit these Lair Actions">
        <PencilSimpleIcon size={14} />
      </button>
      <ConfirmDeleteButton small name={name} title="Remove it from the Library; Projects keep their own copy" onDelete={onDelete} />
    </>
  )
}

/** The actions of a Lair Actions entry, as its card shows them (here and in an Item window, #337). */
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
  onSaved: (library: LibraryView) => void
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
    if (response.ok) onSaved(response.library)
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
      <h3>{entry ? `Edit ${entry.name}` : 'New Lair Actions'}</h3>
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

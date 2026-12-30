import type { ReactNode } from 'react'
import type { LibraryView } from '../../../shared/api'

/**
 * The form every editor of a Library item is in (#398): what it edits, its fields, what is wrong, and Save and Cancel. Save is off
 * while something is wrong.
 */
export function EditorForm({ label, isNew, problem, error, saveOff = false, onSave, onCancel, children }: {
  /** Such as "Edit Goblin"; a new item's is in the window's title bar already, so not shown. */
  label: string
  isNew: boolean
  /** What keeps it from being saved as it is typed, or null. */
  problem: string | null
  /** Why the last Save, or a picked file, failed. */
  error: string | null
  /** Save is off without a `problem`, as while it is saving. */
  saveOff?: boolean
  onSave: () => void
  onCancel: () => void
  children: ReactNode
}) {
  const off = saveOff || problem !== null
  return (
    <form
      className="stat-block-editor"
      aria-label={label}
      onSubmit={(e) => {
        e.preventDefault()
        if (!off) onSave()
      }}
    >
      {!isNew && <h3>{label}</h3>}
      {children}
      {problem && (
        <p className="small error" role="alert">
          {problem}
        </p>
      )}
      {error && <p className="small error">{error}</p>}
      <div className="row">
        <button type="submit" className="primary" disabled={off}>
          Save
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}

/** One labelled field of it. */
export function EditorField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="field editor-field">
      <span>{label}</span>
      {children}
    </div>
  )
}

/** What every editor of a Library item gets from its window. `update` is the item's id, or null for a new one or one that library.json no longer has: Save makes it. */
export interface EditorProps {
  update: string | null
  /** The Library after a Save, and the id of what it made or changed. */
  onSaved: (library: LibraryView, id: string) => void
  onCancel: () => void
  /** Whether the draft differs from what it started from, typed or changed with a button. */
  onDirtyChange: (dirty: boolean) => void
}

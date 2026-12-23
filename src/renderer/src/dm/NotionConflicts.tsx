import { useState } from 'react'
import { noteName } from '../../../core/notePins'
import type { NotionChoice, NotionConflict } from '../../../shared/api'

const CHOICES: { choice: NotionChoice; label: string; title: string }[] = [
  { choice: 'mine', label: 'Keep mine', title: 'Leave your Note as it is' },
  { choice: 'notion', label: 'Take Notion’s', title: 'Put Notion’s text in place of yours' },
  { choice: 'both', label: 'Keep both', title: 'Keep yours, and add Notion’s beside it as “Name (Notion)”' },
]

function Choices({ label, chosen, onChoose }: { label: string; chosen: NotionChoice | null; onChoose: (choice: NotionChoice) => void }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {CHOICES.map(({ choice, label, title }) => (
        <button key={choice} className="toggle" aria-pressed={chosen === choice} title={title} onClick={() => onChoose(choice)}>
          {label}
        </button>
      ))}
    </div>
  )
}

/**
 * The Notes changed both by the DM and in Notion, each with a choice, Keep both until the DM picks another. Nothing is
 * written before `onApply`.
 */
export function NotionConflicts({ conflicts, busy, onApply, onCancel }: {
  conflicts: NotionConflict[]
  busy: boolean
  onApply: (choices: Record<string, NotionChoice>) => void
  onCancel: () => void
}) {
  const [picked, setPicked] = useState<Record<string, NotionChoice>>({})
  const [last, setLast] = useState(conflicts)
  if (last !== conflicts) {
    // The list came back: a pick for a Note edited since was made without seeing that edit.
    setLast(conflicts)
    setPicked((p) => Object.fromEntries(conflicts.filter((c) => !c.editedSince && p[c.id]).map((c) => [c.id, p[c.id]])))
  }
  const choiceOf = (id: string) => picked[id] ?? 'both'
  const first = choiceOf(conflicts[0].id)

  return (
    <>
      <p>{conflicts.length === 1 ? 'This Note was' : `These ${conflicts.length} Notes were`} changed both here and in Notion. Nothing is imported until you choose.</p>
      {conflicts.length > 1 && (
        <div className="notion-conflict notion-all">
          <span>All of them</span>
          <Choices label="What to do with all of them" chosen={conflicts.every((c) => choiceOf(c.id) === first) ? first : null} onChoose={(choice) => setPicked(Object.fromEntries(conflicts.map((c) => [c.id, choice])))} />
        </div>
      )}
      <ul className="notion-conflicts" aria-label="Changed on both sides">
        {conflicts.map(({ id, path, editedSince }) => (
          <li key={id} className="notion-conflict">
            <span title={path}>
              {noteName(path)}
              <small className="muted">{path.slice(0, path.lastIndexOf('/'))}</small>
              {editedSince && <small className="error">Edited while this list was open. Choose again.</small>}
            </span>
            <Choices label={`What to do with ${path}`} chosen={choiceOf(id)} onChoose={(choice) => setPicked((p) => ({ ...p, [id]: choice }))} />
          </li>
        ))}
      </ul>
      <div className="row">
        <button className="primary" disabled={busy} onClick={() => onApply(Object.fromEntries(conflicts.map((c) => [c.id, choiceOf(c.id)])))}>
          Import
        </button>
        <button disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </>
  )
}

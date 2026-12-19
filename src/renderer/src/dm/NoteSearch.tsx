import { useEffect, useMemo, useState } from 'react'
import { api } from '../api'
import { headingsOf, searchNotes, type SearchableNote } from './noteSearch'

const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/i, '')
/** Enough hits to pick from; the rest are a few more letters away. */
const SHOWN = 50

/**
 * The Notes drawer's search box (Ctrl+Space, #294): fuzzy search over Note names and headings, ↑/↓ to move, Enter to
 * open, Esc to close. Headings are read once each time it opens: names are searchable at once, headings as they come.
 */
export function NoteSearch({ paths, onPick, onClose }: {
  /** Every file in the Notes folder. */
  paths: readonly string[]
  onPick: (path: string, heading?: string) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const [at, setAt] = useState(0)
  const [headings, setHeadings] = useState<ReadonlyMap<string, string[]>>(new Map())

  useEffect(() => {
    let live = true
    for (const path of paths.filter((p) => /\.md$/i.test(p))) {
      void api.readNote(path).then((r) => live && r.ok && setHeadings((h) => new Map(h).set(path, headingsOf(r.value))))
    }
    return () => {
      live = false
    }
  }, [paths])

  const hits = useMemo(() => {
    const notes: SearchableNote[] = paths.map((path) => ({ path, headings: headings.get(path) ?? [] }))
    return searchNotes(query, notes).slice(0, SHOWN)
  }, [paths, headings, query])
  const picked = Math.min(at, hits.length - 1)

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setAt(Math.max(0, Math.min(hits.length - 1, picked + (e.key === 'ArrowDown' ? 1 : -1))))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const hit = hits[picked]
      if (hit) onPick(hit.path, hit.heading)
    } else if (e.key === 'Escape') onClose()
  }

  return (
    <div className="note-search">
      <input
        autoFocus
        role="combobox"
        aria-label="Search Notes"
        aria-expanded
        aria-controls="note-search-hits"
        aria-activedescendant={picked >= 0 ? `note-search-hit-${picked}` : undefined}
        placeholder="Search Note names and headings"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setAt(0)
        }}
        onKeyDown={onKeyDown}
      />
      <ul className="list" role="listbox" id="note-search-hits" aria-label="Notes found">
        {hits.map((hit, i) => (
          <li
            key={`${hit.path}#${hit.heading ?? ''}`}
            id={`note-search-hit-${i}`}
            role="option"
            aria-selected={i === picked}
            className={i === picked ? 'selected' : undefined}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onPick(hit.path, hit.heading)}
          >
            {nameOf(hit.path)}
            {hit.heading !== undefined && <span className="muted"> › {hit.heading}</span>}
          </li>
        ))}
      </ul>
      {hits.length === 0 && <p className="muted small">No Note matches.</p>}
    </div>
  )
}

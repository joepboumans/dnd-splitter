import { useEffect, useMemo, useState } from 'react'
import { api } from '../api'
import { headingsOf, searchNotes, type NoteHit, type SearchableNote } from './noteMatch'

const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/i, '')
/** Enough hits to pick from; the rest are a few more letters away. */
const SHOWN = 50
/** Names or Names + text, kept between openings. */
let inTextMode = false

/**
 * The Notes drawer's search box (Ctrl+Space, #294): fuzzy search over Note names and headings, and with Names + text
 * (Tab, #328) over their lines too; ↑/↓ to move, Enter to open, Esc to close. Notes are read once each time it opens:
 * names are searchable at once, headings and text as they come.
 */
export function NoteSearch({ paths, onPick, onClose }: {
  /** Every file in the Notes folder. */
  paths: readonly string[]
  /** Opens `path`, at the heading or line (from 1) the hit was. */
  onPick: (path: string, at?: { name: string } | { line: number }) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const [at, setAt] = useState(0)
  const [inText, setInText] = useState(inTextMode)
  const [read, setRead] = useState<ReadonlyMap<string, SearchableNote>>(new Map())

  useEffect(() => {
    let live = true
    for (const path of paths.filter((p) => /\.md$/i.test(p))) {
      void api.readNote(path).then((r) => live && r.ok && setRead((m) => new Map(m).set(path, { path, headings: headingsOf(r.value), text: r.value })))
    }
    return () => {
      live = false
    }
  }, [paths])

  const hits = useMemo(() => {
    const notes = paths.map((path) => read.get(path) ?? { path, headings: [] })
    return searchNotes(query, notes, inText).slice(0, SHOWN)
  }, [paths, read, query, inText])
  const picked = Math.min(at, hits.length - 1)
  const pick = (hit: NoteHit) => onPick(hit.path, hit.line ? { line: hit.line } : hit.heading !== undefined ? { name: hit.heading } : undefined)
  const setMode = (text: boolean) => {
    inTextMode = text
    setInText(text)
    setAt(0)
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setAt(Math.max(0, Math.min(hits.length - 1, picked + (e.key === 'ArrowDown' ? 1 : -1))))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const hit = hits[picked]
      if (hit) pick(hit)
    } else if (e.key === 'Tab') {
      e.preventDefault()
      setMode(!inText)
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
        placeholder={inText ? 'Search Note names, headings and text' : 'Search Note names and headings'}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setAt(0)
        }}
        onKeyDown={onKeyDown}
      />
      <div className="segmented" role="group" aria-label="Search in" title="Tab switches">
        {([false, true] as const).map((text) => (
          <button
            key={String(text)}
            className={inText === text ? 'active' : ''}
            aria-pressed={inText === text}
            // Keeps the cursor in the search box.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setMode(text)}
          >
            {text ? 'Names + text' : 'Names'}
          </button>
        ))}
      </div>
      <ul className="list" role="listbox" id="note-search-hits" aria-label="Notes found">
        {hits.map((hit, i) => (
          <li
            key={`${hit.path}#${hit.heading ?? ''}:${hit.line ?? ''}`}
            id={`note-search-hit-${i}`}
            role="option"
            aria-selected={i === picked}
            className={i === picked ? 'selected' : undefined}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => pick(hit)}
          >
            {nameOf(hit.path)}
            {hit.heading !== undefined && <span className="muted"> › {hit.heading}</span>}
            {hit.line !== undefined && <span className="muted"> :{hit.line} {hit.text}</span>}
          </li>
        ))}
      </ul>
      {hits.length === 0 && <p className="muted small">No Note matches.</p>}
    </div>
  )
}

import { MapPinIcon } from '@phosphor-icons/react'
import { useContext, useEffect, useMemo, useState } from 'react'
import { spellTitle } from '../../../core/spells'
import { api } from '../api'
import { firstHits, headingsOf, hitKind, placeableOf, searchNotes, type PlaceableEntry, type SearchHit, type SearchableNote } from './noteMatch'
import { useEscape } from './dialogs'
import { spellSummary } from './spellSearch'
import { LibraryRefsContext } from './placeEffect'
import type { OpenHow } from './itemWindowList'
import { entryTip } from './vaultSections'

const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/i, '')
const folderOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')))
/** Headings or All text, kept between openings. */
let inTextMode = false

/**
 * Search all (Ctrl+Space, #294, #330, #332, #343): a box floating in the middle of the DM View, fuzzy over Note names and
 * headings and the Library's items by name, and with All text (Tab, #328) over the Notes' lines too; ↑/↓ to move,
 * Enter or a click to open in the Reading window (with Shift, or a Ctrl+click, in one that is kept open, #394), Ctrl+Enter
 * or the row's Place button to place a Stat Block or Spell, Esc or a click outside to close. Lists nothing until something
 * is typed, and at most 50 hits. Notes are listed and read once each time it opens: names are searchable at once, headings
 * and text as they come.
 */
export function QuickSearch({ onPickNote, onPlace, onClose }: {
  /** Opens `path` (in a window that is kept open when `keep`, Shift+Enter), at the heading or line (from 1) the hit was (`target`). */
  onPickNote: (path: string, how: Pick<OpenHow, 'keep' | 'target'>) => void
  /** Starts placing a Library item, as its Place button in the Vault does. */
  onPlace: (entry: PlaceableEntry) => void
  onClose: () => void
}) {
  const library = useContext(LibraryRefsContext)
  useEscape(onClose)
  const [paths, setPaths] = useState<readonly string[]>([])
  const [query, setQuery] = useState('')
  const [at, setAt] = useState(0)
  const [inText, setInText] = useState(inTextMode)
  const [read, setRead] = useState<ReadonlyMap<string, SearchableNote>>(new Map())

  useEffect(() => {
    let live = true
    void api.listNotes().then((r) => live && r.ok && setPaths(r.value.filter((e) => !e.folder).map((e) => e.path)))
    return () => {
      live = false
    }
  }, [])
  useEffect(() => {
    let live = true
    for (const path of paths.filter((p) => /\.md$/i.test(p))) {
      void api.readNote(path).then((r) => live && r.ok && setRead((m) => new Map(m).set(path, { path, headings: headingsOf(r.value), text: r.value })))
    }
    return () => {
      live = false
    }
  }, [paths])

  const { shown: hits, more } = useMemo(() => {
    const notes = paths.map((path) => read.get(path) ?? { path, headings: [] })
    return firstHits(searchNotes(query, notes, inText, library.entries))
  }, [paths, read, query, inText, library.entries])
  const spells = useMemo(() => library.entries.flatMap((e) => (e.kind === 'Spell' ? [e.spell] : [])), [library.entries])
  /** What a row is called; a Spell as the Vault shows it, with its source when another has the same name. */
  const titleOf = (hit: SearchHit) => (!('entry' in hit) ? nameOf(hit.path) : hit.entry.kind === 'Spell' ? spellTitle(hit.entry.spell, spells) : hit.entry.name)
  const picked = Math.min(at, hits.length - 1)
  const pick = (hit: SearchHit, keep: boolean) => {
    onClose()
    if ('entry' in hit) library.open(hit.entry, { keep })
    else onPickNote(hit.path, { target: hit.line ? { line: hit.line } : hit.heading !== undefined ? { name: hit.heading } : undefined, keep })
  }
  const place = (entry: PlaceableEntry) => {
    onClose()
    onPlace(entry)
  }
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
      if (!hit) return
      if (e.ctrlKey || e.metaKey) {
        // Nothing to place: the search stays open.
        const entry = placeableOf(hit)
        if (entry) place(entry)
      } else pick(hit, e.shiftKey)
    } else if (e.key === 'Tab') {
      e.preventDefault()
      setMode(!inText)
    }
  }

  return (
    // A click outside the box closes it.
    <div className="note-search-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
    <div className="note-search" role="dialog" aria-labelledby="note-search-title">
      <h2 id="note-search-title">Search all</h2>
      <p className="muted small">Enter opens the Reading window · Shift+Enter keeps it open · Ctrl+Enter places · Tab switches Headings / All text</p>
      <div className="note-search-box">
        <input
          autoFocus
          role="combobox"
          aria-label="Search Notes and the Library"
          aria-expanded
          aria-controls="note-search-hits"
          aria-activedescendant={picked >= 0 ? `note-search-hit-${picked}` : undefined}
          placeholder={inText ? 'Note names, headings and text, and the Library' : 'Note names and headings, and the Library'}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setAt(0)
          }}
          onKeyDown={onKeyDown}
        />
        <div className="segmented switch" role="group" aria-label="Search in" title="Tab switches">
          {([false, true] as const).map((text) => (
            <button
              key={String(text)}
              className={inText === text ? 'active' : ''}
              aria-pressed={inText === text}
              // Keeps the cursor in the search box.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setMode(text)}
            >
              {text ? 'All text' : 'Headings'}
            </button>
          ))}
        </div>
      </div>
      <ul className="list" role="listbox" id="note-search-hits" aria-label="Found">
        {hits.map((hit, i) => {
          const entry = placeableOf(hit)
          const title = titleOf(hit)
          return (
            <li
              key={'entry' in hit ? `@${hit.entry.kind}:${hit.entry.id}` : `${hit.path}#${hit.heading ?? ''}:${hit.line ?? ''}`}
              id={`note-search-hit-${i}`}
              role="option"
              aria-selected={i === picked}
              className={i === picked ? 'selected' : undefined}
              title={'entry' in hit ? `${entryTip(title, hit.entry)}\nClick to open it, Ctrl+click to keep it open` : undefined}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => pick(hit, e.shiftKey || e.ctrlKey || e.metaKey)}
            >
              <span className="note-search-name">{title}</span>
              <span className="note-search-where muted">{'entry' in hit ? (hit.entry.kind === 'Spell' ? spellSummary(hit.entry.spell) : '') : hit.line !== undefined ? `:${hit.line} ${hit.text}` : hit.heading !== undefined ? `› ${hit.heading}` : folderOf(hit.path)}</span>
              <span className="note-search-kind muted">{hitKind(hit)}</span>
              {entry && (
                <button
                  className="icon small"
                  aria-label={`Place ${title}`}
                  title={`Place ${title} (Ctrl+Enter)\nThen click the Map. Esc cancels.`}
                  onClick={(e) => {
                    // Not a click on the row, which opens the item.
                    e.stopPropagation()
                    place(entry)
                  }}
                >
                  <MapPinIcon size={14} />
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {!query.trim() ? (
        <p className="muted small">Type to search Notes, Stat Blocks, Spells, Lair Actions and Conditions</p>
      ) : hits.length === 0 ? (
        <p className="muted small">Nothing matches.</p>
      ) : (
        more > 0 && <p className="muted small">and {more} more, keep typing</p>
      )}
    </div>
    </div>
  )
}

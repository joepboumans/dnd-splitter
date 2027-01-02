import { FileTextIcon } from '@phosphor-icons/react'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { fileKind, isNoteOrImage } from '../../../../core/noteLinks'
import { dirOf, shownName } from '../noteFiles'
import { firstHits, searchNotes } from '../noteMatch'
import { useBoard } from './boardHost'
import { useKit, type BoardTool, type Spot } from './boardKit'
import { KIND_ICONS } from './Card'

export const NOTE_OR_IMAGE: BoardTool = {
  name: 'Note or image',
  inMenu: 'Note or image…',
  icon: FileTextIcon,
  hint: 'Click where the card of a Note or image goes, then find it by its name',
  use: (spot, kit) => kit.openMenu({ at: spot.page, label: 'Note or image', asks: true, items: <FindFile spot={spot} /> }),
}

/** Finds a Note or image by its name, and puts its card at `spot`. */
function FindFile({ spot }: { spot: Spot }) {
  const { paths } = useBoard()
  const kit = useKit()
  const [query, setQuery] = useState('')
  const [at, setAt] = useState(0)
  const files = useMemo(() => paths.filter(isNoteOrImage).map((path) => ({ path, headings: [] })), [paths])
  const { shown, more } = firstHits(query.trim() ? searchNotes(query, files) : files)
  const picked = Math.min(at, shown.length - 1)
  const list = useRef<HTMLUListElement>(null)
  useLayoutEffect(() => list.current!.children[picked]?.scrollIntoView({ block: 'nearest' }), [picked, query])
  const pick = (path: string) => (kit.openMenu(null), kit.add({ type: 'file', path }, spot))
  return (
    <>
      <input
        role="combobox"
        aria-label="Search Notes and images"
        aria-expanded
        aria-controls="board-find"
        aria-activedescendant={shown.length ? `board-find-${picked}` : undefined}
        placeholder="Find a Note or image"
        value={query}
        onChange={(e) => (setQuery(e.target.value), setAt(0))}
        onKeyDown={(e) => {
          const by = { ArrowDown: 1, ArrowUp: -1 }[e.key]
          if (by) setAt(Math.max(0, Math.min(shown.length - 1, picked + by)))
          else if (e.key !== 'Enter') return
          else if (shown[picked]) pick(shown[picked].path)
          e.preventDefault()
        }}
      />
      <ul ref={list} className="list" role="listbox" id="board-find" aria-label="Found">
        {shown.map(({ path }, i) => {
          const KindIcon = KIND_ICONS[fileKind(path)]
          return (
            <li key={path} id={`board-find-${i}`} role="option" aria-selected={i === picked} className={i === picked ? 'selected' : undefined} title={path} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(path)}>
              <KindIcon size={16} className="muted" />
              <span className="board-find-name">{shownName(path)}</span>
              <span className="board-find-folder muted small">{dirOf(path)}</span>
            </li>
          )
        })}
        {!shown.length && <li className="muted">Nothing matches.</li>}
        {more > 0 && <li className="muted small">and {more} more, keep typing</li>}
      </ul>
    </>
  )
}

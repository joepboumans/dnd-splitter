import { useContext, useMemo, type MouseEvent } from 'react'
import { renderNote } from '../noteRender'
import { LibraryRefsContext } from '../placeEffect'
import { useBoardFiles } from './boardFiles'
import { useBoard } from './boardHost'

const IMAGE = /<img data-file="([^"]*)"/g
const unescape = (attribute: string) => attribute.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')

/** The text of a card, drawn and cleaned as an Embed's (`renderNote`). `path` is what its links start from: the `note` it is of, or the board. */
export function CardText({ markdown, path, note = false }: { markdown: string; path: string; note?: boolean }) {
  const { files, paths, open, create } = useBoard()
  const library = useContext(LibraryRefsContext)
  const { read, drawn } = useBoardFiles(files)
  const html = useMemo(
    () => {
      const withUrl = (img: string, file: string) => {
        const url = read(unescape(file))
        return url ? `${img} src="${url}"` : img
      }
      return renderNote(markdown, path, paths, { read, library: library.entries, shown: note ? [path] : undefined }).replace(IMAGE, withUrl)
    },
    // `drawn`: again when a Note or image in it is in or has changed.
    [markdown, path, paths, read, library.entries, note, drawn],
  )
  const onClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement
    const link = target.closest<HTMLElement>('a[data-note], a[data-library]')
    const missing = target.closest<HTMLElement>('button[data-create]')
    if (link) e.preventDefault()
    if (missing) return create(missing.dataset.create!)
    if (link?.dataset.note) return open(link.dataset.note, { keep: e.ctrlKey || e.metaKey, target: link.dataset.heading ? { name: link.dataset.heading } : undefined })
    const entry = link && library.entries.find((l) => `${l.kind}:${l.id}` === link.dataset.library)
    if (entry) library.open(entry, { keep: true })
  }
  return (
    <div
      className="board-text"
      onClick={onClick}
      // A press on its scrollbar scrolls it, and does not move the board.
      onMouseDownCapture={(e) => {
        if (e.target === e.currentTarget && e.nativeEvent.offsetX >= e.currentTarget.clientWidth) e.stopPropagation()
      }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}

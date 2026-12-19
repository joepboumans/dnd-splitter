import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { EditorView, keymap } from '@codemirror/view'
import { Bold, ChevronDown, Code, Heading, Image, Italic, Link2, List, ListTodo, Quote, Table } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { resolveLink, type NoteLink } from '../../../core/noteLinks'
import { api } from '../api'
import { headingPosition, keepLineEndings, linkAt, livePreview } from './livePreview'
import { useCloseOutside } from './MoveToMap'
import { HEADINGS, INLINE, INSERTS, QUOTES, editTable, formatKeymap, newTableRow, noteCompletion, noteTables, type FormatChoice, type TableEdit, type TableMenu } from './noteEditing'

/** A blob URL for a file in the Notes folder (revoke it when done), or null when it cannot be read. */
async function noteFileUrl(path: string): Promise<string | null> {
  const r = await api.readNoteFile(path)
  return r.ok ? URL.createObjectURL(new Blob([r.value as Uint8Array<ArrayBuffer>])) : null
}

const tip = (f: FormatChoice) => (f.shortcut ? `${f.label} (${f.shortcut})` : f.label)
const ICONS: Record<string, ReactNode> = {
  bold: <Bold size={16} />,
  italic: <Italic size={16} />,
  list: <List size={16} />,
  task: <ListTodo size={16} />,
  link: <Link2 size={16} />,
  image: <Image size={16} />,
  table: <Table size={16} />,
  code: <Code size={16} />,
}

/** A formatting-bar button with a menu under it (Heading ▾, Quote ▾). */
function FormatMenu({ label, icon, choices, run }: { label: string; icon: ReactNode; choices: FormatChoice[]; run: (f: FormatChoice) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLSpanElement>(null)
  return (
    <span className="format-menu" ref={ref}>
      <button aria-haspopup="menu" aria-expanded={open} aria-label={label} title={`${label}: ${choices.map(tip).join(', ')}`} onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen(!open)}>
        {icon}
        <ChevronDown size={12} />
      </button>
      {open && <CloseOutside anchor={ref} onClose={() => setOpen(false)} />}
      {open && (
        <div className="map-tab-menu" role="menu" aria-label={label}>
          {choices.map((f) => (
            <button key={f.id} role="menuitem" className={`format-choice format-${f.id}`} onMouseDown={(e) => e.preventDefault()} onClick={() => (setOpen(false), run(f))}>
              <span>{f.label}</span>
              {f.shortcut && <span className="muted small">{f.shortcut}</span>}
            </button>
          ))}
        </div>
      )}
    </span>
  )
}

/** Closes an open dropdown on Esc or a press outside; mounted only while it is open, so Esc is not taken otherwise. */
function CloseOutside({ anchor, onClose }: { anchor: RefObject<HTMLElement | null>; onClose: () => void }) {
  useCloseOutside(anchor, onClose)
  return null
}

const TABLE_EDITS: { edit: TableEdit; label: string }[] = [
  { edit: 'rowAbove', label: 'Add row above' },
  { edit: 'rowBelow', label: 'Add row below' },
  { edit: 'deleteRow', label: 'Delete row' },
  { edit: 'colLeft', label: 'Add column left' },
  { edit: 'colRight', label: 'Add column right' },
  { edit: 'deleteCol', label: 'Delete column' },
]

function TableMenuView({ menu, onEdit, onClose }: { menu: TableMenu; onEdit: (e: TableEdit) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useCloseOutside(ref, onClose)
  return (
    <div className="token-menu" ref={ref} role="menu" aria-label="Table" style={{ left: menu.x, top: menu.y }}>
      {TABLE_EDITS.map(({ edit, label }) => (
        <button key={edit} role="menuitem" disabled={(edit === 'deleteRow' && menu.row === 0) || (edit === 'rowAbove' && menu.row === 0)} onClick={() => onEdit(edit)}>
          {label}
        </button>
      ))}
      <div className="token-menu-heading muted small">Ctrl+Enter in a row adds one under it</div>
    </div>
  )
}

/**
 * The open Note, live (#298): Markdown renders as the DM types it, the file stays plain Markdown and is never
 * reformatted, line endings included. Links follow on click or Ctrl+Enter, task ticks toggle, Ctrl+S saves. It takes
 * `text` once; give it a new `key` to load other text. `heading` scrolls to that heading whenever a new object is passed.
 * PROTOTYPE (#303): a formatting bar on top, a `/` menu, a `[[` picker and rendered tables.
 */
export function NoteView({ path, text, paths, heading, onChange, onSave, onFollowLink }: {
  /** The Note's path in the Notes folder. */
  path: string
  text: string
  /** Every file in the Notes folder, to resolve links and images. */
  paths: readonly string[]
  heading?: { name: string } | null
  onChange: (text: string) => void
  onSave: () => void
  /** Opens another Note or file the DM clicked a link to, with the heading the link names. */
  onFollowLink: (path: string, heading?: string) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const latest = useRef({ onChange, onSave, onFollowLink, paths })
  latest.current = { onChange, onSave, onFollowLink, paths }
  const [tableMenu, setTableMenu] = useState<TableMenu | null>(null)

  const scrollTo = (name: string) => {
    const v = view.current
    const at = v && headingPosition(v.state.doc.toString(), name)
    if (v && at !== null) v.dispatch({ effects: EditorView.scrollIntoView(at, { y: 'start' }) })
  }

  const follow = (link: NoteLink, to: string) => (to === path ? link.heading && scrollTo(link.heading) : latest.current.onFollowLink(to, link.heading))
  /** Ctrl+Enter follows the link holding the cursor, the keyboard's way to a link; elsewhere it does what it did. */
  const followAtCursor = (v: EditorView) => {
    const link = linkAt(v.state, v.state.selection.main.head)
    const to = link && resolveLink(link, path, latest.current.paths)
    if (!link || !to) return false
    follow(link, to)
    return true
  }

  useEffect(() => {
    // Images come from the Notes folder as bytes; an empty dispatch redraws once one is in.
    const urls = new Map<string, string>()
    const v = new EditorView({
      doc: text,
      parent: host.current!,
      extensions: [
        keepLineEndings(text),
        history(),
        keymap.of([{ key: 'Mod-s', preventDefault: true, run: () => (latest.current.onSave(), true) }, { key: 'Mod-Enter', run: (v) => newTableRow(v) || followAtCursor(v) }, ...formatKeymap, ...defaultKeymap, ...historyKeymap]),
        noteCompletion({ path, paths: () => latest.current.paths }),
        noteTables(setTableMenu),
        livePreview({
          resolve: (link) => resolveLink(link, path, latest.current.paths),
          imageUrl: (file) => {
            if (!urls.has(file)) {
              urls.set(file, '')
              void noteFileUrl(file).then((url) => {
                if (!url) return
                if (!view.current) return URL.revokeObjectURL(url)
                urls.set(file, url)
                view.current.dispatch({})
              })
            }
            return urls.get(file)!
          },
          open: follow,
        }),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ 'aria-label': 'Note text' }),
        EditorView.updateListener.of((u) => u.docChanged && latest.current.onChange(u.state.sliceDoc())),
      ],
    })
    view.current = v
    return () => {
      view.current = null
      v.destroy()
      urls.forEach((url) => url && URL.revokeObjectURL(url))
    }
    // Loaded once per mount, as documented.
  }, [])

  useEffect(() => {
    if (heading) scrollTo(heading.name)
  }, [heading])

  const run = (f: FormatChoice) => view.current && f.run(view.current)
  const button = (f: FormatChoice) => (
    <button key={f.id} className="icon" aria-label={f.label} title={tip(f)} onMouseDown={(e) => e.preventDefault()} onClick={() => run(f)}>
      {ICONS[f.id]}
    </button>
  )

  return (
    <>
      <div className="note-format-bar" role="toolbar" aria-label="Formatting">
        <FormatMenu label="Heading" icon={<Heading size={16} />} choices={HEADINGS} run={run} />
        {INLINE.map(button)}
        <FormatMenu label="Quote or callout" icon={<Quote size={16} />} choices={QUOTES} run={run} />
        <span className="format-sep" />
        {INSERTS.map(button)}
        <span className="muted small format-hint">Type / for more</span>
      </div>
      <div className="note-live" ref={host} />
      {tableMenu && (
        <TableMenuView
          menu={tableMenu}
          onClose={() => setTableMenu(null)}
          onEdit={(edit) => {
            const v = view.current
            setTableMenu(null)
            if (!v) return
            v.dispatch({ changes: { from: tableMenu.from, to: tableMenu.to, insert: editTable(v.state.sliceDoc(tableMenu.from, tableMenu.to), edit, tableMenu.row, tableMenu.col) } })
          }}
        />
      )}
    </>
  )
}

/** An image file from the Notes folder, opened on its own. */
export function NoteImage({ path }: { path: string }) {
  const img = useRef<HTMLImageElement>(null)
  useEffect(() => {
    let url = ''
    let live = true
    void noteFileUrl(path).then((u) => {
      if (!u) return
      if (!live) return URL.revokeObjectURL(u)
      url = u
      img.current!.src = url
    })
    return () => {
      live = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [path])
  return <img className="note-image" ref={img} alt={path.slice(path.lastIndexOf('/') + 1)} />
}

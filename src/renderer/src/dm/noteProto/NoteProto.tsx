/**
 * PROTOTYPE (#366): how a Note is laid out inside a floating window, and the Notes tree in the Vault. F8 or the magenta bar.
 * Today: the window as #355 left it.
 * A Page: one-line header, a centred page, and the formatting bar as one row along the window's bottom; tree with guides.
 * B Book: only text. The file name is the title, formatting appears over selected text; tree rows show the first line.
 * C Sections: dense text with headings as bands, and a strip of the Note's headings to jump by; the formatting bar
 *   hides behind a pencil; the open Note's headings are listed under it in the tree.
 * D Page + first lines: A's window (the DM's pick), and a tree with A's guide lines and B's first lines.
 * Never merged.
 */
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view'
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import type { NoteEntry } from '../../../../shared/api'
import { api } from '../../api'
import { useDevState } from '../devPanel/look'
import { FormatBar } from '../FormatBar'
import './note.css'

export const NOTE_LOOKS = ['Today', 'Page', 'Book', 'Sections', 'Mix'] as const
export type NoteLook = (typeof NOTE_LOOKS)[number]
export const NOTE_LOOK_NAMES: Record<NoteLook, string> = { Today: 'As #355', Page: 'A Page', Book: 'B Book', Sections: 'C Sections', Mix: 'D Page + first lines' }
/** App registers the variant; the parts inside it only read it. */
export const useNoteLook = () => (useDevState().look.variants['Note window'] ?? 'Today') as NoteLook

/** Marks the empty line that holds the cursor, for the hint on it. */
const emptyLine = (v: EditorView): DecorationSet => {
  const line = v.state.doc.lineAt(v.state.selection.main.head)
  return v.hasFocus && !line.length ? Decoration.set(Decoration.line({ class: 'cm-empty-now' }).range(line.from)) : Decoration.none
}
export const emptyLineHint = ViewPlugin.fromClass(class {
  decorations: DecorationSet
  constructor(v: EditorView) { this.decorations = emptyLine(v) }
  update(u: ViewUpdate) { if (u.docChanged || u.selectionSet || u.focusChanged) this.decorations = emptyLine(u.view) }
}, { decorations: (p) => p.decorations })

export const headingsOf = (text: string) =>
  [...text.matchAll(/^(#{1,3})\s+(.*?)\s*#*\s*$/gm)].map((m) => ({ level: m[1].length, name: m[2] }))

/** The Note opens with its own file name as a heading, so a header that shows the name can leave it out. */
export const startsWithName = (text: string, name: string) => /^\s*#\s+(.*?)\s*$/m.exec(text.split('\n', 1)[0])?.[1].toLowerCase() === name.toLowerCase()

/** Marks the window small or wide for the style sheet. Container queries would trap the editor's fixed pop-ups. */
export function useWindowSize(box: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = box.current!
    const mark = () => (el.dataset.size = el.offsetWidth < 370 ? 'small' : el.offsetWidth > 600 ? 'wide' : 'middle')
    mark()
    const seen = new ResizeObserver(mark)
    seen.observe(el)
    return () => seen.disconnect()
  }, [box])
}

/** B: the formatting bar, over the text that is selected. */
export function Bubble({ view, host }: { view: () => EditorView | null; host: RefObject<HTMLElement | null> }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  const down = useRef(false)
  useEffect(() => {
    const place = () => {
      const v = view()
      const r = v?.state.selection.main
      if (!v || !v.hasFocus || !r || r.empty || down.current) return setAt(null)
      const c = v.coordsAtPos(r.from)
      const body = host.current!.closest('.note-window-body')?.getBoundingClientRect()
      if (!c || !body || c.top < body.top - 4 || c.top > body.bottom) return setAt(null)
      setAt({ x: Math.max(8, Math.min(innerWidth - 336, c.left - 20)), y: c.top - 42 })
    }
    // After the editor has read the browser's selection.
    const soon = () => setTimeout(place, 20)
    const press = (e: PointerEvent) => void (down.current = !!host.current?.contains(e.target as Node))
    const release = () => ((down.current = false), soon())
    document.addEventListener('selectionchange', soon)
    document.addEventListener('pointerdown', press, true)
    document.addEventListener('pointerup', release, true)
    document.addEventListener('scroll', soon, true)
    return () => {
      document.removeEventListener('selectionchange', soon)
      document.removeEventListener('pointerdown', press, true)
      document.removeEventListener('pointerup', release, true)
      document.removeEventListener('scroll', soon, true)
    }
  }, [view, host])
  return at && createPortal(<div className="note-bubble" style={{ left: at.x, top: at.y }}><FormatBar view={view} /></div>, document.body)
}

/** C: the Note's headings, to jump by. */
export function SectionStrip({ text, name, onJump }: { text: string; name: string; onJump: (name: string) => void }) {
  const parts = headingsOf(text).filter((h) => h.level < 3 && h.name.toLowerCase() !== name.toLowerCase())
  if (!parts.length) return null
  return (
    <nav className="section-strip" aria-label="Sections of this Note" onWheel={(e) => void (e.currentTarget.scrollLeft += e.deltaY)}>
      {parts.map((h, i) => <button key={i} title={h.name} onClick={() => onJump(h.name)}>{h.name}</button>)}
    </nav>
  )
}

/** The Notes' texts, for the tree of B (first line) and C (headings). shortcut: reads every Note; the build would index. */
export function useNoteTexts(entries: NoteEntry[] | null, on: boolean) {
  const [texts, setTexts] = useState<Record<string, string>>({})
  useEffect(() => {
    if (!on || !entries) return
    let live = true
    const paths = entries.filter((e) => !e.folder && /\.md$/i.test(e.path)).map((e) => e.path)
    void Promise.all(paths.map(async (p) => [p, await api.readNote(p)] as const)).then((all) => live && setTexts(Object.fromEntries(all.map(([p, r]) => [p, r.ok ? r.value : '']))))
    return () => void (live = false)
  }, [entries, on])
  return texts
}
export const firstLine = (text = '') =>
  text.split('\n').find((l) => l.trim() && !/^\s*(#|>|!|\||```|---)/.test(l))?.replace(/\[\[@?([^\]|]*\|)?([^\]]*)\]\]/g, '$2').replace(/^\s*([-*+]|\d+\.)\s+(\[.\]\s+)?/, '').replace(/[*_`]/g, '') ?? ''

const JUMP = 'proto-note-jump'
export const jumpTo = (path: string, name: string) => window.dispatchEvent(new CustomEvent(JUMP, { detail: { path, name } }))
export function useJump(path: string, jump: (name: string) => void) {
  const latest = useRef(jump)
  latest.current = jump
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ path: string; name: string }>).detail
      if (d.path === path) latest.current(d.name)
    }
    window.addEventListener(JUMP, on)
    return () => window.removeEventListener(JUMP, on)
  }, [path])
}

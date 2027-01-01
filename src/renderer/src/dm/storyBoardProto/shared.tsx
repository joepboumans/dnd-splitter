/** PROTOTYPE (#297): what the three Story Boards share: a card's text, typing in it, menus, the list of Notes, Undo. */
import { ArrowSquareOutIcon, FileTextIcon, FrameCornersIcon, GlobeIcon, ImageIcon, MagnifyingGlassIcon, TextTIcon } from '@phosphor-icons/react'
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { isImagePath } from '../../../../core/noteLinks'
import { noteName } from '../../../../core/notePins'
import { api } from '../../api'
import { noteText as useNoteText, useImage } from './files'
import { NoteView } from '../NoteView'
import { renderNote } from '../noteRender'
import { LibraryRefsContext } from '../placeEffect'
import { BOARD_PATH, COLOURS, type Card, type Colour } from './demo'

export interface BoardHost {
  paths: readonly string[]
  /** Opens a Note beside the board. */
  openNote: (path: string, keep?: boolean) => void
  refresh: () => Promise<void>
  say: (message: string) => void
}
export const HostContext = createContext<BoardHost>({ paths: [], openNote: () => {}, refresh: async () => {}, say: () => {} })
export const useHost = () => useContext(HostContext)

export const siteOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url } }
export const isWeb = (text: string) => /^https?:\/\/\S+$/.test(text.trim())
/** A card's name: what its name card, its row or the far view says. */
export const nameOfCard = (c: Card) => (c.path ? noteName(c.path).replace(/\.(png|jpe?g|webp|gif)$/i, '') : c.url ? siteOf(c.url) : (c.text ?? '').replace(/[*_#`[\]>]/g, '').split('\n')[0] || 'Empty text')
const ICONS = { note: FileTextIcon, image: ImageIcon, text: TextTIcon, web: GlobeIcon, frame: FrameCornersIcon }
export function CardIcon({ kind, size = 15 }: { kind: keyof typeof ICONS; size?: number }) {
  const Icon = ICONS[kind]
  return <Icon size={size} className="sb-kind" />
}

/** Markdown as read, without a first heading that repeats the Note's name. */
export function ReadText({ markdown, path }: { markdown: string; path: string }) {
  const { paths, openNote } = useHost()
  const refs = useContext(LibraryRefsContext)
  const html = useMemo(() => renderNote(withoutName(markdown, path), path, paths, { read: () => undefined, library: refs.entries }), [markdown, path, paths, refs.entries])
  const click = (e: MouseEvent) => {
    const a = (e.target as HTMLElement).closest<HTMLElement>('a')
    if (!a) return
    e.preventDefault()
    e.stopPropagation()
    if (a.dataset.note) openNote(a.dataset.note, e.ctrlKey)
    const entry = refs.entries.find((l) => `${l.kind}:${l.id}` === a.dataset.library)
    if (entry) refs.open(entry, { keep: true })
  }
  return <div className="sb-read" onClick={click} dangerouslySetInnerHTML={{ __html: html }} />
}
export const withoutName = (markdown: string, path: string) => markdown.replace(/^# (.+)\n+/, (all, h: string) => (h.trim() === noteName(path) ? '' : all))

/** A card's own text or its Note's, to type in; `done` once the DM clicks elsewhere or presses Esc. */
export function TypeText({ card, onText, done, focus = true }: { card: Card; onText: (text: string) => void; done?: () => void; focus?: boolean }) {
  const host = useHost()
  const [saved, save] = useNoteText(card.kind === 'note' ? card.path! : null)
  const draft = useRef<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const text = card.kind === 'note' ? saved : (card.text ?? '')
  const ready = text !== null
  useEffect(() => {
    if (ready && focus) box.current?.querySelector<HTMLElement>('.cm-content')?.focus({ preventScroll: true })
  }, [ready, focus])
  const keep = () => {
    if (draft.current === null || draft.current === text) return
    if (card.kind === 'note') save(draft.current)
    else onText(draft.current)
  }
  const latest = useRef(keep)
  latest.current = keep
  useEffect(() => () => latest.current(), [])
  if (text === null) return null
  return (
    <div
      ref={box}
      className="sb-type nodrag nopan nowheel"
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return
        keep()
        done?.()
      }}
      onKeyDown={(e) => {
        e.stopPropagation()
        // Leaving the text keeps it, above.
        if (e.key === 'Escape' && !e.defaultPrevented) e.currentTarget.closest<HTMLElement>('.sb-board')?.focus({ preventScroll: true })
      }}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <NoteView
        key={card.path ?? 'text'}
        path={card.path ?? BOARD_PATH}
        text={text}
        paths={host.paths}
        onChange={(t) => void (draft.current = t)}
        onSave={keep}
        onFollowLink={(p) => host.openNote(p)}
        onFollowLinkInNew={(p) => host.openNote(p, true)}
        onCreateNote={() => {}}
        onFilesAdded={() => void host.refresh()}
        onError={host.say}
      />
    </div>
  )
}

export function CardImage({ path }: { path: string }) {
  const url = useImage(path)
  return url ? <img className="sb-image" src={url} alt={nameOfCard({ kind: 'image', path })} draggable={false} /> : null
}

/** What is in a card, to read. */
export function CardBody({ card }: { card: Card }) {
  const [text] = useNoteText(card.kind === 'note' ? card.path! : null)
  if (card.kind === 'image') return <CardImage path={card.path!} />
  if (card.kind === 'web') return <WebBody url={card.url!} />
  const shown = card.kind === 'note' ? text : card.text
  return shown == null ? null : <ReadText markdown={shown} path={card.path ?? BOARD_PATH} />
}
export function WebBody({ url }: { url: string }) {
  const { say } = useHost()
  return (
    <button className="sb-web nodrag" title="Open in your browser" onClick={() => say(`In the real app, your browser now opens ${url}`)}>
      <strong>{siteOf(url)} <ArrowSquareOutIcon size={13} /></strong>
      <span>{url.replace(/^https?:\/\//, '')}</span>
    </button>
  )
}

/** A menu at a point of the page, the app's own look. */
export function Menu({ at, onClose, children }: { at: { x: number; y: number }; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current!
    el.style.left = `${Math.max(4, Math.min(at.x, innerWidth - el.offsetWidth - 6))}px`
    el.style.top = `${Math.max(4, Math.min(at.y, innerHeight - el.offsetHeight - 6))}px`
  })
  useEffect(() => {
    const away = (e: Event) => !ref.current?.contains(e.target as Node) && onClose()
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), onClose())
    window.addEventListener('pointerdown', away, true)
    window.addEventListener('keydown', esc, true)
    return () => (window.removeEventListener('pointerdown', away, true), window.removeEventListener('keydown', esc, true))
  }, [onClose])
  return createPortal(<div ref={ref} className="token-menu sb-menu" role="menu">{children}</div>, document.body)
}
export function Item({ children, hint, danger, onPick }: { children: ReactNode; hint?: string; danger?: boolean; onPick: () => void }) {
  return <button role="menuitem" className={danger ? 'danger' : undefined} onClick={onPick}>{children}{hint && <kbd>{hint}</kbd>}</button>
}
/** The six colours, and none. */
export function Colours({ now, onPick }: { now?: Colour; onPick: (c?: Colour) => void }) {
  return (
    <div className="sb-colours" role="group" aria-label="Colour">
      <button aria-label="No colour" title="No colour" aria-pressed={!now} className="none" onClick={() => onPick(undefined)} />
      {(Object.keys(COLOURS) as Colour[]).map((c) => <button key={c} aria-label={COLOURS[c].name} title={COLOURS[c].name} aria-pressed={now === c} style={{ background: COLOURS[c].hex }} onClick={() => onPick(c)} />)}
    </div>
  )
}

/** The Notes and images in the Notes folder, searched by name. */
export function PickNote({ onPick, not = [] }: { onPick: (path: string) => void; not?: string[] }) {
  const { paths } = useHost()
  const [query, setQuery] = useState('')
  const rows = paths.filter((p) => (/\.md$/i.test(p) || isImagePath(p)) && !not.includes(p) && p.toLowerCase().includes(query.toLowerCase())).slice(0, 9)
  return (
    <div className="sb-pick">
      <label><MagnifyingGlassIcon size={14} /><input autoFocus type="search" placeholder="Note or image" aria-label="Note or image" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && rows[0] && onPick(rows[0])} /></label>
      {rows.map((p) => <button key={p} role="menuitem" onClick={() => onPick(p)}><CardIcon kind={isImagePath(p) ? 'image' : 'note'} />{nameOfCard({ kind: 'note', path: p })}<small>{p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : ''}</small></button>)}
      {!rows.length && <p className="muted">Nothing by that name</p>}
    </div>
  )
}
/** Asks for a web address in a menu. */
export function AskUrl({ onPick }: { onPick: (url: string) => void }) {
  const [url, setUrl] = useState('https://')
  return (
    <div className="sb-pick">
      <label><GlobeIcon size={14} /><input autoFocus aria-label="Web address" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && isWeb(url) && onPick(url.trim())} /></label>
      <button disabled={!isWeb(url)} onClick={() => onPick(url.trim())}>Add web page</button>
    </div>
  )
}
export const cardOfPath = (path: string): Card => ({ kind: isImagePath(path) ? 'image' : 'note', path })
/** Makes an empty Note in the board's folder, under a free name. */
export async function newNote(host: BoardHost): Promise<string | null> {
  for (let n = 1; ; n++) {
    const path = `Story/New Note${n > 1 ? ` ${n}` : ''}.md`
    if (host.paths.includes(path)) continue
    const r = await api.createNote(path, '')
    if (!r.ok) return (host.say(r.error), null)
    await host.refresh()
    return path
  }
}

/** State that outlives a switch of version, with Undo: `mark()` before a change that is one step. */
const kept = new Map<string, { now: unknown; past: unknown[]; future: unknown[] }>()
export function useKept<T>(key: string, first: () => T) {
  if (!kept.has(key)) kept.set(key, { now: first(), past: [], future: [] })
  const store = kept.get(key)!
  const [, draw] = useState(0)
  const set = (next: T | ((now: T) => T)) => {
    store.now = typeof next === 'function' ? (next as (now: T) => T)(store.now as T) : next
    draw((n) => n + 1)
  }
  const mark = () => void (store.past.push(store.now), store.past.length > 100 && store.past.shift(), (store.future = []))
  const step = (from: unknown[], to: unknown[]) => {
    if (!from.length) return
    to.push(store.now)
    set(from.pop() as T)
  }
  return { now: store.now as T, set, mark, undo: () => step(store.past, store.future), redo: () => step(store.future, store.past) }
}

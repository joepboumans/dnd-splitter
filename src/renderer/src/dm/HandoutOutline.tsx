// A shown Note Pin's Handout on the DM Map (#319): its card's outline, where and how big players will see it after Send.
import { Eye, EyeOff, Shield } from 'lucide-react'
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { noteName } from '../../../core/notePins'
import type { Command, HandoutContent, NotePin } from '../../../core/types'
import { api } from '../api'
import { CARD_BASE, CARD_CSS, cardElement, cardTransform } from '../render/handoutCard'
import { readHandoutContent, sameContent } from './handoutContent'
import type { MapView } from './MapView'
import { LibraryRefsContext } from './placeEffect'

/**
 * Reads each shown pin's Note or image whenever the pins, the Notes folder's `paths` or a file it read changes on disk,
 * and hands the Session what changed: players get it on the next Send. Tells `onFiles` every file it read, for the DM
 * Screen to watch (`api.watchNotes`), and `onStatBlocks` the Notes that embed a Stat Block (for Show HP and AC, #327).
 * Returns the content read, by pin id, for the outlines.
 */
export function useHandoutContent(
  pins: NotePin[],
  paths: readonly string[] | null,
  dispatch: (command: Command) => unknown,
  onFiles: (files: string[]) => void,
  onStatBlocks: (paths: string[]) => void,
): Map<string, HandoutContent | null> {
  const library = useContext(LibraryRefsContext).entries
  const [content, setContent] = useState(new Map<string, HandoutContent | null>())
  /** What was last handed to the Session, and for which shown pins. */
  const last = useRef({ key: '', content })
  const files = useRef(new Set<string>())
  const [changes, setChanges] = useState(0)
  useEffect(() => api.onNoteChanged((change) => files.current.has(change.path) && setChanges((n) => n + 1)), [])
  const shown = pins.filter((p) => p.handout).map((p) => [p.id, p.path, !!p.handout?.stats] as const)
  const key = JSON.stringify(shown)
  useEffect(() => {
    if (!paths) return
    const pairs = JSON.parse(key) as [string, string, boolean][]
    let stopped = false
    // Listed afresh: a Note or image made in the app since `paths` was listed would be left out as missing (#334).
    const listed = api.listNotes().then((r) => (r.ok ? r.value.filter((e) => !e.folder).map((e) => e.path) : paths))
    void listed.then((now) => Promise.all(pairs.map(async ([id, path, stats]) => [id, await readHandoutContent(path, now, library, stats)] as const))).then((read) => {
      if (stopped) return
      files.current = new Set(read.flatMap(([, r]) => r.files))
      onFiles([...files.current])
      onStatBlocks([...new Set(read.flatMap(([id, r]) => (r.statBlock ? [pairs.find((p) => p[0] === id)![1]] : [])))])
      // Handed over afresh when the shown pins change: the Session may be another Project's since, which has read none of it.
      const before = last.current.key === key ? last.current.content : new Map<string, HandoutContent | null>()
      const changed = read.filter(([pinId, r]) => !before.has(pinId) || !sameContent(before.get(pinId)!, r.content))
      for (const [pinId, r] of changed) void dispatch({ type: 'setHandoutContent', pinId, content: r.content })
      if (!changed.length && before.size === read.length) return
      last.current = { key, content: new Map(read.map(([pinId, r]) => [pinId, r.content])) }
      setContent(last.current.content)
    })
    return () => {
      stopped = true
    }
  }, [key, paths, changes, library, dispatch, onFiles, onStatBlocks])
  useEffect(() => () => (onFiles([]), onStatBlocks([])), [onFiles, onStatBlocks])
  return content
}

/**
 * The card's outline, turned against the Player Viewport's rotation as players will read it, with a resize corner, Hide
 * and, when its Note embeds a Stat Block, Show HP and AC (#327); dragging it moves the card, not its pin.
 */
export function HandoutOutline({ view, pin, at, content, statBlock, rotation, squarePx, dispatch, onDrag }: {
  view: MapView
  pin: NotePin & { handout: NonNullable<NotePin['handout']> }
  /** Where the card's middle is drawn now, in Map pixels (it may be mid-drag). */
  at: { x: number; y: number }
  content: HandoutContent | null | undefined
  /** Its Note embeds a Stat Block: offers Show HP and AC. */
  statBlock: boolean
  rotation: number
  squarePx: number
  dispatch: (command: Command) => unknown
  /** A press on the card: dragging it moves the card. */
  onDrag: (e: ReactPointerEvent) => void
}) {
  const [width, setWidth] = useState<number | null>(null)
  const shownWidth = width ?? pin.handout.width
  const body = useRef<HTMLDivElement>(null)
  const card = useRef<HTMLDivElement>(null)
  /** The card's laid-out height, for its controls drawn apart from it. */
  const [cardHeight, setCardHeight] = useState(0)
  useLayoutEffect(() => setCardHeight(card.current!.offsetHeight))
  const inner = useMemo(() => (content ? cardElement(content.html).innerHTML : ''), [content])
  useEffect(() => {
    if (!content || !body.current) return
    const urls = content.images.map((bytes) => URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>])))
    body.current.querySelectorAll('img').forEach((img) => (img.src = urls[Number(img.dataset.image)] ?? ''))
    return () => urls.forEach((u) => URL.revokeObjectURL(u))
  }, [content, inner])

  /** The corner: the card keeps its middle where it is and grows or shrinks to the pointer, sent as one step on release. */
  const resize = (e: ReactPointerEvent) => {
    e.stopPropagation()
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    const layer = el.closest('.note-pins-layer')!
    const a = (-rotation * Math.PI) / 180
    let next: number | null = null
    const move = (ev: PointerEvent) => {
      const r = layer.getBoundingClientRect()
      const m = view.toMap({ x: ev.clientX - r.left, y: ev.clientY - r.top })
      const along = (m.x - at.x) * Math.cos(a) + (m.y - at.y) * Math.sin(a)
      next = Math.max(squarePx * 2, 2 * Math.abs(along))
      setWidth(next)
    }
    const up = () => {
      if (next !== null) void dispatch({ type: 'showHandout', pinId: pin.id, width: next })
    }
    // Fired after pointerup and pointercancel alike, since the corner holds the pointer.
    const end = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('lostpointercapture', end)
      setWidth(null)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('lostpointercapture', end)
  }

  const scale = (shownWidth / CARD_BASE) * view.zoom
  const name = noteName(pin.path)
  const place = { position: 'absolute', left: 0, top: 0, width: CARD_BASE, transformOrigin: '0 0', transform: cardTransform(view.toScreen(at), -rotation, scale) } as const
  return (
    <>
      <div className="handout-card handout-outline" ref={card} style={place} role="group" aria-label={`Handout ${name}`} title="Drag to move the card; its pin stays" onPointerDown={onDrag} onDragStart={(e) => e.preventDefault()}>
        <style>{CARD_CSS}</style>
        <div className="handout-outline-content" ref={body} dangerouslySetInnerHTML={{ __html: inner }} />
      </div>
      {/* Over every card, not only its own: another card dragged over this one must not hide its corner or Hide. */}
      <div className="handout-outline-controls" style={{ ...place, height: cardHeight }} role="group" aria-label={`Resize or hide ${name}`}>
        <div className="handout-outline-actions" style={{ transform: `scale(${1 / scale})` }}>
          {statBlock && (
            <button
              className="small toggle"
              aria-pressed={!!pin.handout.stats}
              onClick={() => void dispatch({ type: 'setHandoutStats', pinIds: [pin.id], on: !pin.handout.stats })}
              title={'Show HP and AC\nPlayers see the Armor Class and Hit Points of the Stat Blocks in this Note, after Send'}
            >
              <Shield size={12} /> Show HP and AC
            </button>
          )}
          <button className="small" onClick={() => void dispatch({ type: 'hideHandout', pinId: pin.id })} title="Take the card off the Player Screen on the next Send">
            <EyeOff size={12} /> Hide
          </button>
        </div>
        <span className="handout-outline-resize" style={{ transform: `scale(${1 / scale})` }} onPointerDown={resize} role="separator" aria-label="Resize the Handout" title="Drag to resize the card players see" />
      </div>
    </>
  )
}

/**
 * A Note window's Show to players / Hide, for its Note's pins on the open Map: on shows each of them as a Handout,
 * off hides them all. Players get it on the next Send. Nothing when the Note is not pinned here.
 */
export function HandoutToggle({ path, pins, dispatch, onShow }: { path: string; pins: NotePin[]; dispatch: (command: Command) => unknown; onShow: (path: string) => void }) {
  const own = pins.filter((p) => p.path === path)
  if (!own.length) return null
  const shown = own.some((p) => p.handout)
  const toggle = () => {
    for (const p of own) {
      if (!shown) void dispatch({ type: 'showHandout', pinId: p.id })
      else if (p.handout) void dispatch({ type: 'hideHandout', pinId: p.id })
    }
    if (!shown) onShow(path)
  }
  return shown ? (
    <button className="small" onClick={toggle} title="Take its card off the Player Screen on the next Send">
      <EyeOff size={14} /> Hide
    </button>
  ) : (
    <button className="small" onClick={toggle} title={'Show to players\nA card of this on the Player Screen, after Send'}>
      <Eye size={14} /> Show to players
    </button>
  )
}

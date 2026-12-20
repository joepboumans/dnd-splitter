// A shown Note Pin's Handout on the DM Map (#319): its card's outline, where and how big players will see it after Send.
import { Eye, EyeOff } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { Command, HandoutContent, NotePin } from '../../../core/types'
import { api } from '../api'
import { CARD_BASE, CARD_CSS, cardElement, cardTransform } from '../render/handoutCard'
import { readHandoutContent, sameContent } from './handoutContent'
import type { MapView } from './MapView'

/** How often the shown Notes are read again, so an edit (here or in another app) becomes an Unsent Change. */
const REREAD_MS = 1500

/**
 * Reads each shown pin's Note or image now and every `REREAD_MS`, and hands the Session what changed: players get it on
 * the next Send. Returns the content read, by pin id, for the outlines.
 */
export function useHandoutContent(pins: NotePin[], dispatch: (command: Command) => unknown): Map<string, HandoutContent | null> {
  const [content, setContent] = useState(new Map<string, HandoutContent | null>())
  const last = useRef(content)
  const shown = pins
    .filter((p) => p.handout)
    .map((p) => `${p.id}\t${p.path}`)
    .join('\n')
  useEffect(() => {
    if (!shown) return
    let stopped = false
    // Handed over afresh: the Session may be another Project's since, which has read none of it.
    last.current = new Map()
    const read = async () => {
      const listed = await api.listNotes()
      const paths = listed.ok ? listed.value.filter((e) => !e.folder).map((e) => e.path) : []
      const pairs = shown.split('\n').map((line) => line.split('\t') as [string, string])
      const read = await Promise.all(pairs.map(async ([id, path]) => [id, await readHandoutContent(path, paths)] as const))
      if (stopped) return
      const before = last.current
      if (read.every(([pinId, next]) => before.has(pinId) && sameContent(before.get(pinId)!, next))) return
      for (const [pinId, next] of read) if (!before.has(pinId) || !sameContent(before.get(pinId)!, next)) void dispatch({ type: 'setHandoutContent', pinId, content: next })
      last.current = new Map(read)
      setContent(last.current)
    }
    void read()
    const timer = setInterval(() => void read(), REREAD_MS)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [shown, dispatch])
  return content
}

/** The card's outline, turned against the Player Viewport's rotation as players will read it, with a resize corner and Hide. */
export function HandoutOutline({ view, pin, at, content, rotation, squarePx, dispatch }: {
  view: MapView
  pin: NotePin & { handout: { width: number } }
  /** Where the pin is drawn now, in Map pixels (it may be mid-drag). */
  at: { x: number; y: number }
  content: HandoutContent | null | undefined
  rotation: number
  squarePx: number
  dispatch: (command: Command) => unknown
}) {
  const [width, setWidth] = useState<number | null>(null)
  const shownWidth = width ?? pin.handout.width
  const body = useRef<HTMLDivElement>(null)
  const inner = useMemo(() => (content ? cardElement(content.html).innerHTML : ''), [content])
  useEffect(() => {
    if (!content || !body.current) return
    const urls = content.images.map((bytes) => URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>])))
    body.current.querySelectorAll('img').forEach((img) => (img.src = urls[Number(img.dataset.image)] ?? ''))
    return () => urls.forEach((u) => URL.revokeObjectURL(u))
  }, [content, inner])

  /** The corner: the card keeps its middle on the pin and grows or shrinks to the pointer, sent as one step on release. */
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
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      if (next !== null) void dispatch({ type: 'showHandout', pinId: pin.id, width: next })
      setWidth(null)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
  }

  const scale = (shownWidth / CARD_BASE) * view.zoom
  const name = pin.path.slice(pin.path.lastIndexOf('/') + 1).replace(/\.md$/i, '')
  return (
    <div
      className="handout-card handout-outline"
      style={{ position: 'absolute', left: 0, top: 0, width: CARD_BASE, transformOrigin: '0 0', transform: cardTransform(view.toScreen(at), -rotation, scale) }}
      role="group"
      aria-label={`Handout ${name}`}
    >
      <style>{CARD_CSS}</style>
      <div className="handout-outline-content" ref={body} dangerouslySetInnerHTML={{ __html: inner }} />
      <button className="handout-outline-hide small" style={{ transform: `scale(${1 / scale})` }} onClick={() => void dispatch({ type: 'hideHandout', pinId: pin.id })} title="Take the card off the Player Screen on the next Send">
        <EyeOff size={12} /> Hide
      </button>
      <span className="handout-outline-resize" style={{ transform: `scale(${1 / scale})` }} onPointerDown={resize} role="separator" aria-label="Resize the Handout" title="Drag to resize the card players see" />
    </div>
  )
}

/**
 * A Note window's Show to players / Hide, for its Note's pins on the open Map: on shows each of them as a Handout,
 * off hides them all. Players get it on the next Send. Nothing when the Note is not pinned here.
 */
export function HandoutToggle({ path, pins, dispatch }: { path: string; pins: NotePin[]; dispatch: (command: Command) => unknown }) {
  const own = pins.filter((p) => p.path === path)
  if (!own.length) return null
  const shown = own.some((p) => p.handout)
  const toggle = () => {
    for (const p of own) {
      if (!shown) void dispatch({ type: 'showHandout', pinId: p.id })
      else if (p.handout) void dispatch({ type: 'hideHandout', pinId: p.id })
    }
  }
  return shown ? (
    <button className="small" onClick={toggle} title="Take its card off the Player Screen on the next Send">
      <EyeOff size={14} /> Hide
    </button>
  ) : (
    <button className="small" onClick={toggle} title={'Show to players\nA card of this at its pin on the Player Screen, after Send'}>
      <Eye size={14} /> Show to players
    </button>
  )
}

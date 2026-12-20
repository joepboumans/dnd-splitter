// PROTOTYPE (#315, branch prototype/note-pins), throwaway: Note Pins on the DM Map. Drag a Note or image from the Notes
// tree onto the Map; hover a pin for the split button (floating Note window here, or the side drawer); Show to players
// from the window draws the card's outline on the Map, which players get on the next Send. Pins live in renderer
// memory only: nothing is saved.
import { Eye, EyeOff, FileText, GripHorizontal, Image as ImageIcon, PanelRight, PictureInPicture2, Save, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { isImagePath } from '../../../core/noteLinks'
import type { NoteCard, Point } from '../../../core/types'
import { api } from '../api'
import { sanitizeHandoutHtml } from '../render/handoutHtml'
import { CARD_BASE, CARD_CSS, cardElement, cardTransform } from '../render/noteCard'
import type { MapView } from './MapView'
import { renderNoteWithEmbeds } from './noteRender'
import { NoteImage, NoteView } from './NoteView'

export interface NotePin {
  id: string
  path: string
  at: Point
  /** The Note was deleted: the pin says "Not found" and players see nothing. */
  missing?: boolean
  shown: boolean
  /** The card's width in Map pixels. */
  width: number
  /** What players see, built when first shown: the Note as last saved. */
  card?: Pick<NoteCard, 'html' | 'images'>
}

type WindowMode = 'shared' | 'perNote'
type CardSize = 'resizable' | 'fixed'

const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/i, '')
let pinCounter = 0

async function dataUrl(path: string): Promise<string> {
  const r = await api.readNoteFile(path)
  if (!r.ok) throw new Error(r.error)
  const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase()
  const type = ext === 'svg' ? 'image/svg+xml' : ext === 'jpg' ? 'image/jpeg' : `image/${ext}`
  return new Promise((done) => {
    const reader = new FileReader()
    reader.onload = () => done(reader.result as string)
    reader.readAsDataURL(new Blob([r.value as Uint8Array<ArrayBuffer>], { type }))
  })
}

/** The card's content: the image, or the rendered Note with its Embeds cut down to plain formatting. */
async function cardContent(path: string, paths: readonly string[]): Promise<Pick<NoteCard, 'html' | 'images'>> {
  if (isImagePath(path)) return { html: null, images: [await dataUrl(path)] }
  const note = await api.readNote(path)
  if (!note.ok) throw new Error(note.error)
  const files: string[] = []
  const rendered = await renderNoteWithEmbeds(note.value, path, paths, (file) => api.readNote(file).then((r) => (r.ok ? r.value : null)))
  const html = sanitizeHandoutHtml(rendered, (file) => (files.includes(file) ? files.indexOf(file) : files.push(file) - 1))
  return { html, images: await Promise.all(files.map(dataUrl)) }
}

/** Follows a rename or move in the Notes tree (`to` null: deleted). */
export function pinsAfterMove(pins: NotePin[], from: string, to: string | null): NotePin[] {
  return pins.map((p) => {
    if (p.path !== from && !p.path.startsWith(`${from}/`)) return p
    return to === null ? { ...p, missing: true, shown: false } : { ...p, path: to + p.path.slice(from.length) }
  })
}

export function NotePinsLayer({ view, folder, pins, setPins, squarePx, rotation, onOpenInDrawer, onError }: {
  view: MapView | null
  folder: string | null
  pins: NotePin[]
  setPins: (step: (pins: NotePin[]) => NotePin[]) => void
  squarePx: number
  /** The Player Viewport's rotation: a card reads upright on the Player Display, so its outline here is turned back. */
  rotation: number
  onOpenInDrawer: (path: string) => void
  onError: (message: string) => void
}) {
  const layer = useRef<HTMLDivElement>(null)
  const [paths, setPaths] = useState<string[]>([])
  const [mode, setMode] = useState<WindowMode>('shared')
  const [cardSize, setCardSize] = useState<CardSize>('resizable')
  const [windows, setWindows] = useState<{ pinId: string; x: number; y: number }[]>([])
  const [ghost, setGhost] = useState<Point | null>(null)
  const [, setFrame] = useState(0)
  const defaultWidth = squarePx * 6

  useEffect(() => {
    void api.listNotes().then((r) => r.ok && setPaths(r.value.filter((e) => !e.folder).map((e) => e.path)))
  }, [folder])

  // Follow the DM's pan and zoom.
  useEffect(() => {
    let key = ''
    let raf = 0
    const loop = () => {
      const k = view ? `${view.toScreen({ x: 0, y: 0 }).x},${view.toScreen({ x: 0, y: 0 }).y},${view.zoom}` : ''
      if (k !== key) {
        key = k
        setFrame((n) => n + 1)
      }
      raf = requestAnimationFrame(loop)
    }
    loop()
    return () => cancelAnimationFrame(raf)
  }, [view])

  // Players get the shown cards on the next Send.
  useEffect(() => {
    const cards: NoteCard[] = pins.flatMap((p) => (p.shown && p.card && !p.missing ? [{ id: p.id, at: p.at, width: p.width, ...p.card }] : []))
    void api.dispatch({ type: 'setNoteCards', cards })
  }, [pins])

  // Dropping a Note or image from the tree on the Map pins it there.
  useEffect(() => {
    const host = layer.current?.parentElement
    if (!host || !view) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const local = (e: DragEvent): Point => {
      const r = host.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }
    const over = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('text/plain')) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
      setGhost(local(e))
      clearTimeout(timer)
      timer = setTimeout(() => setGhost(null), 200)
    }
    const drop = (e: DragEvent) => {
      const path = e.dataTransfer?.getData('text/plain')
      setGhost(null)
      if (!path || !paths.includes(path)) return
      e.preventDefault()
      const at = view.toMap(local(e))
      setPins((pins) => [...pins, { id: `pin-${++pinCounter}`, path, at, shown: false, width: defaultWidth }])
    }
    host.addEventListener('dragover', over)
    host.addEventListener('drop', drop)
    return () => {
      host.removeEventListener('dragover', over)
      host.removeEventListener('drop', drop)
    }
  }, [view, paths, setPins, defaultWidth])

  const open = (pin: NotePin) => {
    const s = view?.toScreen(pin.at) ?? { x: 0, y: 0 }
    const w = layer.current?.clientWidth ?? 800
    const h = layer.current?.clientHeight ?? 600
    const at = { x: Math.max(8, Math.min(w - 460, s.x + 90)), y: Math.max(8, Math.min(h - 380, s.y - 60)) }
    setWindows((ws) => {
      if (mode === 'shared') return ws.length ? [{ ...ws[0], pinId: pin.id }] : [{ pinId: pin.id, ...at }]
      return ws.some((x) => x.pinId === pin.id) ? ws : [...ws, { pinId: pin.id, ...at }]
    })
  }

  const update = (id: string, change: Partial<NotePin>) => setPins((pins) => pins.map((p) => (p.id === id ? { ...p, ...change } : p)))
  const show = async (pin: NotePin, on: boolean) => {
    if (!on) return update(pin.id, { shown: false })
    try {
      update(pin.id, { shown: true, card: pin.card ?? (await cardContent(pin.path, paths)) })
    } catch (error) {
      onError((error as Error).message)
    }
  }

  /** Drags a pin to move it; a click without moving opens its floating window. */
  const pinDrag = (pin: NotePin) => (e: ReactPointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('.pin-split')) return
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    const start = { x: e.clientX, y: e.clientY }
    let moved = false
    const move = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 4) return
      moved = true
      const r = layer.current!.getBoundingClientRect()
      update(pin.id, { at: view!.toMap({ x: ev.clientX - r.left, y: ev.clientY - r.top }) })
    }
    const up = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      if (!moved) open(pin)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
  }

  /** The card outline's corner: the card keeps its middle on the pin and grows or shrinks to the pointer. */
  const resize = (pin: NotePin) => (e: ReactPointerEvent) => {
    e.stopPropagation()
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    const a = (-rotation * Math.PI) / 180
    const move = (ev: PointerEvent) => {
      const r = layer.current!.getBoundingClientRect()
      const m = view!.toMap({ x: ev.clientX - r.left, y: ev.clientY - r.top })
      const along = (m.x - pin.at.x) * Math.cos(a) + (m.y - pin.at.y) * Math.sin(a)
      update(pin.id, { width: Math.max(squarePx * 2, 2 * Math.abs(along)) })
    }
    const up = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
  }

  const zoom = view?.zoom ?? 1
  return (
    <div className="note-pins-layer" ref={layer}>
      <style>{CARD_CSS}</style>
      {pins.map((pin) =>
        pin.shown && pin.card && !pin.missing && view ? (
          <CardOutline
            key={`card ${pin.id}`}
            pin={pin}
            transform={cardTransform(view.toScreen(pin.at), -rotation, (pin.width / CARD_BASE) * zoom)}
            counter={CARD_BASE / (pin.width * zoom)}
            resizable={cardSize === 'resizable'}
            onResize={resize(pin)}
            onHide={() => void show(pin, false)}
          />
        ) : null,
      )}
      {view &&
        pins.map((pin) => {
          const s = view.toScreen(pin.at)
          const Icon = isImagePath(pin.path) ? ImageIcon : FileText
          return (
            <div
              key={pin.id}
              className={`note-pin${pin.shown ? ' shown' : ''}${pin.missing ? ' missing' : ''}`}
              style={{ left: s.x, top: s.y }}
              role="button"
              aria-label={`Note Pin ${nameOf(pin.path)}`}
              title={pin.missing ? 'Not found: the Note was deleted. Right-click to unpin' : 'Drag to move · Right-click to unpin'}
              onPointerDown={pinDrag(pin)}
              onContextMenu={(e) => {
                e.preventDefault()
                setPins((pins) => pins.filter((p) => p.id !== pin.id))
                setWindows((ws) => ws.filter((w) => w.pinId !== pin.id))
              }}
            >
              <span className="pin-dot">
                <Icon size={15} />
              </span>
              <span className="pin-label">{pin.missing ? 'Not found' : nameOf(pin.path)}</span>
              {!pin.missing && (
                <span className="pin-split" role="group" aria-label="Open">
                  <button className="pin-split-main" onClick={() => open(pin)} title="Open here, in a window over the Map">
                    <PictureInPicture2 size={14} /> Open
                  </button>
                  <button className="pin-split-side" aria-label="Open in the side drawer" title="Open in the side drawer" onClick={() => onOpenInDrawer(pin.path)}>
                    <PanelRight size={14} />
                  </button>
                </span>
              )}
            </div>
          )
        })}
      {ghost && (
        <div className="note-pin ghost" style={{ left: ghost.x, top: ghost.y }} aria-hidden>
          <span className="pin-dot">
            <FileText size={15} />
          </span>
          <span className="pin-label">Drop to pin here</span>
        </div>
      )}
      {windows.map((w) => {
        const pin = pins.find((p) => p.id === w.pinId)
        return (
          pin && (
            <PinNoteWindow
              key={mode === 'shared' ? 'shared' : w.pinId}
              pin={pin}
              paths={paths}
              at={w}
              onMove={(x, y) => setWindows((ws) => ws.map((o) => (o === w ? { ...o, x, y } : o)))}
              onClose={() => setWindows((ws) => ws.filter((o) => o !== w))}
              onShow={(on) => void show(pin, on)}
              onDrawer={() => onOpenInDrawer(pin.path)}
              onError={onError}
            />
          )
        )
      })}
      <div className="note-pins-proto-bar" role="group" aria-label="Prototype choices">
        <strong>PROTOTYPE</strong>
        <span>Note window</span>
        <div className="segmented">
          <button aria-pressed={mode === 'shared'} className={mode === 'shared' ? 'active' : ''} onClick={() => (setMode('shared'), setWindows((ws) => ws.slice(-1)))} title="One window over the Map; opening another pin shows its Note in it">
            One shared
          </button>
          <button aria-pressed={mode === 'perNote'} className={mode === 'perNote' ? 'active' : ''} onClick={() => setMode('perNote')} title="A window for each pin opened">
            One per Note
          </button>
        </div>
        <span>Card size</span>
        <div className="segmented">
          <button aria-pressed={cardSize === 'resizable'} className={cardSize === 'resizable' ? 'active' : ''} onClick={() => setCardSize('resizable')} title="Drag the card outline's corner on the Map">
            Resizable
          </button>
          <button aria-pressed={cardSize === 'fixed'} className={cardSize === 'fixed' ? 'active' : ''} onClick={() => (setCardSize('fixed'), setPins((ps) => ps.map((p) => ({ ...p, width: defaultWidth }))))} title="Every card 6 Squares wide">
            Fixed
          </button>
        </div>
      </div>
    </div>
  )
}

/** A shown card's outline on the DM Map: where and how big players will see it, turned as they will read it. */
function CardOutline({ pin, transform, counter, resizable, onResize, onHide }: {
  pin: NotePin
  transform: string
  /** Undoes the card's scale, so the handle and Hide keep their size on screen. */
  counter: number
  resizable: boolean
  onResize: (e: ReactPointerEvent) => void
  onHide: () => void
}) {
  const inner = useMemo(() => cardElement({ id: pin.id, at: pin.at, width: pin.width, ...pin.card! }).innerHTML, [pin.id, pin.card])
  return (
    <div className="note-pin-card outline" style={{ position: 'absolute', left: 0, top: 0, width: CARD_BASE, transformOrigin: '0 0', transform }} aria-label={`Card ${nameOf(pin.path)}, shown to players`}>
      <div className="outline-content" dangerouslySetInnerHTML={{ __html: inner }} />
      <button className="outline-hide small" style={{ transform: `scale(${counter})` }} onClick={onHide} title="Take the card off the Player Screen on the next Send">
        <EyeOff size={12} /> Hide
      </button>
      {resizable && <span className="outline-resize" style={{ transform: `scale(${counter})` }} onPointerDown={onResize} role="separator" aria-label="Resize the card" title="Drag to resize the card" />}
    </div>
  )
}

/** A pin's Note in a window floating over the Map, edited with the same live view as the drawer. */
function PinNoteWindow({ pin, paths, at, onMove, onClose, onShow, onDrawer, onError }: {
  pin: NotePin
  paths: string[]
  at: Point
  onMove: (x: number, y: number) => void
  onClose: () => void
  onShow: (on: boolean) => void
  onDrawer: () => void
  onError: (message: string) => void
}) {
  const [text, setText] = useState<string | null>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const image = isImagePath(pin.path)
  useEffect(() => {
    setText(null)
    if (image || pin.missing) return
    void api.readNote(pin.path).then((r) => (r.ok ? (setText(r.value), setDraft(r.value)) : onError(r.error)))
  }, [pin.path, image, pin.missing, onError])
  const dirty = draft !== null && draft !== text
  const save = async () => {
    if (!dirty || draft === null) return
    const r = await api.writeNote(pin.path, draft)
    if (r.ok) setText(draft)
    else onError(r.error)
  }
  const drag = (e: ReactPointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    const dx = e.clientX - at.x
    const dy = e.clientY - at.y
    const move = (ev: PointerEvent) => onMove(ev.clientX - dx, ev.clientY - dy)
    const up = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
  }
  return (
    <section className="pin-note-window" style={{ left: at.x, top: at.y }} aria-label={`Note window ${nameOf(pin.path)}`}>
      <div className="notes-header" onPointerDown={drag}>
        <GripHorizontal size={16} className="muted" />
        <strong className="pin-note-title">
          {nameOf(pin.path)}
          {dirty && ' •'}
        </strong>
        <span className="notes-header-fill" />
        {dirty && (
          <button className="primary small" onClick={() => void save()} title="Save (Ctrl+S)">
            <Save size={14} /> Save
          </button>
        )}
        <button
          className="toggle small"
          aria-pressed={pin.shown}
          disabled={pin.missing}
          onClick={() => onShow(!pin.shown)}
          title={pin.shown ? 'Players see this card after Send. Click to hide it on the next Send' : `Show to players\nA card at this pin, after Send${image ? '' : '; the Note as last saved'}`}
        >
          {pin.shown ? <Eye size={14} /> : <EyeOff size={14} />} Show to players
        </button>
        <button className="icon" aria-label="Open in the side drawer" title="Open in the side drawer" onClick={onDrawer}>
          <PanelRight size={16} />
        </button>
        <button className="icon" aria-label="Close" title="Close" onClick={onClose}>
          <X size={16} />
        </button>
      </div>
      <div className="pin-note-body">
        {pin.missing ? (
          <p className="muted">Not found: the Note was deleted.</p>
        ) : image ? (
          <NoteImage path={pin.path} />
        ) : (
          text !== null && <NoteView key={pin.path} path={pin.path} text={text} paths={paths} onChange={setDraft} onSave={() => void save()} onFollowLink={() => undefined} onCreateNote={() => undefined} />
        )}
      </div>
    </section>
  )
}

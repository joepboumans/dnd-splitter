import { EyeIcon, EyeSlashIcon, FileTextIcon, GraphIcon, ImageIcon, PictureInPictureIcon, PushPinIcon } from '@phosphor-icons/react'
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { fileKind } from '../../../core/noteLinks'
import { pinLabel, pinMissing } from '../../../core/notePins'
import type { Command, NotePin, Point } from '../../../core/types'
import { api } from '../api'
import { HandoutOutline, useHandoutContent } from './HandoutOutline'
import { boxAround } from './freeArea'
import type { OpenHow } from './itemWindowList'
import type { MapView } from './MapView'

/** What of a pin an Item window opened from it leaves in sight: its slip and name, and the split button while that shows. */
const pinBox = (pin: Element) => boxAround(pin, pin.querySelector('.pin-split'))

/** The slip of paper a pin is drawn as, its top right corner folded over (#429), with an icon on it. */
const Slip = ({ children }: { children: ReactNode }) => (
  <span className="pin-slip">
    <svg viewBox="0 0 28 28" aria-hidden>
      <path className="pin-paper" d="M5 1h12l7 7v18a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1z" />
      <path className="pin-fold" d="M17 1v6a1 1 0 0 0 1 1h6z" />
    </svg>
    {children}
  </span>
)

/**
 * The open Map's Note Pins (#317), drawn in HTML over the DM Map; never on the Table View window. Dropping a Note, image or
 * Story Board from the Notes tree on the Map pins it there; dragging a pin moves it, right-clicking unpins it. A click without a
 * drag calls `onOpen` (the Reading window, #394; kept open with Ctrl, as on Open here); hovering shows a split button of icons: Open here,
 * Show to players / Hide, and Keep open. A shown pin's Handout (#319) is drawn as its card's outline, at its own spot
 * (#324): dragging the card moves only the card, dragging the pin only the pin. A Story Board's pin (#531) only opens it: that has
 * one window, always kept open, and is never for players.
 */
export function NotePinsLayer({ view, folder, pins, rotation, squarePx, dispatch, onOpen, onShow, onWatch }: {
  view: MapView | null
  /** The Notes folder, to list its Notes again when the DM picks another. */
  folder: string | null
  pins: NotePin[]
  /** The Table View rectangle's rotation: a Handout reads upright on the Table Display, so its outline here is turned back. */
  rotation: number
  /** Map pixels per Square: a Handout is at least 2 Squares wide. */
  squarePx: number
  dispatch: (command: Command) => unknown
  /** Opens the pin's Note, in a window that is kept open when `keep`; a new one leaves `from`, the pin as drawn, in sight. */
  onOpen: (pin: NotePin, how: Pick<OpenHow, 'keep' | 'from'>) => void
  /** The eye showed the pin's Note to players. */
  onShow: (pin: NotePin) => void
  /** Every file the shown Handouts read, for the DM View to watch for changes on disk. */
  onWatch: (files: string[]) => void
}) {
  const layer = useRef<HTMLDivElement>(null)
  const [paths, setPaths] = useState<string[] | null>(null)
  const [ghost, setGhost] = useState<Point | null>(null)
  /** The pin or Handout being dragged and where it is now, sent as one moveNotePin or moveHandout on release. */
  const [dragging, setDragging] = useState<{ id: string; card: boolean; at: Point } | null>(null)
  const [, setFrame] = useState(0)
  /** The Notes whose Handouts embed a Stat Block, for Show HP and AC (#327). */
  const [statBlocks, setStatBlocks] = useState<string[]>([])
  const handoutContent = useHandoutContent(pins, paths, dispatch, onWatch, setStatBlocks)

  // Read again when a pin's path changes, when a file is added, moved or deleted here (a Handout may embed it, #334),
  // and on coming back to the window, for files changed in another app.
  const pinPaths = JSON.stringify(pins.map((p) => p.path))
  useEffect(() => {
    const list = () =>
      void api.listNotes().then((r) => {
        const next = r.ok ? r.value.filter((e) => !e.folder).map((e) => e.path) : null
        setPaths((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next))
      })
    list()
    const stop = api.onNotesListChanged(list)
    window.addEventListener('focus', list)
    return () => (stop(), window.removeEventListener('focus', list))
  }, [folder, pinPaths])

  // Follow the DM's pan and zoom, and the host's size.
  useEffect(() => view?.onViewChange(() => setFrame((n) => n + 1)), [view])

  // Dropping a Note, image or Story Board from the Notes tree (its path as text/plain) on the Map pins it there.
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
      if (!path || !paths?.includes(path) || fileKind(path) === 'File') return
      e.preventDefault()
      const at = view.toMap(local(e))
      dispatch({ type: 'addNotePin', path, x: at.x, y: at.y })
    }
    host.addEventListener('dragover', over)
    host.addEventListener('drop', drop)
    return () => {
      clearTimeout(timer)
      host.removeEventListener('dragover', over)
      host.removeEventListener('drop', drop)
    }
  }, [view, paths, dispatch])

  /** Dragging a pin, or its Handout outline (`card`), moves it by as much as the pointer moved on the Map. A click without a drag on the pin opens it. */
  const drag = (pin: NotePin, card: boolean) => (e: ReactPointerEvent) => {
    if (e.button !== 0 || !view || (e.target as HTMLElement).closest('.pin-split, button')) return
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    const start = { x: e.clientX, y: e.clientY }
    const onMap = (ev: { clientX: number; clientY: number }) => {
      const r = layer.current!.getBoundingClientRect()
      return view.toMap({ x: ev.clientX - r.left, y: ev.clientY - r.top })
    }
    const grab = onMap(e)
    const from = card && pin.handout ? pin.handout : pin
    let at: Point | null = null
    const move = (ev: PointerEvent) => {
      if (!at && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 4) return
      const now = onMap(ev)
      at = { x: from.x + now.x - grab.x, y: from.y + now.y - grab.y }
      setDragging({ id: pin.id, card, at })
    }
    const up = (ev: PointerEvent) => {
      if (at) dispatch({ type: card ? 'moveHandout' : 'moveNotePin', pinId: pin.id, x: at.x, y: at.y })
      else if (!card) onOpen(pin, { from: pinBox(el), keep: ev.ctrlKey || ev.metaKey })
    }
    // Fired after pointerup and pointercancel alike, since the pin or card holds the pointer.
    const end = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('lostpointercapture', end)
      setDragging(null)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('lostpointercapture', end)
  }

  return (
    <div className="note-pins-layer" ref={layer}>
      {view &&
        pins.map((pin) =>
          pin.handout && !pinMissing(pin.path, paths) ? (
            <HandoutOutline
              key={`handout ${pin.id}`}
              view={view}
              pin={pin as NotePin & { handout: NonNullable<NotePin['handout']> }}
              at={dragging?.id === pin.id && dragging.card ? dragging.at : pin.handout}
              content={handoutContent.get(pin.id)}
              statBlock={statBlocks.includes(pin.path)}
              rotation={rotation}
              squarePx={squarePx}
              dispatch={dispatch}
              onDrag={drag(pin, true)}
            />
          ) : null,
        )}
      {view &&
        pins.map((pin) => {
          const s = view.toScreen(dragging?.id === pin.id && !dragging.card ? dragging.at : pin)
          const label = pinLabel(pin.path, paths)
          const missing = pinMissing(pin.path, paths)
          const kind = fileKind(pin.path)
          const board = kind === 'Story Board'
          const Icon = board ? GraphIcon : kind === 'Image' ? ImageIcon : FileTextIcon
          return (
            <div
              key={pin.id}
              className={`note-pin${missing ? ' missing' : ''}${pin.handout ? ' shown' : ''}`}
              style={{ left: s.x, top: s.y }}
              role="button"
              aria-label={`Note Pin ${label}`}
              aria-description={pin.handout ? 'Shown to players' : undefined}
              title={`${missing ? `Not found: the ${board ? kind : 'Note'} was deleted` : pin.path}\n${board ? 'Click to open it' : 'Click to open here, Ctrl+click to keep it open'} · Drag to move · Right-click to unpin`}
              onPointerDown={drag(pin, false)}
              onContextMenu={(e) => {
                e.preventDefault()
                dispatch({ type: 'removeNotePin', pinId: pin.id })
              }}
            >
              <Slip>
                <Icon size={14} />
              </Slip>
              <span className="pin-label">
                {pin.handout && <EyeIcon size={11} aria-hidden />}
                {label}
              </span>
              {!missing && (
                <span className="pin-split" role="group" aria-label="Open">
                  <button className="pin-split-main" aria-label={`Open ${label} here`} title={board ? 'Open here, in a window over the Map' : 'Open here, in the Reading window over the Map; Ctrl+click to keep it open'} onClick={(e) => onOpen(pin, { from: pinBox(e.currentTarget.closest('.note-pin')!), keep: e.ctrlKey || e.metaKey })}>
                    <PictureInPictureIcon size={14} />
                  </button>
                  {board ? null : pin.handout ? (
                    <button className="pin-split-eye" aria-label={`Hide ${label}`} title="Hide: take its card out of the Table View window on the next Send" onClick={() => dispatch({ type: 'hideHandout', pinId: pin.id })}>
                      <EyeSlashIcon size={14} />
                    </button>
                  ) : (
                    <button className="pin-split-eye" aria-label={`Show ${label} to players`} title="Show to players: a card of this in the Table View window, after Send" onClick={() => {
                        void dispatch({ type: 'showHandout', pinId: pin.id })
                        onShow(pin)
                      }}>
                      <EyeIcon size={14} />
                    </button>
                  )}
                  {!board && (
                    <button className="pin-split-side" aria-label={`Keep ${label} open`} title="Keep open: here, in a window that the next item does not replace" onClick={(e) => onOpen(pin, { from: pinBox(e.currentTarget.closest('.note-pin')!), keep: true })}>
                      <PushPinIcon size={14} />
                    </button>
                  )}
                </span>
              )}
            </div>
          )
        })}
      {ghost && (
        <div className="note-pin ghost" style={{ left: ghost.x, top: ghost.y }} aria-hidden>
          <Slip>
            <FileTextIcon size={14} />
          </Slip>
          <span className="pin-label">Drop to pin here</span>
        </div>
      )}
    </div>
  )
}

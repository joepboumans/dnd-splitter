import { useEffect, useLayoutEffect, useRef, type HTMLAttributes, type ReactNode, type RefObject, type PointerEvent as ReactPointerEvent } from 'react'
import { flushSync } from 'react-dom'
import type { Point, Rect } from '../../../core/types'
import { clampFloat, type FloatRect } from '../../../shared/floatRect'
import { tellOpened } from './dialogs'
import { useKeptFocus } from './keptFocus'

/**
 * A window floating over the Map, the Vault or an Item window: its place, size and stacking (`z`). Dragging its title bar
 * moves it, dragging its corner resizes it. It is shown whole inside its `room`, also after that got smaller; where the DM
 * left it (`place`) is kept. It takes the focus when it opens or comes to the front, unless `quiet`, and keeps it when the
 * button or text that had it goes (`useKeptFocus`), so Esc reaches it.
 */
export function FloatingBox({ box, className, label, place, least, room, z, quiet = false, onUsed, onPlace, bar, barTitle, onBarDoubleClick, children, ...rest }: {
  box: RefObject<HTMLElement>
  className: string
  label: string
  /** Where the DM left it, and how large. */
  place: FloatRect
  /** The least size it can be used at. */
  least: { w: number; h: number }
  /** Where it may lie (`useFloatingRoom`). */
  room: Rect
  z: number
  /** It opened or came to the front without taking the focus. */
  quiet?: boolean
  /** The DM pressed in it, or gave it the focus. */
  onUsed: () => void
  /** The DM moved or resized it. */
  onPlace: (place: FloatRect) => void
  /** What is in the title bar, after its grip. */
  bar: ReactNode
  barTitle: string
  onBarDoubleClick?: () => void
  children: ReactNode
} & Pick<HTMLAttributes<HTMLElement>, 'onKeyDown' | 'onContextMenu' | 'onPointerEnter' | 'onPointerLeave' | 'onMouseDown' | 'onMouseUp'>) {
  const { x, y, w, h } = clampFloat(place, room, least)
  // The corner stops at the edges of the room, or the window would move away from under it.
  const most = { w: room.x + room.width - x, h: room.y + room.height - y }
  useEffect(() => {
    tellOpened()
    const el = box.current
    if (!quiet && el && !el.contains(document.activeElement)) el.focus({ preventScroll: true })
  }, [box, z, quiet])
  const latest = useRef({ x, y, w, h, onPlace })
  latest.current = { x, y, w, h, onPlace }
  // The corner is the browser's own (CSS `resize`), so follow the size it gives.
  useEffect(() => {
    const el = box.current!
    const observer = new ResizeObserver(() => {
      const { x, y, w, h, onPlace } = latest.current
      const [width, height] = [el.offsetWidth, el.offsetHeight]
      // At once: a render that came after the corner moved on would put it back at this size.
      if (width && (width !== w || height !== h)) flushSync(() => onPlace({ x, y, w: width, h: height }))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [box])
  // The browser keeps the size a corner dragged past those edges asked for, and would grow to it once there is room.
  useLayoutEffect(() => {
    Object.assign(box.current!.style, { width: `${w}px`, height: `${h}px` })
  }, [box, w, h, most.w, most.h])
  const { onFocus, onBlur } = useKeptFocus(box)
  /** Whether each of the last two presses on the title bar was beside its buttons: one that goes when pressed, as a Note's Save, leaves the next press to the bar. */
  const beside = useRef([false, false])
  return (
    <section
      ref={box}
      className={className}
      tabIndex={-1}
      role="dialog"
      aria-label={label}
      style={{ left: x, top: y, width: w, height: h, minWidth: least.w, minHeight: least.h, maxWidth: most.w, maxHeight: most.h, zIndex: z }}
      onPointerDownCapture={onUsed}
      onFocusCapture={onUsed}
      onFocus={onFocus}
      onBlur={onBlur}
      {...rest}
    >
      <div
        className="floating-bar"
        title={barTitle}
        onPointerDown={(e) => {
          const onButton = !!(e.target as HTMLElement).closest('button')
          beside.current = [beside.current[1], !onButton]
          if (e.button === 0 && !onButton) drag(e, { x, y }, (at) => onPlace(clampFloat({ ...at, w, h }, room, least)))
        }}
        onDoubleClick={() => beside.current.every(Boolean) && onBarDoubleClick?.()}
      >
        {bar}
      </div>
      {children}
    </section>
  )
}

/** Moves a window that is at `from` by its title bar, from a pointer down there. */
function drag(e: ReactPointerEvent, from: Point, onMove: (at: Point) => void) {
  const el = e.currentTarget as HTMLElement
  el.setPointerCapture(e.pointerId)
  const dx = e.clientX - from.x
  const dy = e.clientY - from.y
  let moved = false
  const move = (ev: PointerEvent) => {
    // A press that goes nowhere is no move: the window may be shown elsewhere than the DM left it.
    if (!(moved ||= ev.clientX !== e.clientX || ev.clientY !== e.clientY)) return
    onMove({ x: ev.clientX - dx, y: ev.clientY - dy })
  }
  // Fired after pointerup and pointercancel alike, since the bar holds the pointer.
  const end = () => {
    el.removeEventListener('pointermove', move)
    el.removeEventListener('lostpointercapture', end)
  }
  el.addEventListener('pointermove', move)
  el.addEventListener('lostpointercapture', end)
}

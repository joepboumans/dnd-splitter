import { useEffect, useRef, type HTMLAttributes, type ReactNode, type RefObject, type PointerEvent as ReactPointerEvent } from 'react'
import type { Point } from '../../../core/types'
import { useKeptFocus } from './keptFocus'

interface Size {
  width: number
  height: number
}

/**
 * A window floating over the Map, the Vault or an Item window: its place, size and stacking (`z`). Dragging its title bar
 * moves it, dragging its corner resizes it. It takes the focus when it opens or comes to the front, and keeps it when the
 * button or text that had it goes (`useKeptFocus`), so Esc reaches it.
 */
export function FloatingBox({ box, className, label, at, size, z, onUsed, onMove, onResize, bar, barTitle, onBarDoubleClick, children, ...rest }: {
  box: RefObject<HTMLElement>
  className: string
  label: string
  at: Point
  size: Size
  z: number
  /** The DM pressed in it, or gave it the focus. */
  onUsed: () => void
  onMove: (at: Point) => void
  onResize: (size: Size) => void
  /** What is in the title bar, after its grip. */
  bar: ReactNode
  barTitle: string
  onBarDoubleClick?: () => void
  children: ReactNode
} & Pick<HTMLAttributes<HTMLElement>, 'onKeyDown' | 'onPointerEnter' | 'onPointerLeave' | 'onMouseDown' | 'onMouseUp'>) {
  useEffect(() => {
    const el = box.current
    if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true })
  }, [box, z])
  const latest = useRef({ size, onResize })
  latest.current = { size, onResize }
  // The corner is the browser's own (CSS `resize`), so follow the size it gives.
  useEffect(() => {
    const el = box.current!
    const observer = new ResizeObserver(() => {
      const { size, onResize } = latest.current
      const [width, height] = [el.offsetWidth, el.offsetHeight]
      if (width && (width !== size.width || height !== size.height)) onResize({ width, height })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [box])
  const { onFocus, onBlur } = useKeptFocus(box)
  return (
    <section
      ref={box}
      className={className}
      tabIndex={-1}
      role="dialog"
      aria-label={label}
      style={{ left: at.x, top: at.y, width: size.width, height: size.height, zIndex: z }}
      onPointerDownCapture={onUsed}
      onFocusCapture={onUsed}
      onFocus={onFocus}
      onBlur={onBlur}
      {...rest}
    >
      <div
        className="notes-header"
        title={barTitle}
        onPointerDown={(e) => drag(e, at, onMove)}
        onDoubleClick={(e) => !(e.target as HTMLElement).closest('button') && onBarDoubleClick?.()}
      >
        {bar}
      </div>
      {children}
    </section>
  )
}

/** Moves a window that is at `from` by its title bar, from a pointer down there. */
function drag(e: ReactPointerEvent, from: Point, onMove: (at: Point) => void) {
  if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return
  const el = e.currentTarget as HTMLElement
  el.setPointerCapture(e.pointerId)
  const dx = e.clientX - from.x
  const dy = e.clientY - from.y
  const move = (ev: PointerEvent) => onMove({ x: ev.clientX - dx, y: ev.clientY - dy })
  // Fired after pointerup and pointercancel alike, since the bar holds the pointer.
  const end = () => {
    el.removeEventListener('pointermove', move)
    el.removeEventListener('lostpointercapture', end)
  }
  el.addEventListener('pointermove', move)
  el.addEventListener('lostpointercapture', end)
}

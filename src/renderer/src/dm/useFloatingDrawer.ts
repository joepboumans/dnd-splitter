import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { clampFloat, docksOnDrop, firstFloat, popsOut, type FloatRect, type NotesPane } from '../../../shared/notesPane'

const windowSize = () => ({ width: window.innerWidth, height: window.innerHeight })

/**
 * The Notes drawer docked or floating (#299, #313): dragging its header bar pulls the docked drawer out over the Map,
 * moves the floating window, and docks it when dropped on the right edge; Pop out and Dock do the same by button. CSS
 * resize does the floating window's corner.
 */
export function useFloatingDrawer(box: RefObject<HTMLElement | null>, pane: NotesPane, onPane: (pane: NotesPane, save?: boolean) => void) {
  const [dockHint, setDockHint] = useState(false)
  const floating = pane.floating && pane.float !== null
  // shortcut: clamped when drawn, not on every window resize; a resize redraws soon enough through other state.
  const float = pane.float && clampFloat(pane.float, windowSize())
  const latest = useRef({ pane, onPane })
  latest.current = { pane, onPane }
  // Follow the size CSS resize lands on, and keep it once the DM stops dragging.
  useEffect(() => {
    const el = box.current
    if (!floating || !el) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const observer = new ResizeObserver(() => {
      const { pane, onPane } = latest.current
      if (!pane.float || (el.offsetWidth === pane.float.w && el.offsetHeight === pane.float.h)) return
      const next = { ...pane, float: { ...pane.float, w: el.offsetWidth, h: el.offsetHeight } }
      onPane(next)
      clearTimeout(timer)
      timer = setTimeout(() => onPane(next, true), 300)
    })
    observer.observe(el)
    return () => {
      observer.disconnect()
      clearTimeout(timer)
    }
  }, [floating, box])

  /** Where the pointer grabbed the floating window, and where it is now; `at` is null while still docked. */
  const drag = useRef<{ dx: number; dy: number; at: FloatRect | null } | null>(null)
  const header = {
    onPointerDown: (e: PointerEvent) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest('button, input, a')) return
      e.currentTarget.setPointerCapture(e.pointerId)
      drag.current = floating && float ? { dx: e.clientX - float.x, dy: e.clientY - float.y, at: float } : { dx: 0, dy: 0, at: null }
    },
    onPointerMove: (e: PointerEvent) => {
      const d = drag.current
      if (!d) return
      if (!d.at) {
        // Docked: pulled out over the Map, it pops out under the pointer and the same drag carries on.
        if (!popsOut(e.clientX, box.current?.getBoundingClientRect().left ?? 0)) return
        const size = pane.float ?? firstFloat(windowSize())
        d.dx = Math.min(120, size.w / 3)
        d.dy = 14
        d.at = size
      }
      d.at = clampFloat({ ...d.at, x: e.clientX - d.dx, y: e.clientY - d.dy }, windowSize())
      setDockHint(docksOnDrop(e.clientX, window.innerWidth))
      onPane({ floating: true, float: d.at })
    },
    onPointerUp: (e: PointerEvent) => drop(e),
    onLostPointerCapture: (e: PointerEvent) => drop(e),
  }
  const drop = (e: PointerEvent) => {
    const d = drag.current
    if (!d) return
    drag.current = null
    setDockHint(false)
    if (d.at) onPane({ floating: !docksOnDrop(e.clientX, window.innerWidth), float: d.at }, true)
  }
  const popOut = () => onPane({ floating: true, float: clampFloat(pane.float ?? firstFloat(windowSize()), windowSize()) }, true)
  const dock = () => onPane({ ...pane, floating: false }, true)

  return { floating, float, dockHint, header, popOut, dock }
}

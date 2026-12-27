import type { MouseEvent } from 'react'
import { DOUBLE_CLICK_MS } from './MapView'
import { pastDragThreshold } from './tools/context'

/** Opens the item of a row of the Vault that was clicked: a double click or Ctrl+click in an Item window that is kept open, a click in the Reading window. */
export function openOnClick(e: MouseEvent<HTMLElement>, open: (how: { keep: boolean }) => void) {
  // Not for a key press on the row, which has no place.
  if (e.detail > 0) takeSecondClick(e, () => open({ keep: true }))
  open({ keep: e.ctrlKey || e.metaKey || e.detail > 1 })
}

/**
 * After a click on a row, takes the fast clicks that follow in the same place where the row is no longer under them: at the first
 * the Vault may have folded, or the item's window opened over the row, and what is there now must not get them. Where the row is
 * still there, it gets them itself. Until the pointer moves away.
 *
 * Whether a press belongs to a double click is up to the browser, which counts by its own time. That count comes only with the
 * mousedown, after the pointerdown the Map listens to: that is held back, and given to what is there when it was a new click. A touch
 * brings its mousedown only once the finger is up, too late for that, so for touch there is a time.
 */
function takeSecondClick(e: MouseEvent<HTMLElement>, onSecond: () => void) {
  const row = e.currentTarget
  const touch = (e.nativeEvent as PointerEvent).pointerType === 'touch'
  const over = new AbortController()
  const away = (p: PointerEvent) => pastDragThreshold({ x: e.clientX, y: e.clientY }, { x: p.clientX, y: p.clientY })
  const listen = <K extends keyof WindowEventMap>(type: K, on: (e: WindowEventMap[K]) => void) => window.addEventListener(type, on, { signal: over.signal, capture: true })
  let timer: ReturnType<typeof setTimeout> | undefined
  const stop = () => (clearTimeout(timer), over.abort())
  const wait = () => void (touch && (timer = setTimeout(stop, DOUBLE_CLICK_MS)))
  /** The press it took, until the next. */
  let taken: PointerEvent | null = null
  wait()
  listen('pointermove', (m) => !m.buttons && away(m) && stop())
  listen('pointercancel', stop)
  listen('pointerdown', (d) => {
    if (d.button !== 0 || away(d) || row.contains(d.target as Node)) return stop()
    clearTimeout(timer)
    taken = d
    // Not prevented: then no mousedown would follow.
    d.stopPropagation()
  })
  listen('mousedown', (d) => {
    if (!taken || touch || d.detail > 1) return
    stop()
    taken.target!.dispatchEvent(new PointerEvent('pointerdown', taken))
  })
  for (const type of ['mousedown', 'pointerup', 'mouseup', 'click', 'dblclick'] as const)
    listen(type, (after) => {
      if (!taken) return
      after.preventDefault()
      after.stopPropagation()
    })
  listen('click', () => taken && (onSecond(), wait()))
}

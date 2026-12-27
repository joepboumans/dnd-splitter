import type { MouseEvent } from 'react'
import { DOUBLE_CLICK_MS } from './MapView'
import { pastDragThreshold } from './tools/context'

/** Opens the item of a row of the Vault that was clicked: a double click or Ctrl+click in an Item window that is kept open, a click in the Reading window. */
export function openOnClick(e: MouseEvent, open: (how: { keep: boolean }) => void) {
  const keep = e.ctrlKey || e.metaKey || e.detail > 1
  if (!keep) letSecondClickThrough(e)
  open({ keep })
}

/**
 * After a click `e` on a row of the Vault: until the pointer moves or a second click is too late, clicks go through the Item
 * windows, so one just opened over the row leaves it the second click of a double click.
 */
function letSecondClickThrough(e: MouseEvent) {
  const layer = e.currentTarget.closest('.item-windows')!
  const from = { x: e.clientX, y: e.clientY }
  const over = new AbortController()
  layer.classList.add('awaits-second-click')
  const timer = setTimeout(() => over.abort(), DOUBLE_CLICK_MS)
  over.signal.onabort = () => (clearTimeout(timer), layer.classList.remove('awaits-second-click'))
  window.addEventListener('pointermove', (m) => pastDragThreshold(from, { x: m.clientX, y: m.clientY }) && over.abort(), { signal: over.signal, capture: true })
}

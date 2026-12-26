import { useRef } from 'react'
import { draggedPanelWidth, MIN_PANEL_WIDTH, type ResizablePanel } from '../../../shared/panelWidths'

const LABELS: Record<ResizablePanel, string> = {
  rightPanel: 'Resize what is under the Dock',
  libraryDrawer: 'Resize the Library',
  notesDrawer: 'Resize the Notes',
  combatColumn: 'Resize the Combat column',
}
/** Arrow keys move the edge this far. */
const KEY_STEP = 20

/**
 * The drag handle on a panel's inner edge (ADR-0014). The panel follows the pointer while dragging (`onResize`); the
 * width, at most `max` for the other panels' sake, is remembered once the DM lets go (`onCommit`), of the pointer or of an arrow key.
 */
export function PanelResizer({ panel, width, max, onResize, onCommit }: { panel: ResizablePanel; width: number; max: number; onResize: (width: number) => void; onCommit: (width: number) => void }) {
  const drag = useRef<{ x: number; width: number; last: number; moved: boolean } | null>(null)
  const end = () => {
    if (!drag.current) return
    const { last, moved } = drag.current
    drag.current = null
    // Moved and put back is what shows now, so remembered too.
    if (moved) onCommit(last)
  }
  /** The width the arrow keys have moved the edge to, remembered once the key is let go (not on every repeat). */
  const keyed = useRef<number | null>(null)
  const endKeys = () => {
    if (keyed.current === null) return
    const last = keyed.current
    keyed.current = null
    onCommit(last)
  }
  return (
    <div
      className="panel-resizer"
      role="separator"
      aria-orientation="vertical"
      aria-label={LABELS[panel]}
      aria-valuenow={width}
      aria-valuemin={MIN_PANEL_WIDTH}
      aria-valuemax={max}
      tabIndex={0}
      title="Drag to make the panel wider or narrower"
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { x: e.clientX, width, last: width, moved: false }
      }}
      onPointerMove={(e) => {
        if (!drag.current) return
        const next = Math.min(max, draggedPanelWidth(panel, drag.current.width, e.clientX - drag.current.x))
        if (next === drag.current.last) return
        drag.current.last = next
        drag.current.moved = true
        onResize(next)
      }}
      onPointerUp={end}
      onLostPointerCapture={end}
      onKeyDown={(e) => {
        const dx = e.key === 'ArrowLeft' ? -KEY_STEP : e.key === 'ArrowRight' ? KEY_STEP : 0
        if (!dx) return
        e.preventDefault()
        e.stopPropagation()
        const next = Math.min(max, draggedPanelWidth(panel, width, dx))
        // As wide as there is room for: the wider width the DM chose stays, for when there is (ADR-0038).
        if (next === width) return
        keyed.current = next
        onResize(next)
      }}
      onKeyUp={(e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') endKeys()
      }}
      onBlur={endKeys}
    />
  )
}

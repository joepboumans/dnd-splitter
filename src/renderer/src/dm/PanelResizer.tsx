import { useRef } from 'react'
import { draggedPanelWidth, MAX_PANEL_WIDTH, MIN_PANEL_WIDTH, type ResizablePanel } from '../../../shared/panelWidths'

const LABELS: Record<ResizablePanel, string> = { rightPanel: 'Resize the right panel', libraryDrawer: 'Resize the Library' }
/** Arrow keys move the edge this far. */
const KEY_STEP = 20

/**
 * The drag handle on a panel's inner edge (ADR-0014). The panel follows the pointer while dragging (`onResize`); the
 * width is remembered once the DM lets go (`onCommit`).
 */
export function PanelResizer({ panel, width, onResize, onCommit }: { panel: ResizablePanel; width: number; onResize: (width: number) => void; onCommit: (width: number) => void }) {
  const drag = useRef<{ x: number; width: number; last: number } | null>(null)
  const end = () => {
    if (!drag.current) return
    const { last, width: start } = drag.current
    drag.current = null
    if (last !== start) onCommit(last)
  }
  return (
    <div
      className="panel-resizer"
      role="separator"
      aria-orientation="vertical"
      aria-label={LABELS[panel]}
      aria-valuenow={width}
      aria-valuemin={MIN_PANEL_WIDTH}
      aria-valuemax={MAX_PANEL_WIDTH}
      tabIndex={0}
      title="Drag to make the panel wider or narrower"
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { x: e.clientX, width, last: width }
      }}
      onPointerMove={(e) => {
        if (!drag.current) return
        const next = draggedPanelWidth(panel, drag.current.width, e.clientX - drag.current.x)
        if (next === drag.current.last) return
        drag.current.last = next
        onResize(next)
      }}
      onPointerUp={end}
      onLostPointerCapture={end}
      onKeyDown={(e) => {
        const dx = e.key === 'ArrowLeft' ? -KEY_STEP : e.key === 'ArrowRight' ? KEY_STEP : 0
        if (!dx) return
        e.preventDefault()
        e.stopPropagation()
        const next = draggedPanelWidth(panel, width, dx)
        onResize(next)
        onCommit(next)
      }}
    />
  )
}

// The Grip (⋮⋮) a row or a Group header is dragged by, on the Start combat screen and in the Combat Tracker during
// Combat (ADR-0018). The drag itself is `useRowDrag` (rowDrag.ts); what a drop does is core/dragOrder.ts.
import { DotsSixVerticalIcon } from '@phosphor-icons/react'
import type { PointerEvent } from 'react'

/** The Grip at the start of a row or Group header; pressing it starts the drag. */
export function DragGrip({ name, group, onPointerDown }: { name: string; group?: boolean; onPointerDown: (e: PointerEvent) => void }) {
  return (
    <span
      className="drag-grip"
      role="button"
      aria-label={`Drag ${name}`}
      title={
        group
          ? 'Drag to move the whole Group (its initiative stays); Esc cancels'
          : 'Drag to reorder (its initiative stays); a monster whose gap is inside a Group joins it. Esc cancels'
      }
      onClick={(e) => e.stopPropagation()}
      onPointerDown={onPointerDown}
    >
      <DotsSixVerticalIcon size={16} />
    </span>
  )
}

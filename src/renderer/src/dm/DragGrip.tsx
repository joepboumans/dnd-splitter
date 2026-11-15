// The grip handle (⋮⋮) a row is dragged by, on the Start combat screen and in the Combat Tracker during Combat
// (ADR-0016). What a drop does is decided in core/dragOrder.ts; this only starts and ends the drag.

/** The grip at the start of a row; dragging it drags the whole row (the row shows as the drag image). */
export function DragGrip({ name, onDragStart, onDragEnd }: { name: string; onDragStart: () => void; onDragEnd: () => void }) {
  return (
    <span
      className="drag-grip"
      draggable
      role="button"
      aria-label={`Drag ${name}`}
      title="Drag to reorder (its initiative stays); a monster dropped on a Group joins it"
      onClick={(e) => e.stopPropagation()}
      onDragStart={(e) => {
        e.stopPropagation()
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', name)
        const row = e.currentTarget.closest('li')
        if (row) e.dataTransfer.setDragImage(row, 12, 12)
        onDragStart()
      }}
      onDragEnd={onDragEnd}
    >
      ⋮⋮
    </span>
  )
}

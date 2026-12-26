import { XIcon } from '@phosphor-icons/react'
import type { ReactNode } from 'react'

/** One section of what opens under the Dock or above the Hotbar, or of the Details. `onClose` adds a button that clears the selection. Without a `title` it has no header. */
export function Panel({ title, label, onClose, children }: { title?: ReactNode; label: string; onClose?: () => void; children: ReactNode }) {
  return (
    <section className="panel" aria-label={label}>
      {title && (
        <header className="panel-title">
          <h2>{title}</h2>
          {onClose && (
            <button className="icon small" onClick={onClose} title="Clear the selection (Esc)" aria-label="Clear selection">
              <XIcon size={14} />
            </button>
          )}
        </header>
      )}
      <div className="panel-body">{children}</div>
    </section>
  )
}

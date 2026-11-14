import type { ReactNode } from 'react'

/** One section of the right panel. `onClose` adds a button that clears the selection. */
export function Panel({ title, label, onClose, children }: { title: ReactNode; label: string; onClose?: () => void; children: ReactNode }) {
  return (
    <section className="panel" aria-label={label}>
      <header className="panel-title">
        <h2>{title}</h2>
        {onClose && (
          <button className="small" onClick={onClose} title="Clear the selection (Esc)" aria-label="Clear selection">
            ✕
          </button>
        )}
      </header>
      <div className="panel-body">{children}</div>
    </section>
  )
}

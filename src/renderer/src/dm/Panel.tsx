import { XIcon } from '@phosphor-icons/react'
import type { ReactElement, ReactNode } from 'react'

/** A Panel's header, with a button that clears the selection for `onClose`; without a title there is none, so nothing to close it with. */
type Header = { title: ReactElement | string; onClose?: () => void } | { title?: undefined; onClose?: undefined }

/** One section of what opens under the Dock or above the Hotbar, or of the Details. */
export function Panel({ title, label, onClose, children }: Header & { label: string; children: ReactNode }) {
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

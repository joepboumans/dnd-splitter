import { XIcon } from '@phosphor-icons/react'
import type { ReactNode } from 'react'
import { useEscape } from './dialogs'

/**
 * A pop-up under the Dock (#380), over the panels and windows; it dims nothing, so the DM sees the Map change. Esc, its ✕
 * or a click outside closes it and does nothing else. The Dock stays in reach (`over` in Dock.tsx), and a question lies above it.
 */
export function DockPopup({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  // A dialog over it, such as a question, takes its own Esc.
  useEscape(() => !document.querySelector('.modal-backdrop:not(.aside)') && onClose())
  return (
    <>
      {/* It closes once the button is up: any sooner, and the Map would get the rest of the click. A press that starts in the pop-up is no click here. */}
      <div className="dock-popup-behind" onClick={onClose} onAuxClick={(e) => e.button === 1 && onClose()} onContextMenu={onClose} />
      <section className="dock-popup" role="dialog" aria-label={title}>
        <header>
          <h2>{title}</h2>
          <button className="icon small" onClick={onClose} title="Close (Esc)" aria-label="Close">
            <XIcon size={14} />
          </button>
        </header>
        {children}
      </section>
    </>
  )
}

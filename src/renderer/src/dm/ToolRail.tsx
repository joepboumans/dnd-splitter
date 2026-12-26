import type { ReactNode } from 'react'
import { QuestionIcon } from '@phosphor-icons/react'

/**
 * What is left of the DM View's Tool Rail on the left, until the Dock replaces it (ADR-0038): the buttons passed as
 * children (the Combat Tracker, Library, Notes, Table View settings and File), then Help. The tools are in the Hotbar.
 */
export function ToolRail({ helpOpen, onHelp, children }: { helpOpen: boolean; onHelp: () => void; children: ReactNode }) {
  return (
    <nav className="rail" aria-label="Tool Rail">
      <div className="rail-group bottom">{children}</div>
      <div className="rail-group">
        <button className={`icon${helpOpen ? ' active' : ''}`} aria-label="Help" aria-pressed={helpOpen} title={`Help (?)\nEvery shortcut and mouse control on the DM View`} onClick={onHelp}>
          <QuestionIcon size={20} />
        </button>
      </div>
    </nav>
  )
}

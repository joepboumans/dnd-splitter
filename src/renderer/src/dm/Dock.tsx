import type { ReactNode } from 'react'
import { BooksIcon, FolderIcon, NotebookIcon, QuestionIcon, SlidersHorizontalIcon, StackIcon, SwordIcon, VaultIcon, type Icon } from '@phosphor-icons/react'

/** The Dock's width with its buttons in one row (px), to keep the Map tabs clear of it. */
export const DOCK_WIDTH = 312

interface DockButton {
  name: string
  icon: Icon
  /** The tooltip under its name: what it opens. */
  hint: string
  shortcut?: string
}

const BUTTONS = {
  onThisMap: { name: 'On this Map', icon: StackIcon, hint: 'The Areas and Effect Markers of the open Map: reveal, hide or select them' },
  tracker: { name: 'Combat Tracker', icon: SwordIcon, shortcut: 'T', hint: 'Every Token and PC; Start combat from its header' },
  vault: { name: 'Vault', icon: VaultIcon, shortcut: 'L', hint: 'Your Stat Blocks, Spells, Lair Actions and Conditions: open them and place them on the Map' },
  library: { name: 'Library', icon: BooksIcon, hint: 'Your Library in a drawer: search and filter it, make, edit, import and export what is in it' },
  notes: { name: 'Notes', icon: NotebookIcon, shortcut: 'J', hint: 'Your Notes folder (an Obsidian vault works): read, edit and link Notes' },
  tableViewSettings: { name: 'Table View settings', icon: SlidersHorizontalIcon, hint: 'Show or hide the Table View window, Table Display, grid overlays' },
  file: { name: 'File', icon: FolderIcon, hint: 'Project file: Import Map, Open, Save as, Appearance' },
  help: { name: 'Help', icon: QuestionIcon, shortcut: '?', hint: 'Every shortcut and mouse control on the DM View' },
} satisfies Record<string, DockButton>

export type DockPlace = keyof typeof BUTTONS

/**
 * The Dock at the DM View's top right (GLOSSARY, ADR-0038): a button for each place it opens and closes. `open` says which
 * are open; `saveStatus` is File's, with a warning dot when `saveFails`.
 */
export function Dock({ open, onToggle, ready, saveStatus, saveFails }: { open: Record<DockPlace, boolean>; onToggle: (place: DockPlace) => void; ready: boolean; saveStatus: string; saveFails: boolean }) {
  const button = (place: DockPlace, extra?: ReactNode) => {
    const { name, icon: Icon, hint, shortcut }: DockButton = BUTTONS[place]
    // These show the open Project, so they wait for it.
    const waits = !ready && (place === 'onThisMap' || place === 'tracker' || place === 'tableViewSettings')
    return (
      <button
        key={place}
        className={`icon${open[place] ? ' active' : ''}`}
        aria-label={name}
        aria-pressed={open[place]}
        disabled={waits}
        onClick={() => onToggle(place)}
        title={`${name}${shortcut ? ` (${shortcut})` : ''}\n${hint}${place === 'file' ? `\n${saveStatus}` : ''}`}
      >
        <Icon size={20} />
        {extra}
      </button>
    )
  }
  return (
    <nav className="dock" aria-label="Dock">
      {(Object.keys(BUTTONS) as DockPlace[]).map((place) => button(place, place === 'file' && saveFails && <span className="warning-dot" aria-hidden />))}
    </nav>
  )
}

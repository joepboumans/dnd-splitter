import { ArrowsClockwiseIcon, FolderOpenIcon, MonitorIcon, PaletteIcon, SignpostIcon, type Icon } from '@phosphor-icons/react'
import type { ReactNode } from 'react'
import { DockPopup } from './DockPopup'

const PAGES = {
  tableView: { name: 'Table View', icon: MonitorIcon },
  appearance: { name: 'Appearance', icon: PaletteIcon },
  folders: { name: 'Folders', icon: FolderOpenIcon },
  updates: { name: 'Updates', icon: ArrowsClockwiseIcon },
  tour: { name: 'Guided tour', icon: SignpostIcon },
} satisfies Record<string, { name: string; icon: Icon }>

export type SettingsPage = keyof typeof PAGES

/** Settings (GLOSSARY, #380): what the DM sets once, one page at a time. App keeps which page is open. */
export function Settings({ page, onPage, pages, onClose }: { page: SettingsPage; onPage: (page: SettingsPage) => void; pages: Record<SettingsPage, ReactNode>; onClose: () => void }) {
  return (
    <DockPopup title="Settings" onClose={onClose}>
      <div className="settings">
        <nav aria-label="Settings pages">
          {(Object.keys(PAGES) as SettingsPage[]).map((id) => {
            const { name, icon: Icon } = PAGES[id]
            return (
              <button key={id} className={id === page ? 'active' : ''} aria-pressed={id === page} onClick={() => onPage(id)}>
                <Icon size={16} />
                {name}
              </button>
            )
          })}
        </nav>
        {/* Keyed, so each page opens scrolled to its top. */}
        <section key={page} className="settings-page" aria-label={PAGES[page].name}>
          {pages[page]}
        </section>
      </div>
    </DockPopup>
  )
}

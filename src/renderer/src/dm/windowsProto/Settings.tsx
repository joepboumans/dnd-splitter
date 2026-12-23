/**
 * PROTOTYPE (#355): Settings holds what the DM sets once: the Table View, Appearance, the Vault's folders and the app
 * itself. File keeps what is done to a Project. Today's dialogs are drawn inside it unchanged.
 */
import { FolderOpen, Info, Monitor, Palette } from 'lucide-react'
import type { ReactNode } from 'react'
import type { DmScreenModel } from '../../../../core/types'
import type { AppStatus, Dispatch, LibraryView } from '../../../../shared/api'
import { api } from '../../api'
import { AppearanceDialog, appearanceOf } from '../Appearance'
import { InlineDialog, PlayerScreenDialog, UpdatesField } from '../dialogs'
import { CloseButton } from './Vault'

export type SettingsPage = 'table' | 'appearance' | 'folders' | 'app'
const PAGES = [
  { id: 'table', label: 'Table View', icon: Monitor },
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'folders', label: 'Vault folders', icon: FolderOpen },
  { id: 'app', label: 'App', icon: Info },
] as const

export interface SettingsProps {
  page: SettingsPage
  setPage: (p: SettingsPage) => void
  model: DmScreenModel
  status: AppStatus | null
  library: LibraryView | null
  dispatch: Dispatch
  onFogEdge: () => void
  onChooseNotesFolder: () => void
  onLibraryChange: (l: LibraryView) => void
  onTour: () => void
  onClose: () => void
}

function Page({ id, ...p }: SettingsProps & { id: SettingsPage }): ReactNode {
  if (id === 'table') return <InlineDialog.Provider value><PlayerScreenDialog model={p.model} status={p.status} dispatch={p.dispatch} onFogEdge={p.onFogEdge} onClose={() => {}} /></InlineDialog.Provider>
  if (id === 'appearance') return <InlineDialog.Provider value><AppearanceDialog appearance={appearanceOf(p.status)} onClose={() => {}} /></InlineDialog.Provider>
  if (id === 'app')
    return (
      <div className="settings-part">
        <UpdatesField status={p.status} />
        <div className="field"><span>Guided tour</span><button onClick={p.onTour}>Take the tour</button></div>
      </div>
    )
  return (
    <div className="settings-part">
      <div className="field"><span>Library</span><span className="muted small path">{p.library?.folder}</span><button onClick={() => void api.chooseLibraryFolder().then((r) => r.ok && p.onLibraryChange(r.library))}>Choose…</button></div>
      <p className="muted small">Shared by all your Projects.</p>
      <div className="field"><span>Notes folder</span><span className="muted small path">{p.model.notesFolder ?? 'None'}</span><button onClick={p.onChooseNotesFolder}>Choose…</button></div>
      <p className="muted small">For this Project; new Projects start with the last one picked.</p>
    </div>
  )
}

/** One page at a time, its pages in a column (`side`) or a row; or all of them under each other (`long`). */
export function SettingsPages({ shape, ...p }: SettingsProps & { shape: 'side' | 'row' | 'long' }) {
  if (shape === 'long')
    return <div className="settings-pages long">{PAGES.map(({ id, label, icon: Icon }) => <section key={id}><h3><Icon size={15} /> {label}</h3><Page {...p} id={id} /></section>)}</div>
  return (
    <div className={`settings-pages ${shape}`}>
      <nav aria-label="Settings pages">
        {PAGES.map(({ id, label, icon: Icon }) => <button key={id} className={p.page === id ? 'active' : ''} aria-pressed={p.page === id} onClick={() => p.setPage(id)}><Icon size={15} /> {label}</button>)}
      </nav>
      <div className="settings-page"><Page {...p} id={p.page} /></div>
    </div>
  )
}

/** Hangs under its dock button; a click anywhere else closes it. */
export function DockPopover({ label, right, onClose, children }: { label: string; right: number; onClose: () => void; children: ReactNode }) {
  return (
    <>
      <div className="dock-popover-behind" onPointerDown={onClose} />
      <section className="dock-popover" role="dialog" aria-label={label} style={{ right }}>
        <header><h2>{label}</h2><CloseButton what={label} onClose={onClose} /></header>
        {children}
      </section>
    </>
  )
}

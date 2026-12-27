import { useState } from 'react'
import type { AppStatus, OpenableFolder } from '../../../shared/api'
import { api } from '../api'

// The pages of Settings (#405) that are small; the Table View's is in dialogs.tsx and the Theme's in Appearance.tsx.

/** The Folders page: where the Library and the Project's Notes are, each with Open folder for the system's file browser. */
export function FoldersSettings({ library, notes, onChooseLibrary, onChooseNotes, onError }: {
  /** The Library folder's path; null while the Library is not read yet. */
  library: string | null
  notes: string | null
  onChooseLibrary: () => void
  onChooseNotes: () => void
  onError: (message: string) => void
}) {
  const folder = (which: OpenableFolder, { name, path, about, onChoose }: { name: string; path: string | null; about: string; onChoose: () => void }) => (
    <div className="folder-setting" role="group" aria-label={name}>
      <h3>{name}</h3>
      <div className="row">
        <span className="small folder-path" title={path ?? undefined}>
          {path ?? 'None'}
        </span>
        <button onClick={onChoose} title={`Choose another ${name}`}>
          Choose…
        </button>
        <button disabled={!path} onClick={() => void api.openFolder(which).then((r) => !r.ok && onError(r.error))} title={path ? `Show the ${name} in the file browser` : `There is no ${name} to show yet`}>
          Open folder
        </button>
      </div>
      <p className="muted small">{about}</p>
    </div>
  )
  return (
    <>
      {folder('library', { name: 'Library folder', path: library, about: 'Your monsters, NPCs and Spells, shared by all your Projects.', onChoose: onChooseLibrary })}
      {folder('notes', { name: 'Notes folder', path: notes, about: 'This Project’s Markdown Notes; an Obsidian vault works as it is. New Projects start with the last one picked.', onChoose: onChooseNotes })}
    </>
  )
}

/** The Updates page (#281): whether the app looks for a newer version by itself, and Check now. */
export function UpdatesSettings({ status }: { status: AppStatus | null }) {
  return (
    <div className="field">
      <span>Updates</span>
      <div className="segmented" role="group" aria-label="Updates">
        {[
          { automatic: true, label: 'Automatic', title: 'Look for a newer version when the app starts; it downloads in the background and installs when you quit' },
          { automatic: false, label: 'Manual', title: 'Only look for a newer version when you press Check now' },
        ].map(({ automatic, label, title }) => {
          const on = (status?.checkForUpdates ?? true) === automatic
          return (
            <button key={label} className={on ? 'active' : ''} aria-pressed={on} title={title} onClick={() => void api.setCheckForUpdates(automatic)}>
              {label}
            </button>
          )
        })}
      </div>
      <CheckNow />
    </div>
  )
}

/** Check now and a line saying what it found (#281); the check at start stays silent. */
function CheckNow() {
  const [found, setFound] = useState<string | null>(null)
  const check = async () => {
    setFound('Checking…')
    const result = await api.checkForUpdates()
    setFound(
      result.found === 'failed'
        ? 'Couldn’t check. Are you online?'
        : result.found === 'unavailable'
          ? 'Updates aren’t available in a development run'
          : result.found === 'downloading'
            ? `Downloading v${result.version}…`
            : `Up to date${result.version ? ` (v${result.version})` : ''}`,
    )
  }
  return (
    <>
      <button onClick={() => void check()} disabled={found === 'Checking…'} title="Look for a newer version now">
        Check now
      </button>
      {found && <span className="muted small" role="status">{found}</span>}
    </>
  )
}

/** The Guided tour page (#282); Help has the same button. */
export function TourSettings({ onTour }: { onTour: () => void }) {
  return (
    <>
      <p className="muted small">A short walk over the DM View’s own controls, from the first Map to Combat. It changes nothing in your Project unless you import a Map or open the sample.</p>
      <button onClick={onTour}>Take the tour again</button>
    </>
  )
}

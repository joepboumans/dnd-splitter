import type { DmViewModel } from '../../../core/types'
import type { AppStatus, DispatchResponse } from '../../../shared/api'
import { api } from '../api'
import { startNewProject, useAsk } from './dialogs'
import { DockPopup } from './DockPopup'
import { saveStatusText } from './saveStatus'

/** File (GLOSSARY, #405): what is done with a Project, in a pop-up under the Dock. */
export function FilePopup({
  model,
  status,
  report,
  switchProject,
  onAddMapPiece,
  onClose,
}: {
  model: DmViewModel | null
  status: AppStatus | null
  /** Add Map Piece (ADR-0017): another image or `.dd2vtt` onto the Map. */
  onAddMapPiece: () => Promise<DispatchResponse>
  report: (r: DispatchResponse) => DispatchResponse
  /** Runs an action that may switch Project, asking first about unsaved Note edits. */
  switchProject: (action: () => Promise<DispatchResponse>) => Promise<DispatchResponse>
  onClose: () => void
}) {
  const run = (action: () => Promise<DispatchResponse>) => () =>
    action()
      .then(report)
      .then((r) => r.ok && onClose())
  const ask = useAsk()
  const start = (begin: () => Promise<DispatchResponse>) => () => void startNewProject(ask, model, status, () => switchProject(begin)).then((r) => r && report(r).ok && onClose())
  return (
    <DockPopup title="File" onClose={onClose}>
      <div className="file-popup">
        {model?.map && <p className="project-name">{model.projectName}</p>}
        <p className={`muted small ${status?.lastError ? 'error' : ''}`}>
          {status?.filePath ? <span title={status.filePath}>{status.filePath}</span> : 'Not saved to a file yet: autosaving to the app’s unsaved-Projects folder. Use Save as… to pick a place.'}
          <br />
          {saveStatusText(status)}
        </p>
        <div className="file-actions">
          <button onClick={run(model?.maps.length ? api.importMap : () => switchProject(api.importMap))} title={model?.map ? 'Add a Map to this Project from an image or .dd2vtt' : 'Start a new Project from one image or .dd2vtt'}>
            Import Map…
          </button>
          <button onClick={run(onAddMapPiece)} disabled={!model?.map} title="Add another image or .dd2vtt to this Map, just right of it, to drag into place">
            Add Map Piece…
          </button>
          <button onClick={start(api.newProject)} title="Save this Project and start an empty one; the Table Display settings stay">
            New Project
          </button>
          <button onClick={run(() => switchProject(api.openProject))}>Open…</button>
          <button onClick={start(api.openSample)} title="Save this Project and open the sample: a forest ruin with its Grid set, one Area and two Goblins">
            Open sample
          </button>
          <button onClick={run(api.saveProjectAs)}>Save as…</button>
        </div>
      </div>
    </DockPopup>
  )
}

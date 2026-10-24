import { useEffect, useRef, type ReactNode } from 'react'
import type { Command, DmScreenModel } from '../../../core/types'
import type { AppStatus, DispatchResponse } from '../../../shared/api'
import { displayLabel } from '../../../shared/displayNames'
import { api } from '../api'
import { NumberField, round } from './panels'

type Dispatch = (command: Command) => Promise<DispatchResponse>

/** "All changes saved", "Saving…" or the last save error. */
export function saveStatusText(status: AppStatus | null): string {
  return status?.lastError ? status.lastError : status?.dirty ? 'Saving…' : 'All changes saved'
}

/** An in-app dialog like the monitor picker. Esc or a click outside it closes it. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    // Capture phase, so Esc closes the dialog without also reaching the DM Screen's own shortcuts.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      close.current()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label={title}>
        <h2>{title}</h2>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  )
}

export function FileDialog({
  model,
  status,
  report,
  onClose,
}: {
  model: DmScreenModel | null
  status: AppStatus | null
  report: (r: DispatchResponse) => DispatchResponse
  onClose: () => void
}) {
  const run = (action: () => Promise<DispatchResponse>) => () =>
    action()
      .then(report)
      .then((r) => r.ok && onClose())
  return (
    <Dialog title="File" onClose={onClose}>
      {model?.map && <p className="project-name">{model.projectName}</p>}
      <p className={`muted small ${status?.lastError ? 'error' : ''}`}>
        {status?.filePath ? <span title={status.filePath}>{status.filePath}</span> : 'Not saved to a file yet: autosaving to the app’s unsaved-Projects folder. Use Save as… to pick a place.'}
        <br />
        {saveStatusText(status)}
      </p>
      <div className="row wrap">
        <button onClick={run(api.importMap)}>Import Map…</button>
        <button onClick={run(api.openProject)}>Open…</button>
        <button onClick={run(api.saveProjectAs)}>Save as…</button>
      </div>
    </Dialog>
  )
}

export function PlayerScreenDialog({
  model,
  status,
  dispatch,
  onShow,
  onClose,
}: {
  model: DmScreenModel
  status: AppStatus | null
  dispatch: Dispatch
  /** Starts showing the Player Screen, which first asks where it should go. */
  onShow: () => void
  onClose: () => void
}) {
  const { display, viewport, gridOverlay } = model
  return (
    <Dialog title="Player Screen" onClose={onClose}>
      {status?.playerScreenShown ? (
        <button onClick={() => api.hidePlayerScreen()} title="Close the Player Screen. Showing it again asks where it should go.">
          Hide Player Screen
        </button>
      ) : (
        <button disabled={!model.map} onClick={onShow} title="Open the Player Screen. It shows the last Send, or black until your first Send.">
          Show Player Screen
        </button>
      )}
      <label className="field">
        <span>Player Display</span>
        <select value={status?.playerDisplayId ?? ''} onChange={(e) => api.choosePlayerDisplay(e.target.value === '' ? null : Number(e.target.value))}>
          <option value="">Normal window</option>
          {status?.displays.map((d) => (
            <option key={d.id} value={d.id}>
              {displayLabel(d)}
            </option>
          ))}
        </select>
        <button onClick={() => api.identifyDisplays()} title="Briefly show each monitor's number on it, matching the numbers here.">
          Identify
        </button>
      </label>
      <NumberField label="Diagonal" suffix="cm" value={display.diagonalCm} step={0.1} min={1} onCommit={(diagonalCm) => dispatch({ type: 'setDisplay', diagonalCm })} />
      {status && status.playerDisplayId === null && (
        <p className="muted small">The Player Screen is a normal window, so Table Scale is only a preview. Pick the table monitor above for true one-inch Squares.</p>
      )}
      <p className="muted small">
        {display.widthPx}×{display.heightPx} px · {round(viewport.squaresAcross)} × {round(viewport.squaresDown)} Squares at one Square per inch
      </p>
      <label className="check">
        <input type="checkbox" checked={gridOverlay.dm} onChange={(e) => dispatch({ type: 'setGridOverlay', screen: 'dm', visible: e.target.checked })} />
        Grid on DM Screen
      </label>
      <label className="check">
        <input type="checkbox" checked={gridOverlay.player} onChange={(e) => dispatch({ type: 'setGridOverlay', screen: 'player', visible: e.target.checked })} />
        Grid on Player Screen
      </label>
    </Dialog>
  )
}

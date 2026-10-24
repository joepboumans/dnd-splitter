import { useCallback, useEffect, useRef, useState } from 'react'
import type { Command, DmScreenModel, EffectKind, Point, Rotation, ShapeInput, UnsentChanges } from '../../../core/types'
import type { AppStatus, DispatchResponse } from '../../../shared/api'
import { displayLabel } from '../../../shared/displayNames'
import { api } from '../api'
import { MapView, type Tool } from './MapView'
import { FileDialog, PlayerScreenDialog, saveStatusText } from './dialogs'
import { clickArea, doubleClickArea, type Selection } from './selectTool'
import { AreasPanel, CalibrationPanel, EffectMarkersPanel, PlayerViewportPanel } from './panels'

const TOOLS: { tool: Tool; label: string; key: string; hint: string }[] = [
  { tool: 'select', label: 'Select', key: 's', hint: 'Click an Area or Effect Marker to select it; Shift-click to select several. Double-click an Area to reveal/hide it. Drag to pan; drag an Effect Marker to move it.' },
  { tool: 'viewport', label: 'Player Viewport', key: 'v', hint: 'Drag the Player Viewport rectangle; it snaps to whole Squares. Arrow keys nudge it one Square.' },
  { tool: 'polygon', label: 'Polygon', key: 'p', hint: 'Click Grid corners; click the first corner, double-click or press Enter to finish. Esc cancels.' },
  { tool: 'rectangle', label: 'Rectangle', key: 'b', hint: 'Drag from one corner to the opposite corner.' },
  { tool: 'corners', label: 'Edit corners', key: 'e', hint: 'Drag the corners of the selected Area. Corners snap to the Grid.' },
  { tool: 'marker', label: 'Effect Marker', key: 'm', hint: 'Click to place an Effect Marker at a Grid intersection.' },
  { tool: 'calibrate', label: 'Calibrate', key: 'c', hint: 'Click two Grid corners on the Map, then enter how many Squares apart they are.' },
]

function sendLabel(count: number): string {
  if (count === 0) return 'Nothing to send'
  return `Send ${count} change${count === 1 ? '' : 's'}`
}

function describeUnsent(u: UnsentChanges): string {
  if (u.count === 0) return 'Players already see everything on your screen.'
  if (u.nothingSent) return 'Nothing has been Sent yet: the Player Screen is black.'
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
  const parts = [
    u.areaIds.length > 0 && plural(u.areaIds.length, 'Area'),
    u.effectMarkerIds.length > 0 && plural(u.effectMarkerIds.length, 'Effect Marker'),
    u.removed > 0 && `${u.removed} deleted`,
    u.playerViewport && 'Player Viewport',
    u.gridOverlay && 'grid overlay',
    u.calibration && 'Calibration',
  ].filter(Boolean)
  return `Unsent: ${parts.join(', ')}.`
}

export function App() {
  const hostRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<MapView | null>(null)
  const [model, setModel] = useState<DmScreenModel | null>(null)
  const [status, setStatus] = useState<AppStatus | null>(null)
  const [tool, setTool] = useState<Tool>('select')
  const [markerKind, setMarkerKind] = useState<EffectKind>('sphere')
  const [selectedAreaIds, setSelectedAreaIds] = useState<string[]>([])
  const [selectedMarkerId, setSelectedMarkerId] = useState<string | null>(null)
  const [calibrationPoints, setCalibrationPoints] = useState<Point[]>([])
  const [error, setError] = useState<string | null>(null)
  const [pickingDisplay, setPickingDisplay] = useState(false)
  const [openDialog, setOpenDialog] = useState<'file' | 'playerScreen' | null>(null)
  const modelRef = useRef(model)
  modelRef.current = model
  const selectedRef = useRef(selectedAreaIds)
  selectedRef.current = selectedAreaIds
  const selectedMarkerIdRef = useRef(selectedMarkerId)
  selectedMarkerIdRef.current = selectedMarkerId
  const selectionRef = useRef<Selection>({ areaIds: selectedAreaIds, markerId: selectedMarkerId })
  selectionRef.current = { areaIds: selectedAreaIds, markerId: selectedMarkerId }
  const setSelection = useCallback((selection: Selection) => {
    // Keep the ref current too: the two clicks of a double-click arrive before React re-renders.
    selectionRef.current = selection
    setSelectedAreaIds(selection.areaIds)
    setSelectedMarkerId(selection.markerId)
  }, [])

  const report = useCallback((response: DispatchResponse) => {
    if (!response.ok) setError(response.error)
    return response
  }, [])
  const dispatch = useCallback((command: Command) => api.dispatch(command).then(report), [report])

  // Map view lifecycle.
  useEffect(() => {
    const view = new MapView(hostRef.current!, {
      onAreaClick(areaId, shift) {
        setSelection(clickArea(selectionRef.current, areaId, shift))
      },
      onAreaDoubleClick(areaId) {
        const area = modelRef.current?.areas.find((a) => a.id === areaId)
        if (!area) return
        const { selection, command } = doubleClickArea(selectionRef.current, area)
        setSelection(selection)
        dispatch(command)
      },
      onEmptyClick(shift) {
        if (!shift) {
          setSelectedAreaIds([])
          setSelectedMarkerId(null)
        }
      },
      onMarkerSelect(markerId) {
        setSelectedMarkerId(markerId)
      },
      onMarkerPlaced(markerId) {
        setSelectedMarkerId(markerId)
        setTool('select')
      },
      onShapeDrawn(shape: ShapeInput) {
        const selected = selectedRef.current
        if (selected.length === 1) {
          dispatch({ type: 'addShape', areaId: selected[0], shape })
          return
        }
        const name = `Area ${(modelRef.current?.areas.length ?? 0) + 1}`
        dispatch({ type: 'addArea', name, shapes: [shape] }).then((r) => {
          if (r.ok && r.result.createdId) setSelectedAreaIds([r.result.createdId])
        })
      },
      onCalibrationPoints: setCalibrationPoints,
      onError: setError,
    })
    viewRef.current = view
    const unsubscribers = [
      api.onDmModel((m) => {
        setModel(m)
        view.setModel(m)
      }),
      api.onMapImage((image) => view.setMapImage(image)),
      api.onStatus(setStatus),
    ]
    view.init().then(() => api.ready())
    return () => {
      unsubscribers.forEach((u) => u())
      view.destroy()
    }
  }, [dispatch, setSelection])

  useEffect(() => viewRef.current?.setTool(tool, markerKind), [tool, markerKind])
  useEffect(() => viewRef.current?.setSelection({ areaIds: selectedAreaIds, markerId: selectedMarkerId }), [selectedAreaIds, selectedMarkerId])

  // Drop selections that no longer exist (after undo, delete or opening another Project).
  useEffect(() => {
    if (!model) return
    const areaIds = new Set(model.areas.map((a) => a.id))
    setSelectedAreaIds((ids) => (ids.every((id) => areaIds.has(id)) ? ids : ids.filter((id) => areaIds.has(id))))
    if (selectedMarkerId && !model.effectMarkers.some((m) => m.id === selectedMarkerId)) setSelectedMarkerId(null)
  }, [model, selectedMarkerId])

  /** Centres the Player Viewport on where the DM is looking. An Unsent Change, like any edit. */
  const centreOnMyView = useCallback(() => {
    if (viewRef.current && modelRef.current?.map) dispatch({ type: 'centrePlayerViewport', centre: viewRef.current.viewCentre() })
  }, [dispatch])

  const revertToPlayers = useCallback(() => {
    const unsent = modelRef.current?.unsent
    if (!unsent || unsent.count === 0) return
    const changes = `${unsent.count} Unsent Change${unsent.count === 1 ? '' : 's'}`
    if (confirm(`Discard ${changes} so your screen matches what players see? (Undo with Ctrl+Z)`)) dispatch({ type: 'revert' })
  }, [dispatch])

  // Keyboard shortcuts.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement
      if (target.closest('input, textarea, select')) return
      const ctrl = e.ctrlKey || e.metaKey
      const m = modelRef.current
      if (ctrl && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        dispatch({ type: e.shiftKey ? 'redo' : 'undo' })
      } else if (ctrl && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        dispatch({ type: 'redo' })
      } else if (e.key === 'Escape') {
        viewRef.current?.cancelDraft()
        setCalibrationPoints([])
        setSelectedAreaIds([])
        setSelectedMarkerId(null)
      } else if (e.key === 'Enter') {
        viewRef.current?.finishPolygon()
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedMarkerIdRef.current) {
        dispatch({ type: 'removeEffectMarker', markerId: selectedMarkerIdRef.current })
      } else if (e.key.startsWith('Arrow') && m) {
        e.preventDefault()
        const { square } = m.viewport
        const pps = m.calibration.pixelsPerSquare
        const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key] ?? [0, 0]
        dispatch({
          type: 'movePlayerViewport',
          topLeft: { x: m.calibration.offsetX + (square.col + step[0]) * pps, y: m.calibration.offsetY + (square.row + step[1]) * pps },
        })
      } else if (e.key.toLowerCase() === 'r' && selectedMarkerIdRef.current && m) {
        const marker = m.effectMarkers.find((x) => x.id === selectedMarkerIdRef.current)
        if (marker) dispatch({ type: 'updateEffectMarker', markerId: marker.id, changes: { rotation: marker.rotation + (e.shiftKey ? -15 : 15) } })
      } else if (e.key.toLowerCase() === 'f' && !ctrl && !e.altKey) {
        centreOnMyView()
      } else if (!ctrl && !e.altKey) {
        const match = TOOLS.find((t) => t.key === e.key.toLowerCase())
        if (match) setTool(match.tool)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dispatch, centreOnMyView])

  useEffect(() => {
    if (!error) return
    const t = setTimeout(() => setError(null), 6000)
    return () => clearTimeout(t)
  }, [error])

  const showPlayerScreenOn = async (displayId: number | null) => {
    setPickingDisplay(false)
    await api.choosePlayerDisplay(displayId)
    await api.showPlayerScreen()
  }

  const activeTool = TOOLS.find((t) => t.tool === tool)!
  const drawTarget =
    (tool === 'polygon' || tool === 'rectangle') && model
      ? selectedAreaIds.length === 1
        ? `Adds a Shape to “${model.areas.find((a) => a.id === selectedAreaIds[0])?.name}”.`
        : 'Creates a new Area (select one Area first to add a Shape to it).'
      : ''

  return (
    <div className="app">
      <header className="toolbar">
        <div className="tools">
          {TOOLS.map((t) => (
            <button key={t.tool} className={t.tool === tool ? 'active' : ''} onClick={() => setTool(t.tool)} title={`${t.hint} (${t.key.toUpperCase()})`}>
              {t.label}
            </button>
          ))}
          {tool === 'marker' && (
            <select value={markerKind} onChange={(e) => setMarkerKind(e.target.value as EffectKind)} aria-label="Effect Marker kind">
              <option value="sphere">Sphere</option>
              <option value="cone">Cone</option>
              <option value="line">Line</option>
              <option value="cube">Cube</option>
            </select>
          )}
        </div>
        <div className="tools">
          <button aria-label="File" onClick={() => setOpenDialog('file')} title="Project file: Import Map, Open, Save as">
            📁 File
          </button>
          <button aria-label="Player Screen" disabled={!model} onClick={() => setOpenDialog('playerScreen')} title="Player Screen settings: show/hide, Player Display, grid overlays">
            🖥 Player Screen
          </button>
          <span className={`save-status muted small ${status?.lastError ? 'error' : ''}`} title={status?.filePath ?? undefined}>
            {saveStatusText(status)}
          </span>
          <button disabled={!model?.canUndo} onClick={() => dispatch({ type: 'undo' })} title="Undo (Ctrl+Z)">
            Undo
          </button>
          <button disabled={!model?.canRedo} onClick={() => dispatch({ type: 'redo' })} title="Redo (Ctrl+Shift+Z)">
            Redo
          </button>
          <button disabled={!model?.map} onClick={centreOnMyView} title="Centre the Player Viewport on where you are looking. Players see it after your next Send. (F)">
            Centre on my view
          </button>
          <button
            disabled={!model?.map || model.unsent.nothingSent || model.unsent.count === 0}
            onClick={revertToPlayers}
            title="Discard your Unsent Changes so your screen matches what players see. (Undo with Ctrl+Z)"
          >
            Revert
          </button>
          <button
            className="primary"
            disabled={!model?.map || !status?.playerScreenShown || model.unsent.count === 0}
            onClick={() => dispatch({ type: 'send' })}
            title={
              status?.playerScreenShown
                ? `Show players what is on your screen now. Nothing reaches the Player Screen until you Send.${model ? `\n${describeUnsent(model.unsent)}` : ''}`
                : 'Show the Player Screen first.'
            }
          >
            {sendLabel(model?.unsent.count ?? 0)}
          </button>
        </div>
      </header>
      <div className="hint">
        {activeTool.hint} {drawTarget}
      </div>
      <main className="workspace">
        <div className="map-host" ref={hostRef}>
          {!model?.map && (
            <div className="empty">
              <p>No Map yet.</p>
              <button className="primary" onClick={() => api.importMap().then(report)}>
                Import a Map (PNG, JPG or .dd2vtt)
              </button>
              <button onClick={() => api.openProject().then(report)}>Open a Project</button>
            </div>
          )}
        </div>
        <aside className="sidebar">
          {model && (
            <>
              <PlayerViewportPanel model={model} onRotate={(rotation: Rotation) => dispatch({ type: 'rotatePlayerViewport', rotation })} />
              <CalibrationPanel model={model} dispatch={dispatch} points={calibrationPoints} onUsePoints={() => setTool('calibrate')} onDone={() => { setCalibrationPoints([]); setTool('select') }} />
              <AreasPanel model={model} dispatch={dispatch} selectedIds={selectedAreaIds} setSelectedIds={setSelectedAreaIds} />
              <EffectMarkersPanel model={model} dispatch={dispatch} selectedId={selectedMarkerId} setSelectedId={setSelectedMarkerId} />
            </>
          )}
        </aside>
      </main>
      {openDialog === 'file' && <FileDialog model={model} status={status} report={report} onClose={() => setOpenDialog(null)} />}
      {openDialog === 'playerScreen' && model && (
        <PlayerScreenDialog
          model={model}
          status={status}
          dispatch={dispatch}
          onShow={() => {
            setOpenDialog(null)
            setPickingDisplay(true)
          }}
          onClose={() => setOpenDialog(null)}
        />
      )}
      {status && (pickingDisplay || status.needsDisplayPick) && (
        <DisplayPicker
          status={status}
          onPick={(id) => (status.playerScreenShown ? api.choosePlayerDisplay(id) : showPlayerScreenOn(id))}
          onCancel={status.playerScreenShown ? undefined : () => setPickingDisplay(false)}
        />
      )}
      {error && (
        <div className="toast" role="alert" onClick={() => setError(null)}>
          {error}
        </div>
      )}
    </div>
  )
}

function DisplayPicker({ status, onPick, onCancel }: { status: AppStatus; onPick: (displayId: number | null) => void; onCancel?: () => void }) {
  const current = status.playerDisplayId
  return (
    <div className="modal-backdrop">
      <div className="modal">
        <h2>Where should the Player Screen go?</h2>
        <p>Pick the monitor lying on the table. It opens fullscreen there. Not sure which is which? Press Identify.</p>
        <div className="display-list">
          {status.displays.map((d) => (
            <button key={d.id} className={d.id === current ? 'primary' : ''} onClick={() => onPick(d.id)}>
              {displayLabel(d)}
            </button>
          ))}
          <button className={current === null ? 'primary' : ''} onClick={() => onPick(null)}>
            A normal window
          </button>
          <button onClick={() => api.identifyDisplays()} title="Briefly show each monitor's number on it, matching the numbers above.">
            Identify
          </button>
          {onCancel && <button onClick={onCancel}>Cancel</button>}
        </div>
      </div>
    </div>
  )
}

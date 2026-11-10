import { useCallback, useEffect, useRef, useState } from 'react'
import type { Command, DmScreenModel, Point, ShapeInput, UnsentChanges } from '../../../core/types'
import type { AppStatus, DispatchResponse, LibraryStatBlockView } from '../../../shared/api'
import { api } from '../api'
import { BookOpen, Folder, Locate, Monitor, Redo2, RotateCcw, Undo2 } from 'lucide-react'
import { MapView } from './MapView'
import { ToolRail } from './ToolRail'
import { isMarkerTool, toolForKey, type Tool } from './tools/rail'
import { FileDialog, PlayerScreenDialog, saveStatusText } from './dialogs'
import { clickArea, doubleClickArea, emptySelection, selectAreas, selectMarker, selectToken, type Selection } from './selectTool'
import type { Placing } from './tools'
import { ContextPanel } from './panels'
import { LibraryDrawer } from './LibraryDrawer'
import { shapeCommand } from './contextPanel'
import { fromSquares } from '../../../core/grid'
import { stepZoom } from '../../../core/playerZoom'
import { zoomWarning } from './zoomWarning'

function sendLabel(count: number): string {
  if (count === 0) return 'Nothing to send'
  return `Send ${count} change${count === 1 ? '' : 's'}`
}

/** Whether there is something to Send: Unsent Changes, and a Player Screen shown to Send them to. */
function canSend(model: DmScreenModel | null, status: AppStatus | null): boolean {
  return !!model?.map && !!status?.playerScreenShown && model.unsent.count > 0
}

function describeUnsent(u: UnsentChanges): string {
  if (u.count === 0) return 'Players already see everything on your screen.'
  if (u.nothingSent) return 'Nothing has been Sent yet: the Player Screen is black.'
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
  const parts = [
    u.areaIds.length > 0 && plural(u.areaIds.length, 'Area'),
    u.removed > 0 && `${u.removed} deleted`,
    u.tokenIds.length > 0 && plural(u.tokenIds.length, 'Token'),
    u.removedTokens > 0 && `${u.removedTokens} Token${u.removedTokens === 1 ? '' : 's'} deleted`,
    u.playerViewport && 'Player Viewport',
    u.gridOverlay && 'grid overlay',
    u.calibration && 'Calibration',
    u.backdrop && 'Backdrop colour',
  ].filter(Boolean)
  return `Unsent: ${parts.join(', ')}.`
}

export function App() {
  const hostRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<MapView | null>(null)
  const [model, setModel] = useState<DmScreenModel | null>(null)
  const [status, setStatus] = useState<AppStatus | null>(null)
  const [tool, setTool] = useState<Tool>('select')
  const [selection, setSelectionState] = useState<Selection>(emptySelection)
  const [calibrationPoints, setCalibrationPoints] = useState<Point[]>([])
  const [error, setError] = useState<string | null>(null)
  const [openDialog, setOpenDialog] = useState<'file' | 'playerScreen' | null>(null)
  const [newAreaInverse, setNewAreaInverse] = useState(false)
  const [libraryOpen, setLibraryOpen] = useState(false)
  /** The Stat Block the Place Token tool places. */
  const [placing, setPlacing] = useState<Placing | null>(null)
  const newAreaInverseRef = useRef(newAreaInverse)
  newAreaInverseRef.current = newAreaInverse
  const openDialogRef = useRef(openDialog)
  openDialogRef.current = openDialog
  const modelRef = useRef(model)
  modelRef.current = model
  const statusRef = useRef(status)
  statusRef.current = status
  const toolRef = useRef(tool)
  toolRef.current = tool
  const selectionRef = useRef(selection)
  selectionRef.current = selection
  const setSelection = useCallback((next: Selection) => {
    // Keep the ref current too: the two clicks of a double-click arrive before React re-renders.
    selectionRef.current = next
    setSelectionState(next)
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
        if (!shift) setSelection(emptySelection)
      },
      onMarkerSelect(markerId) {
        setSelection(selectMarker(markerId))
      },
      onTokenSelect(tokenId) {
        setSelection(selectToken(tokenId))
      },
      /** The new marker is selected and the tool stays active so more can be placed. */
      onMarkerPlaced(markerId) {
        setSelection(selectMarker(markerId))
      },
      onShapeDrawn(shape: ShapeInput) {
        const command = shapeCommand(shape, modelRef.current?.areas ?? [], selectionRef.current.areaIds, newAreaInverseRef.current)
        dispatch(command).then((r) => {
          if (!r.ok || command.type !== 'addArea') return
          // The choice is for one Area only, so the next one is a normal Area unless the DM ticks it again.
          setNewAreaInverse(false)
          if (r.result.createdId) setSelection(selectAreas([r.result.createdId]))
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

  useEffect(() => {
    viewRef.current?.setTool(tool)
    // The map view drops its calibration corners on a tool change; keep the panel's two-corner flow in step.
    setCalibrationPoints([])
  }, [tool])
  useEffect(() => viewRef.current?.setSelection(selection), [selection])
  useEffect(() => viewRef.current?.setPlacing(placing), [placing])
  // Leaving the Place Token tool drops the picked Stat Block.
  useEffect(() => {
    if (tool !== 'token') setPlacing(null)
  }, [tool])

  /** Picks a Stat Block in the Library to place Tokens of, with its Token Image when it is ready. */
  const placeFromLibrary = useCallback(async (statBlock: LibraryStatBlockView) => {
    let tokenImage: Uint8Array | undefined
    if (statBlock.imageState === 'ready') {
      const image = await api.libraryImage(statBlock.id)
      if (image.ok) tokenImage = image.bytes
    }
    setPlacing({ statBlock, ...(tokenImage ? { tokenImage } : {}) })
    setTool('token')
  }, [])

  // Drop selections that no longer exist (after undo, delete or opening another Project).
  useEffect(() => {
    if (!model) return
    const current = selectionRef.current
    const areaIds = current.areaIds.filter((id) => model.areas.some((a) => a.id === id))
    const markerId = current.markerId && model.effectMarkers.some((m) => m.id === current.markerId) ? current.markerId : null
    const tokenId = current.tokenId && model.tokens.some((t) => t.id === current.tokenId) ? current.tokenId : null
    if (areaIds.length !== current.areaIds.length || markerId !== current.markerId || tokenId !== (current.tokenId ?? null)) {
      setSelection({ areaIds, markerId, ...(tokenId ? { tokenId } : {}) })
    }
  }, [model, setSelection])

  /** Centres the Player Viewport on where the DM is looking. An Unsent Change, like any edit. */
  const centreOnMyView = useCallback(() => {
    if (viewRef.current && modelRef.current?.map) dispatch({ type: 'centrePlayerViewport', centre: viewRef.current.viewCentre() })
  }, [dispatch])

  const revertToPlayers = useCallback(() => {
    const unsent = modelRef.current?.unsent
    if (!unsent || unsent.count === 0) return
    const changes = `${unsent.count} Unsent Change${unsent.count === 1 ? '' : 's'}`
    if (confirm(`Revert ${changes} so your screen matches what players see? (Undo with Ctrl+Z)`)) dispatch({ type: 'revert' })
  }, [dispatch])

  const send = useCallback(() => {
    if (canSend(modelRef.current, statusRef.current)) dispatch({ type: 'send' })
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
        if (isMarkerTool(toolRef.current) || toolRef.current === 'token') setTool('select')
        setCalibrationPoints([])
        setSelection(emptySelection)
      } else if (e.key === 'Enter') {
        // Only a plain Enter Sends; Enter with Ctrl, Meta, Alt or Shift is left alone.
        if (ctrl || e.altKey || e.shiftKey) return
        // An open dialog keeps Enter for itself.
        if (openDialogRef.current) return
        // Enter Sends instead of pressing a focused button again (Space still does); a held Enter Sends once.
        e.preventDefault()
        if (e.repeat) return
        // Anything in progress on the Map wins: a Polygon with 3+ corners is finished; a shorter Polygon draft, a drag
        // or Grid calibration clicks make Enter do nothing. Finish first, so a finished Polygon is no longer in progress.
        const view = viewRef.current
        if (view?.finishPolygon()) return
        if (view?.hasWorkInProgress()) return
        send()
      } else if (e.key === 'Backspace' && viewRef.current?.takeBack()) {
        // A Polygon being drawn takes Backspace for its last corner, so the selected Effect Marker is kept.
        e.preventDefault()
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectionRef.current.tokenId) {
        dispatch({ type: 'removeToken', tokenId: selectionRef.current.tokenId })
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectionRef.current.markerId) {
        dispatch({ type: 'removeEffectMarker', markerId: selectionRef.current.markerId })
      } else if (e.key.startsWith('Arrow') && m) {
        e.preventDefault()
        const { square } = m.viewport
        const [dc, dr] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key] ?? [0, 0]
        dispatch({ type: 'movePlayerViewport', topLeft: fromSquares({ col: square.col + dc, row: square.row + dr }, m.calibration) })
      } else if (e.key.toLowerCase() === 'r' && selectionRef.current.markerId && m) {
        const marker = m.effectMarkers.find((x) => x.id === selectionRef.current.markerId)
        if (marker) dispatch({ type: 'updateEffectMarker', markerId: marker.id, changes: { rotation: marker.rotation + (e.shiftKey ? -15 : 15) } })
      } else if (e.key.toLowerCase() === 'f' && !ctrl && !e.altKey) {
        centreOnMyView()
      } else if ((e.key === '+' || e.key === '=' || e.key === '-' || e.key === '0') && !ctrl && !e.altKey && m?.map) {
        // Player Zoom (ADR 0009): step to the next notch, or back to Table Scale.
        const zoom = e.key === '0' ? 1 : stepZoom(m.viewport.zoom, e.key === '-' ? -1 : 1, m.playerZoom.min)
        if (zoom !== m.viewport.zoom) dispatch({ type: 'zoomPlayerViewport', zoom })
      } else if (e.key.toLowerCase() === 'l' && !ctrl && !e.altKey) {
        setLibraryOpen((open) => !open)
      } else if (!ctrl && !e.altKey) {
        const next = toolForKey(e.key, toolRef.current)
        if (next) setTool(next)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dispatch, centreOnMyView, send, setSelection])

  useEffect(() => {
    if (!error) return
    const t = setTimeout(() => setError(null), 6000)
    return () => clearTimeout(t)
  }, [error])

  // The Player Display went away while the Player Screen was up and there are several monitors left to choose
  // from: open the Player Screen settings so the DM picks one there.
  const needsDisplayPick = status?.needsDisplayPick ?? false
  useEffect(() => {
    if (needsDisplayPick) setOpenDialog('playerScreen')
  }, [needsDisplayPick])

  const warning = model?.map ? zoomWarning(model.viewport.zoom, model.playerZoom.sent) : null

  return (
    <div className="app">
      <header className="toolbar">
        <div className="tools">
          <button className="icon" aria-label="File" onClick={() => setOpenDialog('file')} title={`File\nProject file: Import Map, Open, Save as`}>
            <Folder size={18} />
          </button>
          <button
            className={`icon${libraryOpen ? ' active' : ''}`}
            aria-label="Library"
            aria-pressed={libraryOpen}
            onClick={() => setLibraryOpen((open) => !open)}
            title={`Library (L)\nYour monsters and NPCs: search them, read their Stat Blocks and place them as Tokens`}
          >
            <BookOpen size={18} />
          </button>
          <button className="icon" aria-label="Player Screen" disabled={!model} onClick={() => setOpenDialog('playerScreen')} title={`Player Screen\nPlayer Screen settings: show/hide, Player Display, grid overlays`}>
            <Monitor size={18} />
          </button>
          <span className={`save-status muted small ${status?.lastError ? 'error' : ''}`} title={status?.filePath ?? undefined}>
            {saveStatusText(status)}
          </span>
          <button className="icon" aria-label="Undo" disabled={!model?.canUndo} onClick={() => dispatch({ type: 'undo' })} title="Undo (Ctrl+Z)">
            <Undo2 size={18} />
          </button>
          <button className="icon" aria-label="Redo" disabled={!model?.canRedo} onClick={() => dispatch({ type: 'redo' })} title="Redo (Ctrl+Shift+Z)">
            <Redo2 size={18} />
          </button>
          <button
            className="icon"
            aria-label="Revert"
            disabled={!model?.map || model.unsent.nothingSent || model.unsent.count === 0}
            onClick={revertToPlayers}
            title={`Revert\nRevert your Unsent Changes so your screen matches what players see. (Undo with Ctrl+Z)`}
          >
            <RotateCcw size={18} />
          </button>
          <button
            className="icon"
            aria-label="Centre on my view"
            disabled={!model?.map}
            onClick={centreOnMyView}
            title={`Centre on my view (F)\nCentre the Player Viewport on where you are looking. Players see it after your next Send.`}
          >
            <Locate size={18} />
          </button>
          {warning && (
            <button className="zoom-badge" onClick={() => dispatch({ type: 'zoomPlayerViewport', zoom: 1 })} title="The Player Screen is not at Table Scale, so minis will not match the Squares. Click or press 0 to go back.">
              {warning}
            </button>
          )}
          <button
            className="primary"
            disabled={!canSend(model, status)}
            onClick={send}
            title={
              status?.playerScreenShown
                ? `Send (Enter)\nShow players what is on your screen now. Only Effect Markers reach the Player Screen without a Send.${model ? `\n${describeUnsent(model.unsent)}` : ''}`
                : 'Show the Player Screen first.'
            }
          >
            {sendLabel(model?.unsent.count ?? 0)}
          </button>
        </div>
      </header>
      <main className="workspace">
        <ToolRail tool={tool} onPick={setTool} />
        {libraryOpen && <LibraryDrawer onClose={() => setLibraryOpen(false)} onPlace={(s) => void placeFromLibrary(s)} placingId={placing?.statBlock.id ?? null} />}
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
              <ContextPanel
                model={model}
                dispatch={dispatch}
                tool={tool}
                selection={selection}
                setSelection={setSelection}
                calibrationPoints={calibrationPoints}
                placing={placing}
                newAreaInverse={newAreaInverse}
                setNewAreaInverse={setNewAreaInverse}
                onCalibrated={() => {
                  setCalibrationPoints([])
                  setTool('select')
                }}
              />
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
          onClose={() => setOpenDialog(null)}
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

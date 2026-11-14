import { useCallback, useEffect, useRef, useState } from 'react'
import type { Command, DmScreenModel, Point, ShapeInput, UnsentChanges } from '../../../core/types'
import type { AppStatus, DispatchResponse, LibraryStatBlockView } from '../../../shared/api'
import { api } from '../api'
import { BookOpen, Folder, Locate, Monitor, Redo2, RotateCcw, Undo2 } from 'lucide-react'
import { MapView } from './MapView'
import { ToolRail } from './ToolRail'
import { isMarkerTool, toolForKey, type Tool } from './tools/rail'
import { FileDialog, HelpDialog, PlayerScreenDialog, saveStatusText } from './dialogs'
import { toolHelp, type HelpSection } from './help'
import { clickArea, doubleClickArea, emptySelection, followTurnAfter, selectAreas, selectMarker, selectToken, turnOf, type Selection } from './selectTool'
import type { Placing } from './tools'
import { PlaceEffectContext, type PlaceEffect, type PlacingEffect } from './placeEffect'
import { ContextPanel } from './panels'
import { TrackerBar } from './CombatPanel'
import { LibraryDrawer } from './LibraryDrawer'
import { PanelResizer } from './PanelResizer'
import { DEFAULT_PANEL_WIDTHS, type PanelWidths, type ResizablePanel } from '../../../shared/panelWidths'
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

/**
 * The help overlay's list. Tool keys come from the rail; everything else is written here, next to the keyboard
 * handler below. Change it whenever a shortcut or mouse control changes.
 */
const HELP_SECTIONS: HelpSection[] = [
  { title: 'Tools', rows: toolHelp() },
  {
    title: 'General',
    rows: [
      { keys: 'Enter', action: 'Send. While drawing a Polygon with 3+ corners it finishes the Polygon instead; does nothing mid-drag, between calibration clicks, in a field or with a dialog open' },
      { keys: 'Ctrl+Z', action: 'Undo (prep edits, combat tracker changes and Revert; never a reveal)' },
      { keys: 'Ctrl+Shift+Z / Ctrl+Y', action: 'Redo' },
      { keys: 'Esc', action: 'Cancel the current draft, leave an Effect Marker tool, Place Token or Place Area for Select, clear calibration clicks and the selection (during Combat, back from the Combatant panel to the lists). Mid-drag on an Effect Marker it puts the Effect Marker back on the Player Screen' },
      { keys: 'F', action: 'Centre on my view (moves the Player Viewport to where you are looking)' },
      { keys: 'L', action: 'Open or close the Library' },
      { keys: '?', action: 'Open or close this help' },
    ],
  },
  {
    title: 'Player Viewport and Player Zoom',
    rows: [
      { keys: 'Arrow keys', action: 'Nudge the Player Viewport one Square' },
      { keys: '+ / = and -', action: 'Step the Player Zoom to the next notch' },
      { keys: '0', action: 'Back to Table Scale (1×)' },
      { keys: 'Wheel (Player Viewport tool)', action: 'Over the Player Viewport: change its Player Zoom, snapping to notches; hold Shift for no snapping' },
      { keys: 'Drag (Player Viewport tool)', action: 'Move it; snaps to whole Squares at Table Scale' },
    ],
  },
  {
    title: 'Areas',
    rows: [
      { keys: 'Click (Select)', action: 'Select an Area, Token or Effect Marker' },
      { keys: 'Shift-click (Select)', action: 'Select several Areas' },
      { keys: 'Double-click (Select)', action: 'Reveal or hide an Area' },
      { keys: 'Click (Polygon)', action: 'Add a corner at a Grid corner; click the first corner, double-click or press Enter to finish' },
      { keys: 'Shift-click (Polygon)', action: 'Place a corner Off-Grid' },
      { keys: 'Shift-drag (Edit corners)', action: 'Move a corner Off-Grid' },
      { keys: 'Right-click or Backspace (Polygon)', action: 'Take back the last corner' },
      { keys: 'Drag (Rectangle)', action: 'Draw from one corner to the opposite one' },
    ],
  },
  {
    title: 'Effect Markers',
    rows: [
      { keys: 'Drag (Effect Marker tool)', action: 'From the Origin: place an Effect Marker; length sets size, direction sets rotation. Shift: Off-Grid with free rotation' },
      { keys: 'Click (Effect Marker tool)', action: 'Place an Effect Marker at the default size' },
      { keys: 'Drag an Effect Marker (Select)', action: 'Move it; Shift: Off-Grid' },
      { keys: 'Drag end handle / edge', action: 'Resize and turn an Effect Marker (a Sphere by its edge)' },
      { keys: 'R / Shift+R', action: 'Rotate the selected Effect Marker 15° / -15°' },
      { keys: 'Place (a Token\'s Stat Block)', action: 'Place an action\'s or spell\'s area as a labelled Effect Marker, coloured by damage type. Cones and lines start at the Token and point at the mouse; spheres and cubes follow it. Click drops it, Esc cancels' },
      { keys: 'Delete / Backspace', action: 'Remove the selected Effect Marker (while drawing a Polygon, Backspace takes back a corner instead)' },
    ],
  },
  {
    title: 'Tokens',
    rows: [
      { keys: 'Place (Library)', action: 'Pick a Stat Block to place Tokens of' },
      { keys: 'Click (Place Token)', action: 'Place a Token; each click places another. Shift: Off-Grid. Esc stops' },
      { keys: 'Drag a Token (Select)', action: 'Move it; Shift: Off-Grid' },
      { keys: 'Delete / Backspace', action: 'Remove the selected Token (while drawing a Polygon, Backspace takes back a corner instead)' },
    ],
  },
  {
    title: 'Combat',
    rows: [
      { keys: 'N', action: 'Next turn (Dead monsters are skipped; after the last turn a new Round starts). Selects the new active Combatant and opens its Combatant panel' },
      { keys: 'Shift+N', action: 'Previous turn, selecting that Combatant the same way' },
      { keys: 'Click a Tracker Bar chip', action: 'Select that Combatant (a monster\'s Token, as a click on the Map) and open its Combatant panel with its Stat Block and saves' },
      { keys: 'Drag a Tracker Bar chip', action: 'Move it in the turn order, keeping its initiative' },
      { keys: 'Esc / click empty Map', action: 'Close the Combatant panel and go back to the lists' },
      { keys: '-7 / +5 in the HP box, Enter', action: 'Damage (temp HP soaks it first) or heal a monster (in its Combatant panel)' },
    ],
    notes: ['Tracker changes never wait for Send, and Ctrl+Z undoes them like any other edit.'],
  },
  {
    title: 'View',
    rows: [
      { keys: 'Wheel', action: 'Zoom your own view (unless the Player Viewport tool is over the Player Viewport)' },
      { keys: 'Drag empty space / right-drag', action: 'Pan your view' },
      { keys: 'Drag a panel\'s inner edge', action: 'Make the right panel or the Library wider or narrower (280-700 px; remembered for every Project). Arrow keys on a focused edge move it too' },
    ],
  },
  {
    title: 'Player Screen',
    rows: [],
    notes: [
      'Players never interact with it; everything is done on the DM Screen.',
      'Apart from Effect Markers, it only changes on Send. Revert puts the DM Screen back to what players see.',
      'Esc on a Fullscreen Player Screen drops it to Windowed; pick the Player Display again in the Player Screen dialog to put it back.',
    ],
  },
]

export function App() {
  const hostRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<MapView | null>(null)
  const [model, setModel] = useState<DmScreenModel | null>(null)
  const [status, setStatus] = useState<AppStatus | null>(null)
  const [tool, setTool] = useState<Tool>('select')
  const [selection, setSelectionState] = useState<Selection>(emptySelection)
  const [calibrationPoints, setCalibrationPoints] = useState<Point[]>([])
  const [error, setError] = useState<string | null>(null)
  const [openDialog, setOpenDialog] = useState<'file' | 'playerScreen' | 'help' | null>(null)
  const [newAreaInverse, setNewAreaInverse] = useState(false)
  const [libraryOpen, setLibraryOpen] = useState(false)
  /** The right panel and Library drawer widths: the app's remembered ones, or the one being dragged. */
  const [panelWidths, setPanelWidths] = useState<PanelWidths>(DEFAULT_PANEL_WIDTHS)
  /** The Stat Block the Place Token tool places. */
  const [placing, setPlacing] = useState<Placing | null>(null)
  /** The area the Place Area tool places, picked from a Token's Stat Block. */
  const [placingEffect, setPlacingEffect] = useState<PlacingEffect | null>(null)
  const newAreaInverseRef = useRef(newAreaInverse)
  newAreaInverseRef.current = newAreaInverse
  const openDialogRef = useRef(openDialog)
  openDialogRef.current = openDialog
  const modelRef = useRef(model)
  modelRef.current = model
  /**
   * While a Next or Previous turn waits for its model (which may arrive before or after the dispatch answers): the
   * turn it was sent on, so only the model whose turn moved is followed, not an unrelated one arriving first.
   */
  const followTurnRef = useRef<{ from: string | null } | null>(null)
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
      /** One area per "place" button: the new marker is selected so its duration can be changed at once. */
      onAreaPlaced(markerId) {
        setSelection(selectMarker(markerId))
        setTool('select')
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
        // Next or Previous turn was sent: once its model arrives, select its new active Combatant.
        if (followTurnRef.current) {
          const followed = followTurnAfter(followTurnRef.current.from, m.combat ?? null, selectionRef.current)
          if (followed) {
            followTurnRef.current = null
            setSelection(followed)
          }
        }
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
  useEffect(() => viewRef.current?.setPlacingEffect(placingEffect), [placingEffect])
  // Leaving the Place Area tool drops the picked area.
  useEffect(() => {
    if (tool !== 'area') setPlacingEffect(null)
  }, [tool])

  /** A "place" button on a Token's Stat Block: places that area as an Effect Marker. */
  const placeEffect = useCallback<PlaceEffect>((effect, casterTokenId) => {
    setPlacingEffect({ effect, casterTokenId })
    setTool('area')
  }, [])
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
    const combatantId = current.combatantId && model.combat?.combatants.some((c) => c.id === current.combatantId) ? current.combatantId : null
    if (
      areaIds.length !== current.areaIds.length ||
      markerId !== current.markerId ||
      tokenId !== (current.tokenId ?? null) ||
      combatantId !== (current.combatantId ?? null)
    ) {
      setSelection({ areaIds, markerId, ...(tokenId ? { tokenId } : {}), ...(combatantId ? { combatantId } : {}) })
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

  /**
   * Next (1) or Previous (-1) turn (ADR-0014): then the new active Combatant is selected and its Combatant panel opens,
   * whatever was selected. The selection follows when the turn's model arrives; a refused turn sends none.
   */
  const turn = useCallback(
    (step: 1 | -1) => {
      const pending = { from: turnOf(modelRef.current?.combat ?? null) }
      followTurnRef.current = pending
      void dispatch({ type: step === 1 ? 'nextTurn' : 'previousTurn' }).then((r) => {
        if (!r.ok && followTurnRef.current === pending) followTurnRef.current = null
      })
    },
    [dispatch],
  )

  const toggleHelp = useCallback(() => setOpenDialog((open) => (open === 'help' ? null : 'help')), [])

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
        if (isMarkerTool(toolRef.current) || toolRef.current === 'token' || toolRef.current === 'area') setTool('select')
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
      } else if (e.key === '?') {
        // Matched on the typed character, so it works on any keyboard layout, AltGr ones included.
        toggleHelp()
      } else if (e.key.toLowerCase() === 'l' && !ctrl && !e.altKey) {
        setLibraryOpen((open) => !open)
      } else if (e.key.toLowerCase() === 'n' && !ctrl && !e.altKey) {
        // Combat turns (ADR-0013); does nothing outside Combat.
        if (m?.combat) turn(e.shiftKey ? -1 : 1)
      } else if (!ctrl && !e.altKey) {
        const next = toolForKey(e.key, toolRef.current)
        if (next) setTool(next)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dispatch, centreOnMyView, send, setSelection, toggleHelp, turn])

  useEffect(() => {
    if (!error) return
    const t = setTimeout(() => setError(null), 6000)
    return () => clearTimeout(t)
  }, [error])

  // The remembered widths arrive with the app status; each status is a new object, so follow the numbers only.
  const savedRight = status?.panelWidths.rightPanel
  const savedLibrary = status?.panelWidths.libraryDrawer
  useEffect(() => {
    if (savedRight !== undefined && savedLibrary !== undefined) setPanelWidths({ rightPanel: savedRight, libraryDrawer: savedLibrary })
  }, [savedRight, savedLibrary])
  const resizer = (panel: ResizablePanel) => (
    <PanelResizer
      panel={panel}
      width={panelWidths[panel]}
      onResize={(width) => setPanelWidths((widths) => ({ ...widths, [panel]: width }))}
      onCommit={(width) => void api.setPanelWidth(panel, width)}
    />
  )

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
      {model?.combat && <TrackerBar model={model} combat={model.combat} dispatch={dispatch} selection={selection} setSelection={setSelection} onTurn={turn} />}
      <main className="workspace">
        <ToolRail tool={tool} onPick={setTool} helpOpen={openDialog === 'help'} onHelp={toggleHelp} />
        {libraryOpen && (
          <>
            <LibraryDrawer onClose={() => setLibraryOpen(false)} onPlace={(s) => void placeFromLibrary(s)} placingId={placing?.statBlock.id ?? null} width={panelWidths.libraryDrawer} />
            {resizer('libraryDrawer')}
          </>
        )}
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
        {resizer('rightPanel')}
        <aside className="sidebar" style={{ width: panelWidths.rightPanel }}>
          <PlaceEffectContext.Provider value={placeEffect}>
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
          </PlaceEffectContext.Provider>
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
      {openDialog === 'help' && <HelpDialog sections={HELP_SECTIONS} onClose={() => setOpenDialog(null)} />}
      {error && (
        <div className="toast" role="alert" onClick={() => setError(null)}>
          {error}
        </div>
      )}
    </div>
  )
}

import { Eye, EyeOff } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { damageColour, spellCatalogue } from '../../../core/areaEffects'
import type { Spell } from '../../../core/library'
import { turnedBy } from '../../../core/mapPieces'
import { searchSpells, spellKey, spellTitle } from '../../../core/spells'
import { formatSquares, mapSizeInSquares } from '../../../core/mapSize'
import { isTableScale, MAX_PLAYER_ZOOM, snapZoom, ZOOM_NOTCHES, zoomLabel } from '../../../core/playerZoom'
import type { AreaView, DmScreenModel, EffectMarkerChanges, EffectMarkerView, MapPieceView, Point, Rotation } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import { drawsNewArea, drawTarget, panelView } from './contextPanel'
import { ColourField, NumberField } from './fields'
import { MarkerDuration } from './MarkerDuration'
import { Panel } from './Panel'
import { emptySelection, selectAreas, selectMapPiece, selectMarker, type Selection } from './selectTool'
import { SIZE_NAMES } from './StatBlockView'
import type { Placing } from './tools'
import { spellCaster, spellSummary } from './spellSearch'
import { drawsShape, isFogTool, isMarkerTool, MARKER_NAMES, railToolInfo, type Tool } from './tools/rail'
import { FOG_BRUSH_FT, steppedFogBrush } from './tools/fog'

/** Marks a sidebar item whose changes players will only see after the next Send. */
function UnsentTag() {
  return (
    <span className="unsent-tag" title="Players see this after your next Send">
      unsent
    </span>
  )
}

export interface ContextPanelProps {
  model: DmScreenModel
  dispatch: Dispatch
  tool: Tool
  selection: Selection
  setSelection: (selection: Selection) => void
  calibrationPoints: Point[]
  onCalibrated: () => void
  /** The Stat Block the Place Token tool places. */
  placing: Placing | null
  /** Whether the next Shape drawn creates an Inverse Area rather than a normal one. */
  newAreaInverse: boolean
  setNewAreaInverse: (inverse: boolean) => void
  /** The Library's own Spells, searched with the SRD ones while an Effect Marker tool is active (ADR-0022). */
  librarySpells: readonly Spell[]
  /** Starts placing a Spell picked in the Spell search. */
  onPickSpell: (spell: Spell) => void
  /** Add Map Piece (ADR-0017): picks an image or `.dd2vtt` and adds it to the Map. */
  onAddMapPiece: () => void
  setTool: (tool: Tool) => void
  /** The Fog brush's radius in feet (ADR-0030). */
  fogBrushFt: number
  setFogBrushFt: (ft: number) => void
}

/** Where a Shape drawn now goes, plus whether a new Area it creates is an Inverse Area. */
interface DrawTargetInfo {
  text: string
  newArea: boolean
  inverse: boolean
  setInverse: (inverse: boolean) => void
}

/**
 * The DM Screen's right panel: the selected Areas or Effect Marker, else the active tool's options, else the Areas and
 * Effect Markers lists. Tokens and PCs are in the Combat Tracker and its detail window (ADR-0015).
 */
export function ContextPanel(props: ContextPanelProps) {
  const { model, dispatch, tool, selection, setSelection } = props
  const view = panelView(model, selection, tool)
  const clear = () => setSelection(emptySelection)
  const target: DrawTargetInfo | null = drawsShape(tool)
    ? {
        text: drawTarget(model.areas, selection.areaIds),
        newArea: drawsNewArea(model.areas, selection.areaIds),
        inverse: props.newAreaInverse,
        setInverse: props.setNewAreaInverse,
      }
    : null
  switch (view.kind) {
    case 'area':
      return <AreaPanel key={view.area.id} model={model} area={view.area} dispatch={dispatch} drawTarget={target} onClose={clear} />
    case 'areas':
      return <AreasSelectionPanel areas={view.areas} dispatch={dispatch} drawTarget={target} onClose={clear} />
    case 'marker':
      return <EffectMarkerPanel key={view.marker.id} marker={view.marker} combat={model.combat} dispatch={dispatch} onClose={clear} />
    case 'tool':
      return <ToolPanel {...props} drawTarget={target} />
    case 'lists':
      return (
        <>
          <AreasListPanel model={model} dispatch={dispatch} setSelection={setSelection} />
          <EffectMarkersListPanel model={model} dispatch={dispatch} setSelection={setSelection} />
          {model.map && <BackdropPanel model={model} dispatch={dispatch} />}
        </>
      )
  }
}

function ToolPanel({
  model,
  dispatch,
  tool,
  selection,
  setSelection,
  calibrationPoints,
  onCalibrated,
  onAddMapPiece,
  drawTarget,
  placing,
  librarySpells,
  onPickSpell,
  setTool,
  fogBrushFt,
  setFogBrushFt,
}: ContextPanelProps & { drawTarget: DrawTargetInfo | null }) {
  const info = railToolInfo(tool)
  return (
    <Panel title={info.name} label={`${info.name} options`}>
      {tool === 'token' && (
        <p className="small">
          {placing ? (
            <>
              Placing <strong>{placing.statBlock.name}</strong> ({SIZE_NAMES[placing.statBlock.size]})
            </>
          ) : (
            'Pick a Stat Block in the Library to place.'
          )}
        </p>
      )}
      {isFogTool(tool) ? (
        <FogOptions tool={tool} dispatch={dispatch} setTool={setTool} brushFt={fogBrushFt} setBrushFt={setFogBrushFt} />
      ) : (
        <p className="muted small">{info.hint}</p>
      )}
      <DrawTarget target={drawTarget} />
      {tool === 'viewport' && <ViewportRotation model={model} dispatch={dispatch} />}
      {tool === 'viewport' && <PlayerZoomOptions model={model} dispatch={dispatch} />}
      {tool === 'pieces' && <MapPiecesOptions model={model} dispatch={dispatch} selection={selection} setSelection={setSelection} onAddMapPiece={onAddMapPiece} />}
      {tool === 'calibrate' && (
        <CalibrationOptions model={model} dispatch={dispatch} selection={selection} setSelection={setSelection} points={calibrationPoints} onDone={onCalibrated} />
      )}
      {isMarkerTool(tool) && <SpellSearch model={model} selection={selection} librarySpells={librarySpells} onPick={onPickSpell} />}
    </Panel>
  )
}

/** The Fog tool's options (ADR-0030): its mode, the brush size, Fog everything and a one-line hint. */
function FogOptions({ tool, dispatch, setTool, brushFt, setBrushFt }: { tool: Tool; dispatch: Dispatch; setTool: (tool: Tool) => void; brushFt: number; setBrushFt: (ft: number) => void }) {
  const brush = tool === 'fogBrush'
  return (
    <>
      <div className="field">
        <span>Mode</span>
        <button aria-pressed={!brush} className={brush ? undefined : 'active'} onClick={() => setTool('fogRectangle')} title="Fog rectangle: snaps to the Grid (F switches)">
          Rectangle
        </button>
        <button aria-pressed={brush} className={brush ? 'active' : undefined} onClick={() => setTool('fogBrush')} title="Fog brush: round and Off-Grid (F switches)">
          Brush
        </button>
      </div>
      <div className="field">
        <span>Brush</span>
        <button aria-label="Smaller brush" disabled={brushFt <= FOG_BRUSH_FT.min} onClick={() => setBrushFt(steppedFogBrush(brushFt, -1))} title="Smaller brush ([)">
          −
        </button>
        <span aria-label="Brush radius">radius {brushFt} ft</span>
        <button aria-label="Larger brush" disabled={brushFt >= FOG_BRUSH_FT.max} onClick={() => setBrushFt(steppedFogBrush(brushFt, 1))} title="Larger brush (])">
          +
        </button>
      </div>
      <div className="field">
        <span />
        <button onClick={() => dispatch({ type: 'fogEverything' })} title="Remove every Clearing on this Map; revealed Areas stay revealed (Ctrl+Z undoes it)">
          Fog everything
        </button>
      </div>
      <p className="muted small">
        {brush ? 'Drag to paint Fog away, click for one circle; Shift+drag fogs back.' : 'Drag a rectangle to clear Fog; Shift+drag fogs back.'}
      </p>
    </>
  )
}

/** How many Spell search results are listed; the DM types more to narrow it down. */
const MAX_SPELL_RESULTS = 30

/**
 * The Spell search (ADR-0022): finds Spells with an area by name, shape or damage type; Enter or a click places one
 * from the caster. With the field empty, this Project's Recent Spells come first.
 */
function SpellSearch({ model, selection, librarySpells, onPick }: { model: DmScreenModel; selection: Selection; librarySpells: readonly Spell[]; onPick: (spell: Spell) => void }) {
  const [query, setQuery] = useState('')
  const catalogue = useMemo(() => spellCatalogue(librarySpells), [librarySpells])
  const results = searchSpells(catalogue, query, model.recentSpells).slice(0, MAX_SPELL_RESULTS)
  const recent = new Set(model.recentSpells.map(spellKey))
  const casterId = spellCaster(selection, model.combat)
  const caster = model.tokens.find((t) => t.id === casterId)
  return (
    <div className="spell-search">
      <label className="field">
        <span>Spell search</span>
        <input
          type="search"
          aria-label="Spell search"
          placeholder='Name, shape, damage or source, e.g. "fire cone"'
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && results[0]) {
              e.preventDefault()
              onPick(results[0])
            } else if (e.key === 'Escape') {
              // Clears the field first; Esc on an empty field leaves it, so the next Esc reaches the DM Screen.
              if (query) setQuery('')
              else e.currentTarget.blur()
            }
          }}
        />
      </label>
      <p className="muted small">{caster ? <>Cast from <strong>{caster.name || caster.label}</strong>.</> : 'No caster: it follows the mouse.'}</p>
      {results.length === 0 ? (
        <p className="muted small">No Spell with an area matches.</p>
      ) : (
        <ul className="list spell-results" aria-label="Spells">
          {results.map((spell) => (
            <li key={spell.id}>
              <button type="button" className="spell-result" onClick={() => onPick(spell)} title={`Place ${spellTitle(spell, catalogue)}`}>
                <span className="swatch" style={{ background: damageColour(spell.damageType) }} title={spell.damageType ?? 'No damage type'} />
                <span className="spell-name">
                  <strong>{spellTitle(spell, catalogue)}</strong>
                  {!query.trim() && recent.has(spellKey(spell.name)) && <span className="muted small"> · recent</span>}
                  <span className="muted small"> {spellSummary(spell)}</span>
                  {spell.text && <span className="spell-text muted small">{spell.text}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Where a Shape drawn now goes, while Polygon or Rectangle is active; a new Area can be made an Inverse Area. */
function DrawTarget({ target }: { target: DrawTargetInfo | null }) {
  if (!target) return null
  return (
    <>
      <p className="small draw-target">{target.text}</p>
      {target.newArea && (
        <label className="check" title="The new Area covers everything outside the Shape you draw">
          <input type="checkbox" checked={target.inverse} onChange={(e) => target.setInverse(e.target.checked)} />
          Inverse: everything outside the Shape
        </label>
      )}
    </>
  )
}

/** Marks an Inverse Area in lists. */
function InverseTag() {
  return (
    <span className="inverse-tag" title="Inverse Area: covers everything outside its Shapes">
      inverse
    </span>
  )
}

function ViewportRotation({ model, dispatch }: { model: DmScreenModel; dispatch: Dispatch }) {
  return (
    <div className="field">
      <span>Rotation</span>
      <div className="segmented">
        {([0, 90, 180, 270] as Rotation[]).map((rotation) => (
          <button key={rotation} className={model.viewport.rotation === rotation ? 'active' : ''} onClick={() => dispatch({ type: 'rotatePlayerViewport', rotation })}>
            {rotation}°
          </button>
        ))}
      </div>
    </div>
  )
}

/**
 * The Player Zoom: a slider on a log scale with a tick at each notch, which it snaps to, plus Table Scale and Fit Map
 * (ADR 0009).
 */
function PlayerZoomOptions({ model, dispatch }: { model: DmScreenModel; dispatch: Dispatch }) {
  const { zoom } = model.viewport
  const { min, fit } = model.playerZoom
  const zoomed = !isTableScale(zoom)
  return (
    <>
      <div className="field">
        <span>Player Zoom</span>
        <input
          type="range"
          aria-label="Player Zoom"
          min={Math.log2(min)}
          max={Math.log2(MAX_PLAYER_ZOOM)}
          step="any"
          list="player-zoom-notches"
          value={Math.log2(zoom)}
          onChange={(e) => {
            const next = snapZoom(2 ** Number(e.target.value))
            if (next !== zoom) dispatch({ type: 'zoomPlayerViewport', zoom: next })
          }}
        />
        <datalist id="player-zoom-notches">
          {ZOOM_NOTCHES.filter((n) => n >= min).map((n) => (
            <option key={n} value={Math.log2(n)} />
          ))}
        </datalist>
        <span className={zoomed ? 'zoom-value zoomed' : 'zoom-value'}>{zoomLabel(zoom)}</span>
      </div>
      <div className="field">
        <span />
        <button disabled={!zoomed} onClick={() => dispatch({ type: 'zoomPlayerViewport', zoom: 1 })} title="Back to one Square per inch, for combat (0)">
          Table Scale
        </button>
        <button disabled={fit === null} onClick={() => dispatch({ type: 'fitPlayerViewportToMap' })} title="Show the whole Map on the Player Display">
          Fit Map
        </button>
      </div>
      <p className="muted small">
        {zoomed ? 'Not at Table Scale: minis will not match the Squares. Press 0 before combat.' : 'One Square per inch on the glass, for minis.'}
      </p>
    </>
  )
}

/**
 * The Map Pieces tool's options (ADR-0017): Add Map Piece, the Map Pieces front to back, and for the selected one
 * turning, drawing order and removing.
 */
function MapPiecesOptions({
  model,
  dispatch,
  selection,
  setSelection,
  onAddMapPiece,
}: {
  model: DmScreenModel
  dispatch: Dispatch
  selection: Selection
  setSelection: (selection: Selection) => void
  onAddMapPiece: () => void
}) {
  const pieces = model.map?.pieces ?? []
  const selected = pieces.find((p) => p.id === selection.mapPieceId)
  const gridPixelsPerSquare = model.calibration.pixelsPerSquare
  return (
    <>
      <div className="row wrap">
        <button onClick={onAddMapPiece} title="Add another image or .dd2vtt to the Map, just right of it">
          Add Map Piece…
        </button>
        {model.unsent.mapPieces && <UnsentTag />}
      </div>
      <ul className="list" aria-label="Map Pieces, front first">
        {[...pieces].reverse().map((piece) => (
          <li key={piece.id} className={piece.id === selected?.id ? 'selected' : ''}>
            <span className="name" onClick={() => setSelection(selectMapPiece(piece.id))} title="Click to select">
              {piece.name}
            </span>
            <span className="muted small">
              {formatSquares(piece.bounds.width / gridPixelsPerSquare)} × {formatSquares(piece.bounds.height / gridPixelsPerSquare)}
              {piece.rotation ? `, ${piece.rotation}°` : ''}
            </span>
          </li>
        ))}
      </ul>
      {selected && <SelectedMapPiece piece={selected} pieces={pieces} dispatch={dispatch} />}
    </>
  )
}

function SelectedMapPiece({ piece, pieces, dispatch }: { piece: MapPieceView; pieces: MapPieceView[]; dispatch: Dispatch }) {
  const turn = (degrees: number) => dispatch({ type: 'turnMapPiece', mapPieceId: piece.id, rotation: turnedBy(piece.rotation, degrees) })
  return (
    <>
      <div className="row wrap" aria-label={`${piece.name} actions`}>
        <button onClick={() => turn(-90)} title="Turn 90° anticlockwise (Shift+R)">
          ↺ Turn
        </button>
        <button onClick={() => turn(90)} title="Turn 90° clockwise (R)">
          ↻ Turn
        </button>
        <button disabled={pieces[pieces.length - 1] === piece} onClick={() => dispatch({ type: 'reorderMapPiece', mapPieceId: piece.id, to: 'front' })} title="Draw it over the other Map Pieces">
          Bring to front
        </button>
        <button disabled={pieces[0] === piece} onClick={() => dispatch({ type: 'reorderMapPiece', mapPieceId: piece.id, to: 'back' })} title="Draw it under the other Map Pieces">
          Send to back
        </button>
      </div>
      <div className="row wrap">
        <button
          className="danger"
          disabled={pieces.length === 1}
          title={pieces.length === 1 ? 'A Map keeps at least one Map Piece; Import Map adds another Map to the Project' : 'Remove it from the Map (Delete). Areas, Tokens and Effect Markers stay.'}
          onClick={() => dispatch({ type: 'removeMapPiece', mapPieceId: piece.id })}
        >
          Remove Map Piece
        </button>
      </div>
    </>
  )
}

/**
 * Calibrate: the Map Piece it fits (ADR-0017) is the selected one, else the only one. With several and none selected,
 * the DM picks one here, or clicks two corners on the one to calibrate.
 */
function CalibrationOptions({
  model,
  dispatch,
  selection,
  setSelection,
  points,
  onDone,
}: {
  model: DmScreenModel
  dispatch: Dispatch
  selection: Selection
  setSelection: (selection: Selection) => void
  points: Point[]
  onDone: () => void
}) {
  const pieces = model.map?.pieces ?? []
  const piece = pieces.find((p) => p.id === selection.mapPieceId) ?? (pieces.length === 1 ? pieces[0] : undefined)
  const [squares, setSquares] = useState(1)
  const setCalibration = (c: MapPieceView['calibration']) => piece && dispatch({ type: 'setCalibration', calibration: c, mapPieceId: piece.id })
  const c = piece?.calibration
  return (
    <>
      {pieces.length > 1 && (
        <label className="field" title="The Map Piece to calibrate; the others keep their size and place">
          <span>Map Piece</span>
          <select value={piece?.id ?? ''} onChange={(e) => setSelection(e.target.value ? selectMapPiece(e.target.value) : emptySelection)}>
            <option value="">The one I click on</option>
            {pieces.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {piece && c && (
        <>
          <MapSizeOptions piece={piece} onlyPiece={pieces.length === 1} dispatch={dispatch} />
          <NumberField label="Pixels per Square" value={c.pixelsPerSquare} step={0.1} min={1} onCommit={(pixelsPerSquare) => setCalibration({ ...c, pixelsPerSquare })} />
          <NumberField label="Offset X" suffix="px" value={c.offsetX} step={0.5} onCommit={(offsetX) => setCalibration({ ...c, offsetX })} />
          <NumberField label="Offset Y" suffix="px" value={c.offsetY} step={0.5} onCommit={(offsetY) => setCalibration({ ...c, offsetY })} />
        </>
      )}
      <p className="small">
        {points.length === 0 && (piece || pieces.length <= 1 ? '1. Click a Grid corner on the Map.' : '1. Click a Grid corner on the Map Piece to calibrate.')}
        {points.length === 1 && '2. Now click a second Grid corner.'}
        {points.length === 2 && '3. How many Squares apart are those corners (across or down)?'}
      </p>
      {points.length === 2 && (
        <div className="row">
          <input type="number" min={1} value={squares} onChange={(e) => setSquares(Math.max(1, Number(e.target.value)))} aria-label="Squares apart" />
          <button
            className="primary"
            onClick={() => dispatch({ type: 'calibrateFromCorners', a: points[0], b: points[1], squares, ...(piece ? { mapPieceId: piece.id } : {}) }).then((r) => r.ok && onDone())}
          >
            Apply
          </button>
        </div>
      )}
    </>
  )
}

/**
 * Fits a Map Piece's Calibration from its size in Squares, e.g. 21 × 27: the simplest way to calibrate a printed
 * battlemap. The only Map Piece of a Map fits the Grid to it; with several, the Grid stays and the piece is fitted.
 */
function MapSizeOptions({ piece, onlyPiece, dispatch }: { piece: MapPieceView; onlyPiece: boolean; dispatch: Dispatch }) {
  const image = { width: piece.imageWidth, height: piece.imageHeight }
  const size = mapSizeInSquares(image, piece.calibration)
  const [across, setAcross] = useState(Math.round(size.across))
  const [down, setDown] = useState(Math.round(size.down))
  useEffect(() => {
    setAcross(Math.round(size.across))
    setDown(Math.round(size.down))
  }, [size.across, size.down])
  return (
    <>
      <p className="small muted" aria-label="Map size readout">
        {piece.name} is {formatSquares(size.across)} × {formatSquares(size.down)} Squares ({image.width} × {image.height} px)
      </p>
      <div className="row map-size" title="Type the battlemap's size in Squares; the larger number goes on the image's longer side">
        <span className="small">Map size</span>
        <input type="number" min={1} value={across} onChange={(e) => setAcross(Number(e.target.value))} aria-label="Map Squares across" />
        <span>×</span>
        <input type="number" min={1} value={down} onChange={(e) => setDown(Number(e.target.value))} aria-label="Map Squares down" />
        <button onClick={() => dispatch({ type: 'calibrateFromMapSize', a: across, b: down, mapPieceId: piece.id })}>
          {onlyPiece ? 'Fit Grid' : 'Fit Map Piece'}
        </button>
      </div>
    </>
  )
}

function RevealToggle({ area, dispatch }: { area: AreaView; dispatch: Dispatch }) {
  return (
    <button
      className={`reveal ${area.revealed ? 'on' : ''}`}
      title={area.revealed ? 'Revealed: click to hide' : 'Hidden: click to reveal'}
      onClick={() => dispatch({ type: 'setRevealed', areaIds: [area.id], revealed: !area.revealed })}
      aria-label={`${area.revealed ? 'Hide' : 'Reveal'} ${area.name}`}
    >
      {area.revealed ? '◉' : '○'}
    </button>
  )
}

function AreaPanel({ model, area, dispatch, drawTarget, onClose }: { model: DmScreenModel; area: AreaView; dispatch: Dispatch; drawTarget: DrawTargetInfo | null; onClose: () => void }) {
  const [renaming, setRenaming] = useState(false)
  const title = renaming ? (
    <input
      autoFocus
      aria-label="Area name"
      defaultValue={area.name}
      onBlur={(e) => {
        setRenaming(false)
        const name = e.target.value.trim()
        if (name && name !== area.name) dispatch({ type: 'renameArea', areaId: area.id, name })
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        if (e.key === 'Escape') setRenaming(false)
      }}
    />
  ) : (
    <span onDoubleClick={() => setRenaming(true)} title="Double-click to rename">
      {area.name}
    </span>
  )
  return (
    <Panel title={title} label="Selected Area" onClose={onClose}>
      <div className="row wrap">
        <RevealToggle area={area} dispatch={dispatch} />
        <span>{area.revealed ? 'Revealed' : 'Hidden'}</span>
        {model.unsent.areaIds.includes(area.id) && <UnsentTag />}
      </div>
      <label className="check" title="Cover everything outside this Area's Shapes instead of inside them">
        <input type="checkbox" checked={area.inverse} onChange={(e) => dispatch({ type: 'setAreaInverse', areaId: area.id, inverse: e.target.checked })} />
        Inverse: everything outside its Shapes
      </label>
      <DrawTarget target={drawTarget} />
      <div className="row wrap">
        <button onClick={() => setRenaming(true)}>Rename</button>
        <button className="danger" onClick={() => confirm(`Delete the Area “${area.name}”? (Undo with Ctrl+Z)`) && dispatch({ type: 'removeArea', areaId: area.id })}>
          Delete Area
        </button>
      </div>
      <ul className="list compact" aria-label="Shapes">
        {area.shapes.map((shape, i) => (
          <li key={shape.id}>
            <span>
              Shape {i + 1}: {shape.kind}, {shape.points.length} corners
            </span>
            <button className="danger small" onClick={() => dispatch({ type: 'removeShape', areaId: area.id, shapeId: shape.id })}>
              Remove
            </button>
          </li>
        ))}
      </ul>
      <p className="muted small">
        Double-click it on the Map to reveal/hide. Draw with Polygon or Rectangle to add a Shape.
        {area.inverse && ' Its Shapes mark what it leaves out.'}
      </p>
    </Panel>
  )
}

function AreasSelectionPanel({ areas, dispatch, drawTarget, onClose }: { areas: AreaView[]; dispatch: Dispatch; drawTarget: DrawTargetInfo | null; onClose: () => void }) {
  const areaIds = areas.map((a) => a.id)
  return (
    <Panel title={`${areas.length} Areas selected`} label="Selected Areas" onClose={onClose}>
      <p className="small">{areas.map((a) => a.name).join(', ')}</p>
      <div className="row wrap">
        <button className="primary" onClick={() => dispatch({ type: 'setRevealed', areaIds, revealed: true })}>
          Reveal {areas.length}
        </button>
        <button onClick={() => dispatch({ type: 'setRevealed', areaIds, revealed: false })}>Hide {areas.length}</button>
      </div>
      <DrawTarget target={drawTarget} />
    </Panel>
  )
}

function AreasListPanel({ model, dispatch, setSelection }: { model: DmScreenModel; dispatch: Dispatch; setSelection: (selection: Selection) => void }) {
  return (
    <Panel title={`Areas (${model.areas.filter((a) => a.revealed).length}/${model.areas.length} revealed)`} label="Areas">
      {model.areas.length === 0 && <p className="muted small">Draw an Area with the Polygon or Rectangle tool. New Areas start hidden.</p>}
      <ul className="list">
        {model.areas.map((area) => (
          <li key={area.id}>
            <RevealToggle area={area} dispatch={dispatch} />
            <span className="name" onClick={() => setSelection(selectAreas([area.id]))} title="Click to select">
              {area.name}
            </span>
            {area.inverse && <InverseTag />}
            {model.unsent.areaIds.includes(area.id) && <UnsentTag />}
            <span className="muted small">
              {area.shapes.length} shape{area.shapes.length === 1 ? '' : 's'}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

/** The Backdrop colour past the Map edge, where a revealed Inverse Area reaches; sampled from the Map edge by default. */
function BackdropPanel({ model, dispatch }: { model: DmScreenModel; dispatch: Dispatch }) {
  const { colour, custom } = model.backdrop
  return (
    <Panel title={<>Backdrop {model.unsent.backdrop && <UnsentTag />}</>} label="Backdrop">
      <p className="muted small">Shown past the Map edge where a revealed Inverse Area reaches, and in gaps between Map Pieces.</p>
      <div className="row">
        <label className="field" title="Pick the Backdrop colour">
          <span>Colour</span>
          <ColourField value={colour ?? '#000000'} onCommit={(next) => dispatch({ type: 'setBackdropColour', colour: next })} />
        </label>
        <button
          onClick={() => dispatch({ type: 'resetBackdropColour' })}
          disabled={!colour || !custom}
          title="Sample the average colour of the Map Pieces' outermost Squares again"
        >
          Reset
        </button>
      </div>
      {!colour && <p className="muted small">Sampling the Map edge…</p>}
    </Panel>
  )
}

const SIZE_LABEL ={ sphere: 'Radius', cone: 'Length', line: 'Length', cube: 'Side' } as const

/**
 * Eye / eye-off toggle for an Effect Marker's "hidden from players". Eye glyphs, not the Areas' reveal glyphs,
 * so it does not read as Reveal State. Stops the click so toggling from the list leaves the selection alone.
 */
function HiddenFromPlayersToggle({ marker, dispatch }: { marker: EffectMarkerView; dispatch: Dispatch }) {
  const name = marker.label || MARKER_NAMES[marker.kind]
  const hidden = marker.hiddenFromPlayers
  return (
    <button
      className={`player-visibility ${hidden ? 'hidden' : ''}`}
      title={hidden ? 'Hidden from players: click to show' : 'Shown to players: click to hide'}
      aria-label={hidden ? `Show ${name} to players` : `Hide ${name} from players`}
      onClick={(e) => {
        e.stopPropagation()
        dispatch({ type: 'updateEffectMarker', markerId: marker.id, changes: { hiddenFromPlayers: !hidden } })
      }}
    >
      {hidden ? <EyeOff size={16} /> : <Eye size={16} />}
    </button>
  )
}

function EffectMarkersListPanel({ model, dispatch, setSelection }: { model: DmScreenModel; dispatch: Dispatch; setSelection: (selection: Selection) => void }) {
  return (
    <Panel title={`Effect Markers (${model.effectMarkers.length})`} label="Effect Markers">
      {model.effectMarkers.length === 0 && <p className="muted small">Use the Sphere, Cone, Line or Cube tool (M) to place an Effect Marker.</p>}
      <ul className="list">
        {model.effectMarkers.map((m) => (
          <li key={m.id} onClick={() => setSelection(selectMarker(m.id))}>
            <HiddenFromPlayersToggle marker={m} dispatch={dispatch} />
            <span className="swatch" style={{ background: m.colour }} />
            <span className="name">
              {m.label || MARKER_NAMES[m.kind]} · {m.sizeFt} ft
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

function EffectMarkerPanel({ marker, combat, dispatch, onClose }: { marker: EffectMarkerView; combat: DmScreenModel['combat']; dispatch: Dispatch; onClose: () => void }) {
  const update = (changes: EffectMarkerChanges) => dispatch({ type: 'updateEffectMarker', markerId: marker.id, changes })
  return (
    <Panel title={marker.label || MARKER_NAMES[marker.kind]} label="Selected Effect Marker" onClose={onClose}>
      <p className="small row">
        {MARKER_NAMES[marker.kind]} · Origin at the {{ sphere: 'centre', cone: 'tip', line: 'start', cube: 'centre of one face' }[marker.kind]}
      </p>
      <NumberField label={SIZE_LABEL[marker.kind]} suffix="ft" value={marker.sizeFt} step={5} min={5} onCommit={(sizeFt) => update({ sizeFt })} />
      {marker.kind === 'line' && <NumberField label="Width" suffix="ft" value={marker.widthFt} step={5} min={5} onCommit={(widthFt) => update({ widthFt })} />}
      {marker.kind !== 'sphere' && (
        <div className="field">
          <span>Rotation</span>
          <div className="row">
            <button onClick={() => update({ rotation: marker.rotation - 45 })}>⟲ 45°</button>
            <NumberField label="" suffix="°" value={marker.rotation} step={15} onCommit={(rotation) => update({ rotation })} />
            <button onClick={() => update({ rotation: marker.rotation + 45 })}>⟳ 45°</button>
          </div>
        </div>
      )}
      <label className="field">
        <span>Colour</span>
        <ColourField value={marker.colour} onCommit={(colour) => update({ colour })} />
      </label>
      <label className="field">
        <span>Label</span>
        <input defaultValue={marker.label} placeholder="e.g. Fireball" onBlur={(e) => e.target.value !== marker.label && update({ label: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
      </label>
      <label className="check">
        <input type="checkbox" checked={marker.hiddenFromPlayers} onChange={(e) => update({ hiddenFromPlayers: e.target.checked })} />
        Hidden from players
      </label>
      <MarkerDuration marker={marker} combat={combat} dispatch={dispatch} />
      <div className="row">
        <button className="danger" onClick={() => dispatch({ type: 'removeEffectMarker', markerId: marker.id })}>
          Delete Effect Marker
        </button>
      </div>
      <p className="muted small">Drag it on the Map to move. R / Shift+R rotates 15°. Delete removes it.</p>
    </Panel>
  )
}

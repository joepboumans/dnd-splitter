import { Eye, EyeOff } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { formatSquares, mapSizeInSquares } from '../../../core/mapSize'
import { isTableScale, MAX_PLAYER_ZOOM, snapZoom, ZOOM_NOTCHES, zoomLabel } from '../../../core/playerZoom'
import type { AreaView, DmScreenModel, EffectMarkerChanges, EffectMarkerView, Point, Rotation, TokenChanges, TokenView } from '../../../core/types'
import { api } from '../api'
import type { Dispatch } from '../../../shared/api'
import { CombatPanel, CombatStartPanel, SavesLine } from './CombatPanel'
import { drawsNewArea, drawTarget, panelView } from './contextPanel'
import { ColourField, NumberField } from './fields'
import { MarkerDuration } from './MarkerDuration'
import { emptySelection, selectAreas, selectMarker, selectToken, type Selection } from './selectTool'
import { SIZE_NAMES, StatBlockView } from './StatBlockView'
import type { Placing } from './tools'
import { drawsShape, MARKER_NAMES, railToolInfo, type Tool } from './tools/rail'

/** One section of the right panel. `onClose` adds a button that clears the selection. */
export function Panel({ title, label, onClose, children }: { title: ReactNode; label: string; onClose?: () => void; children: ReactNode }) {
  return (
    <section className="panel" aria-label={label}>
      <header className="panel-title">
        <h2>{title}</h2>
        {onClose && (
          <button className="small" onClick={onClose} title="Clear the selection (Esc)" aria-label="Clear selection">
            ✕
          </button>
        )}
      </header>
      <div className="panel-body">{children}</div>
    </section>
  )
}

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
}

/** Where a Shape drawn now goes, plus whether a new Area it creates is an Inverse Area. */
interface DrawTargetInfo {
  text: string
  newArea: boolean
  inverse: boolean
  setInverse: (inverse: boolean) => void
}

/** The DM Screen's right panel: the selection, else the active tool's options, else the Areas and Effect Markers lists. */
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
    case 'token':
      return (
        <>
          <TokenPanel key={view.token.id} model={model} token={view.token} dispatch={dispatch} onClose={clear} />
          <CombatStartPanel model={model} dispatch={dispatch} selectedTokenId={view.token.id} />
        </>
      )
    case 'combat': {
      const outsider = view.token && !view.token.combatantId ? view.token : null
      return (
        <>
          {outsider && <TokenPanel key={outsider.id} model={model} token={outsider} dispatch={dispatch} onClose={clear} />}
          <CombatPanel model={model} combat={model.combat!} dispatch={dispatch} token={view.token} setSelection={setSelection} />
        </>
      )
    }
    case 'tool':
      return <ToolPanel {...props} drawTarget={target} />
    case 'lists':
      return (
        <>
          <CombatStartPanel model={model} dispatch={dispatch} />
          <AreasListPanel model={model} dispatch={dispatch} setSelection={setSelection} />
          <TokensListPanel model={model} dispatch={dispatch} setSelection={setSelection} />
          <EffectMarkersListPanel model={model} dispatch={dispatch} setSelection={setSelection} />
          {model.map && <BackdropPanel model={model} dispatch={dispatch} />}
        </>
      )
  }
}

function ToolPanel({ model, dispatch, tool, calibrationPoints, onCalibrated, drawTarget, placing }: ContextPanelProps & { drawTarget: DrawTargetInfo | null }) {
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
      <p className="muted small">{info.hint}</p>
      <DrawTarget target={drawTarget} />
      {tool === 'viewport' && <ViewportRotation model={model} dispatch={dispatch} />}
      {tool === 'viewport' && <PlayerZoomOptions model={model} dispatch={dispatch} />}
      {tool === 'calibrate' && <CalibrationOptions model={model} dispatch={dispatch} points={calibrationPoints} onDone={onCalibrated} />}
    </Panel>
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

function CalibrationOptions({ model, dispatch, points, onDone }: { model: DmScreenModel; dispatch: Dispatch; points: Point[]; onDone: () => void }) {
  const c = model.calibration
  const [squares, setSquares] = useState(1)
  return (
    <>
      {model.map && <MapSizeOptions map={model.map} calibration={c} dispatch={dispatch} />}
      <NumberField label="Pixels per Square" value={c.pixelsPerSquare} step={0.1} min={1} onCommit={(pixelsPerSquare) => dispatch({ type: 'setCalibration', calibration: { ...c, pixelsPerSquare } })} />
      <NumberField label="Offset X" suffix="px" value={c.offsetX} step={0.5} onCommit={(offsetX) => dispatch({ type: 'setCalibration', calibration: { ...c, offsetX } })} />
      <NumberField label="Offset Y" suffix="px" value={c.offsetY} step={0.5} onCommit={(offsetY) => dispatch({ type: 'setCalibration', calibration: { ...c, offsetY } })} />
      <p className="small">
        {points.length === 0 && '1. Click a Grid corner on the Map.'}
        {points.length === 1 && '2. Now click a second Grid corner.'}
        {points.length === 2 && '3. How many Squares apart are those corners (across or down)?'}
      </p>
      {points.length === 2 && (
        <div className="row">
          <input type="number" min={1} value={squares} onChange={(e) => setSquares(Math.max(1, Number(e.target.value)))} aria-label="Squares apart" />
          <button className="primary" onClick={() => dispatch({ type: 'calibrateFromCorners', a: points[0], b: points[1], squares }).then((r) => r.ok && onDone())}>
            Apply
          </button>
        </div>
      )}
    </>
  )
}

/** Fits the Grid from the Map's size in Squares, e.g. 21 × 27: the simplest way to calibrate a printed battlemap. */
function MapSizeOptions({ map, calibration, dispatch }: { map: NonNullable<DmScreenModel['map']>; calibration: DmScreenModel['calibration']; dispatch: Dispatch }) {
  const size = mapSizeInSquares(map, calibration)
  const [across, setAcross] = useState(Math.round(size.across))
  const [down, setDown] = useState(Math.round(size.down))
  useEffect(() => {
    setAcross(Math.round(size.across))
    setDown(Math.round(size.down))
  }, [size.across, size.down])
  return (
    <>
      <p className="small muted" aria-label="Map size readout">
        Map is {formatSquares(size.across)} × {formatSquares(size.down)} Squares ({map.width} × {map.height} px)
      </p>
      <div className="row map-size" title="Type the battlemap's size in Squares; the larger number goes on the image's longer side">
        <span className="small">Map size</span>
        <input type="number" min={1} value={across} onChange={(e) => setAcross(Number(e.target.value))} aria-label="Map Squares across" />
        <span>×</span>
        <input type="number" min={1} value={down} onChange={(e) => setDown(Number(e.target.value))} aria-label="Map Squares down" />
        <button onClick={() => dispatch({ type: 'calibrateFromMapSize', a: across, b: down })}>Fit Grid</button>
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
      <p className="muted small">Shown past the Map edge where a revealed Inverse Area reaches.</p>
      <div className="row">
        <label className="field" title="Pick the Backdrop colour">
          <span>Colour</span>
          <ColourField value={colour ?? '#000000'} onCommit={(next) => dispatch({ type: 'setBackdropColour', colour: next })} />
        </label>
        <button
          onClick={() => dispatch({ type: 'resetBackdropColour' })}
          disabled={!colour || !custom}
          title="Sample the average colour of the Map's outermost Squares again"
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

/**
 * Eye / eye-off toggle for a Token's "hidden from players", like the Effect Markers' one. Stops the click so toggling
 * from the list leaves the selection alone.
 */
function TokenHiddenToggle({ token, dispatch }: { token: TokenView; dispatch: Dispatch }) {
  const hidden = token.hiddenFromPlayers
  return (
    <button
      className={`player-visibility ${hidden ? 'hidden' : ''}`}
      title={hidden ? 'Hidden from players: click to show' : 'Shown to players unless under Fog: click to hide'}
      aria-label={hidden ? `Show ${token.name} to players` : `Hide ${token.name} from players`}
      onClick={(e) => {
        e.stopPropagation()
        dispatch({ type: 'updateToken', tokenId: token.id, changes: { hiddenFromPlayers: !hidden } })
      }}
    >
      {hidden ? <EyeOff size={16} /> : <Eye size={16} />}
    </button>
  )
}

/** Why players cannot see a Token, or null when they can (once Sent). */
function tokenHiddenReason(token: TokenView): string | null {
  if (token.hiddenFromPlayers) return 'Hidden from players'
  if (!token.visibleToPlayers) return 'Under Fog: players see it once its Area is revealed'
  return null
}

function TokensListPanel({ model, dispatch, setSelection }: { model: DmScreenModel; dispatch: Dispatch; setSelection: (selection: Selection) => void }) {
  return (
    <Panel title={`Tokens (${model.tokens.length})`} label="Tokens">
      {model.tokens.length === 0 && <p className="muted small">Open the Library (L) and press Place on a Stat Block to put its Tokens on the Map.</p>}
      <ul className="list">
        {model.tokens.map((t) => (
          <li key={t.id} onClick={() => setSelection(selectToken(t.id))} className={t.visibleToPlayers ? undefined : 'faded'} title={tokenHiddenReason(t) ?? undefined}>
            <TokenHiddenToggle token={t} dispatch={dispatch} />
            <span className="token-swatch" style={{ background: t.colour }} />
            <span className="name">{t.name}</span>
            <span className="muted small">{t.label}</span>
            {model.unsent.tokenIds.includes(t.id) && <UnsentTag />}
          </li>
        ))}
      </ul>
    </Panel>
  )
}

/** The selected Token: its name, Token Label, colour and visibility, and the copy of its Stat Block. */
function TokenPanel({ model, token, dispatch, onClose }: { model: DmScreenModel; token: TokenView; dispatch: Dispatch; onClose: () => void }) {
  const update = (changes: TokenChanges) => dispatch({ type: 'updateToken', tokenId: token.id, changes })
  const imageUrl = useTokenImageUrl(token.imageId)
  const reason = tokenHiddenReason(token)
  return (
    <Panel title={<>{token.name} {model.unsent.tokenIds.includes(token.id) && <UnsentTag />}</>} label="Selected Token" onClose={onClose}>
      <label className="field">
        <span>Name</span>
        <input
          key={`name-${token.name}`}
          defaultValue={token.name}
          aria-label="Token name"
          onBlur={(e) => e.target.value.trim() && e.target.value !== token.name && update({ name: e.target.value })}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
      </label>
      <label className="field" title="The short name players see on the Token">
        <span>Token Label</span>
        <input
          key={`label-${token.label}`}
          defaultValue={token.label}
          aria-label="Token Label"
          maxLength={6}
          onBlur={(e) => {
            const label = e.target.value.trim()
            if (!label) e.target.value = token.label
            else if (label !== token.label) update({ label })
          }}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
      </label>
      <label className="field">
        <span>Colour</span>
        <ColourField value={token.colour} onCommit={(colour) => update({ colour })} />
      </label>
      <label className="check">
        <input type="checkbox" checked={token.hiddenFromPlayers} onChange={(e) => update({ hiddenFromPlayers: e.target.checked })} />
        Hidden from players
      </label>
      {reason && <p className="muted small">{reason}.</p>}
      <div className="row">
        {model.combat && !token.combatantId && (
          <button className="primary" onClick={() => dispatch({ type: 'addToCombat', tokenIds: [token.id] })} title="Roll its initiative and put it in the turn order">
            Add to combat
          </button>
        )}
        <button className="danger" onClick={() => dispatch({ type: 'removeToken', tokenId: token.id })}>
          Delete Token
        </button>
      </div>
      <p className="muted small">
        HP {token.hp.current}/{token.hp.max}
        {token.hp.temp > 0 && ` +${token.hp.temp} temp`} · {token.health}
      </p>
      <p className="muted small">Drag it on the Map to move (Shift: Off-Grid). Delete removes it. Players see changes after your next Send.</p>
      <div className="token-stat-block">
        <SavesLine token={token} />
        <StatBlockView statBlock={token.statBlock} imageUrl={imageUrl} casterTokenId={token.id} />
      </div>
    </Panel>
  )
}

/** An object URL for a Token Image of the Project, released when it changes or the panel closes. */
function useTokenImageUrl(imageId: string | null): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!imageId) return
    let objectUrl: string | null = null
    let cancelled = false
    void api.tokenImage(imageId).then((response) => {
      if (cancelled || !response.ok) return
      objectUrl = URL.createObjectURL(new Blob([response.bytes as BlobPart], { type: 'image/webp' }))
      setUrl(objectUrl)
    })
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
      setUrl(null)
    }
  }, [imageId])
  return url
}

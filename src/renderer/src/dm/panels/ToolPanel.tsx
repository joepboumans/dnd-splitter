import { MinusIcon, PlusIcon } from '@phosphor-icons/react'
import { noteName } from '../../../../core/notePins'
import { isTableScale, MAX_TABLE_ZOOM, snapZoom, ZOOM_NOTCHES, zoomLabel } from '../../../../core/tableZoom'
import type { DmViewModel, Point, Rotation } from '../../../../core/types'
import type { Dispatch } from '../../../../shared/api'
import { Panel } from '../Panel'
import { SIZE_NAMES } from '../StatBlockView'
import { drawsNewArea, drawTarget } from '../contextPanel'
import type { Selection } from '../selectTool'
import type { Placing } from '../tools'
import { drawsShape, isFogTool, toolInfo, type Tool } from '../tools/rail'
import { FOG_BRUSH_FT, steppedFogBrush } from '../tools/fog'
import { DrawTarget } from './AreaPanels'
import { CalibrationOptions, MapPiecesOptions } from './MapPieceOptions'

export interface ToolPanelProps {
  model: DmViewModel
  dispatch: Dispatch
  tool: Tool
  selection: Selection
  setSelection: (selection: Selection) => void
  calibrationPoints: Point[]
  onCalibrated: () => void
  /** The Stat Block the Place Token tool places. */
  placing: Placing | null
  /** The Note or image Pin on Map pins, by its path. */
  pinning: string | null
  /** Whether the next Shape drawn creates an Inverse Area rather than a normal one. */
  newAreaInverse: boolean
  setNewAreaInverse: (inverse: boolean) => void
  /** Add Map Piece (ADR-0017): picks an image or `.dd2vtt` and adds it to the Map. */
  onAddMapPiece: () => void
  setTool: (tool: Tool) => void
  /** The Fog brush's radius in feet (ADR-0030). */
  fogBrushFt: number
  setFogBrushFt: (ft: number) => void
}

/** The options of the tool in hand, right above the Hotbar (ADR-0038). */
export function ToolPanel({
  model,
  dispatch,
  tool,
  selection,
  setSelection,
  calibrationPoints,
  onCalibrated,
  onAddMapPiece,
  newAreaInverse,
  setNewAreaInverse,
  placing,
  pinning,
  setTool,
  fogBrushFt,
  setFogBrushFt,
}: ToolPanelProps) {
  const info = toolInfo(tool)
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
      {tool === 'notePin' && pinning && (
        <p className="small">
          Pinning <strong>{noteName(pinning)}</strong>
        </p>
      )}
      {isFogTool(tool) ? (
        <FogOptions tool={tool} dispatch={dispatch} hasClearings={model.clearings.length > 0} setTool={setTool} brushFt={fogBrushFt} setBrushFt={setFogBrushFt} />
      ) : (
        <p className="muted small">{info.hint}</p>
      )}
      {drawsShape(tool) && (
        <DrawTarget
          target={{
            text: drawTarget(model.areas, selection.areaIds),
            newArea: drawsNewArea(model.areas, selection.areaIds),
            inverse: newAreaInverse,
            setInverse: setNewAreaInverse,
          }}
        />
      )}
      {tool === 'tableViewRect' && <TableViewRectRotation model={model} dispatch={dispatch} />}
      {tool === 'tableViewRect' && <TableZoomOptions model={model} dispatch={dispatch} />}
      {tool === 'pieces' && <MapPiecesOptions model={model} dispatch={dispatch} selection={selection} setSelection={setSelection} onAddMapPiece={onAddMapPiece} />}
      {tool === 'calibrate' && (
        <CalibrationOptions model={model} dispatch={dispatch} selection={selection} setSelection={setSelection} points={calibrationPoints} onDone={onCalibrated} />
      )}
    </Panel>
  )
}

/** The Fog tool's options (ADR-0030): its mode, the brush size, Fog everything and a one-line hint. */
function FogOptions({
  tool,
  dispatch,
  hasClearings,
  setTool,
  brushFt,
  setBrushFt,
}: {
  tool: Tool
  dispatch: Dispatch
  /** Fog everything is off when there is nothing to fog. */
  hasClearings: boolean
  setTool: (tool: Tool) => void
  brushFt: number
  setBrushFt: (ft: number) => void
}) {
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
        <button className="icon" aria-label="Smaller brush" disabled={brushFt <= FOG_BRUSH_FT.min} onClick={() => setBrushFt(steppedFogBrush(brushFt, -1))} title="Smaller brush ([)">
          <MinusIcon size={14} />
        </button>
        <span aria-label="Brush radius">radius {brushFt} ft</span>
        <button className="icon" aria-label="Larger brush" disabled={brushFt >= FOG_BRUSH_FT.max} onClick={() => setBrushFt(steppedFogBrush(brushFt, 1))} title="Larger brush (])">
          <PlusIcon size={14} />
        </button>
      </div>
      <div className="field">
        <span />
        <button disabled={!hasClearings} onClick={() => dispatch({ type: 'fogEverything' })} title="Remove every Clearing on this Map; revealed Areas stay revealed (Ctrl+Z undoes it)">
          Fog everything
        </button>
      </div>
      <p className="muted small">
        {brush ? 'Drag to paint Fog away, click for one circle; Shift+drag fogs back.' : 'Drag a rectangle to clear Fog; Shift+drag fogs back.'}
      </p>
    </>
  )
}

function TableViewRectRotation({ model, dispatch }: { model: DmViewModel; dispatch: Dispatch }) {
  return (
    <div className="field turns">
      <span>Rotation</span>
      <div className="segmented">
        {([0, 90, 180, 270] as Rotation[]).map((rotation) => (
          <button key={rotation} className={model.tableViewRect.rotation === rotation ? 'active' : ''} onClick={() => dispatch({ type: 'rotateTableViewRect', rotation })}>
            {rotation}°
          </button>
        ))}
      </div>
    </div>
  )
}

/**
 * The Table Zoom: a slider on a log scale with a tick at each notch, which it snaps to, plus Table Scale and Fit Map
 * (ADR 0009).
 */
function TableZoomOptions({ model, dispatch }: { model: DmViewModel; dispatch: Dispatch }) {
  const { zoom } = model.tableViewRect
  const { min, fit } = model.tableZoom
  const zoomed = !isTableScale(zoom)
  return (
    <>
      <div className="field">
        <span>Table Zoom</span>
        <input
          type="range"
          aria-label="Table Zoom"
          min={Math.log2(min)}
          max={Math.log2(MAX_TABLE_ZOOM)}
          step="any"
          list="table-zoom-notches"
          value={Math.log2(zoom)}
          onChange={(e) => {
            const next = snapZoom(2 ** Number(e.target.value))
            if (next !== zoom) dispatch({ type: 'zoomTableViewRect', zoom: next })
          }}
        />
        <datalist id="table-zoom-notches">
          {ZOOM_NOTCHES.filter((n) => n >= min).map((n) => (
            <option key={n} value={Math.log2(n)} />
          ))}
        </datalist>
        <span className={zoomed ? 'zoom-value zoomed' : 'zoom-value'}>{zoomLabel(zoom)}</span>
      </div>
      <div className="field">
        <span />
        <button disabled={!zoomed} onClick={() => dispatch({ type: 'zoomTableViewRect', zoom: 1 })} title="Back to one Square per inch, for combat (0)">
          Table Scale
        </button>
        <button disabled={fit === null} onClick={() => dispatch({ type: 'fitTableViewRectToMap' })} title="Show the whole Map on the Table Display">
          Fit Map
        </button>
      </div>
      <p className="muted small">
        {zoomed ? 'Not at Table Scale: minis will not match the Squares. Press 0 before combat.' : 'One Square per inch on the glass, for minis.'}
      </p>
    </>
  )
}

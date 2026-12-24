import { ArrowClockwiseIcon, ArrowCounterClockwiseIcon } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { turnedBy } from '../../../../core/mapPieces'
import { formatSquares, mapSizeInSquares } from '../../../../core/mapSize'
import type { DmViewModel, MapPieceView, Point } from '../../../../core/types'
import type { Dispatch } from '../../../../shared/api'
import { NumberField } from '../fields'
import { emptySelection, type Selection, selectMapPiece } from '../selectTool'
import { UnsentTag } from '../UnsentTag'

/**
 * The Map Pieces tool's options (ADR-0017): Add Map Piece, the Map Pieces front to back, and for the selected one
 * turning, drawing order and removing.
 */
export function MapPiecesOptions({
  model,
  dispatch,
  selection,
  setSelection,
  onAddMapPiece,
}: {
  model: DmViewModel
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
        <button className="turn-button" onClick={() => turn(-90)} title="Turn 90° anticlockwise" aria-label="↺ Turn">
          <ArrowCounterClockwiseIcon size={14} /> Turn
        </button>
        <button className="turn-button" onClick={() => turn(90)} title="Turn 90° clockwise (right-click)" aria-label="↻ Turn">
          <ArrowClockwiseIcon size={14} /> Turn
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
export function CalibrationOptions({
  model,
  dispatch,
  selection,
  setSelection,
  points,
  onDone,
}: {
  model: DmViewModel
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

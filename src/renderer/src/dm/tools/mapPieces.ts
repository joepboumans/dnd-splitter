import { frontPieceAt, pieceBounds, turnedBy, turnedInPlace } from '../../../../core/mapPieces'
import type { MapPieceView, Point, Rotation } from '../../../../core/types'
import { emptyPreview, run, type MapTool, type ToolContext } from './context'

/**
 * Map Pieces (ADR-0017): press a Map Piece to select it, drag it to move it in whole Squares, right-click it to turn it
 * 90° clockwise, during a drag too. A drag moves and turns it once, on release, so it is one undo step; until then the
 * preview shows where it lands. Outside every Map Piece, dragging pans the DM's view.
 */
export function mapPiecesTool(ctx: ToolContext): MapTool {
  let drag: { piece: MapPieceView; start: Point; at: Point; cols: number; rows: number; rotation: Rotation } | null = null

  const pieceAt = (at: Point) => frontPieceAt(ctx.model().map.pieces, at, (p) => p.bounds)

  /** Where the dragged Map Piece lands if let go now. */
  function landing({ piece, cols, rows, rotation }: NonNullable<typeof drag>) {
    const turned = turnedInPlace(piece, imageSize(piece), ctx.model().calibration, rotation)
    return { ...turned, col: turned.col + cols, row: turned.row + rows }
  }

  return {
    cursor: 'move',
    press(input) {
      const piece = pieceAt(input.map)
      if (!piece) return false
      ctx.callbacks.onMapPieceSelect(piece.id)
      drag = { piece, start: input.map, at: input.map, cols: 0, rows: 0, rotation: piece.rotation }
      return true
    },
    move(input) {
      if (!drag) return
      drag.at = input.map
      const pps = ctx.model().calibration.pixelsPerSquare
      drag.cols = Math.round((input.map.x - drag.start.x) / pps) || 0
      drag.rows = Math.round((input.map.y - drag.start.y) / pps) || 0
    },
    release() {
      const done = drag
      drag = null
      if (!done) return
      const turned = done.rotation !== done.piece.rotation
      if (!turned && done.cols === 0 && done.rows === 0) return
      const { col, row, rotation } = landing(done)
      void run(ctx, { type: 'moveMapPiece', mapPieceId: done.piece.id, col, row, ...(turned ? { rotation } : {}) })
    },
    contextMenu(input) {
      const piece = pieceAt(input.map)
      if (!piece) return false
      ctx.callbacks.onMapPieceSelect(piece.id)
      void run(ctx, { type: 'turnMapPiece', mapPieceId: piece.id, rotation: turnedBy(piece.rotation, 90) })
      return true
    },
    turnDragged() {
      if (drag) drag.rotation = turnedBy(drag.rotation, 90)
    },
    cancel() {
      drag = null
    },
    busy: () => drag !== null,
    preview() {
      const preview = emptyPreview()
      if (!drag) return preview
      const { x, y, width, height } = pieceBounds({ ...drag.piece, ...landing(drag) }, imageSize(drag.piece), ctx.model().calibration)
      preview.lines.push({
        points: [
          { x, y },
          { x: x + width, y },
          { x: x + width, y: y + height },
          { x, y: y + height },
        ],
        closed: true,
      })
      // A square Map Piece's outline looks the same turned, so the turn is named too.
      if (drag.rotation !== drag.piece.rotation) preview.label = { text: `${drag.rotation}°`, at: drag.at }
      return preview
    },
  }
}

const imageSize = (piece: MapPieceView) => ({ width: piece.imageWidth, height: piece.imageHeight })

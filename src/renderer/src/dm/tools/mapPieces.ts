import type { MapPieceView, Point } from '../../../../core/types'
import { emptyPreview, run, type MapTool, type ToolContext } from './context'

/**
 * Map Pieces (ADR-0017): press a Map Piece to select it, drag it to move it in whole Squares. It moves once, on
 * release, so a drag is one undo step; until then the preview shows where it lands. Outside every Map Piece, dragging
 * pans the DM's view.
 */
export function mapPiecesTool(ctx: ToolContext): MapTool {
  let drag: { piece: MapPieceView; start: Point; cols: number; rows: number } | null = null

  /** The front Map Piece under a Map point. */
  const pieceAt = (p: Point) =>
    [...ctx.model().map.pieces].reverse().find(({ bounds: b }) => p.x >= b.x && p.y >= b.y && p.x <= b.x + b.width && p.y <= b.y + b.height)

  return {
    cursor: 'move',
    press(input) {
      const piece = pieceAt(input.map)
      if (!piece) return false
      ctx.callbacks.onMapPieceSelect(piece.id)
      drag = { piece, start: input.map, cols: 0, rows: 0 }
      return true
    },
    move(input) {
      if (!drag) return
      const pps = ctx.model().calibration.pixelsPerSquare
      drag.cols = Math.round((input.map.x - drag.start.x) / pps) || 0
      drag.rows = Math.round((input.map.y - drag.start.y) / pps) || 0
    },
    release() {
      const done = drag
      drag = null
      if (!done || (done.cols === 0 && done.rows === 0)) return
      void run(ctx, { type: 'moveMapPiece', mapPieceId: done.piece.id, col: done.piece.col + done.cols, row: done.piece.row + done.rows })
    },
    cancel() {
      drag = null
    },
    busy: () => drag !== null,
    preview() {
      const preview = emptyPreview()
      if (!drag) return preview
      const pps = ctx.model().calibration.pixelsPerSquare
      const { x, y, width, height } = drag.piece.bounds
      const left = x + drag.cols * pps
      const top = y + drag.rows * pps
      preview.lines.push({
        points: [
          { x: left, y: top },
          { x: left + width, y: top },
          { x: left + width, y: top + height },
          { x: left, y: top + height },
        ],
        closed: true,
      })
      return preview
    },
  }
}

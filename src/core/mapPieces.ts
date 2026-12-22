// Map Pieces (ADR-0017): where each image of the Map lies on the one Grid. A Map Piece keeps its own Calibration, in
// its image's pixels, and is placed in whole Squares and turned in steps of 90°. The Grid intersection at its
// Calibration offset lands on the Grid intersection (col, row), and the image is scaled so its Squares match the
// Grid's and turned about that point.
import { fromSquares } from './grid'
import type { Calibration, Point, Rect, Rotation } from './types'

export interface PiecePlacement {
  /** The fit of the Grid to the piece's own image, in its pixels. */
  calibration: Calibration
  col: number
  row: number
  rotation: Rotation
}

export interface ImageSize {
  width: number
  height: number
}

/** Map pixels per image pixel: the Grid's pixels per Square over the piece's. */
export function pieceScale(piece: Pick<PiecePlacement, 'calibration'>, grid: Calibration): number {
  return grid.pixelsPerSquare / piece.calibration.pixelsPerSquare
}

/** The Map pixel the piece's Calibration offset lands on, which it is turned about. */
export function pieceOrigin(piece: PiecePlacement, grid: Calibration): Point {
  return fromSquares(piece, grid)
}

/** A vector turned clockwise on screen (y down) by a multiple of 90°. */
export function turn(v: Point, rotation: Rotation): Point {
  switch (rotation) {
    case 90:
      return { x: -v.y, y: v.x }
    case 180:
      return { x: -v.x, y: -v.y }
    case 270:
      return { x: v.y, y: -v.x }
    default:
      return { x: v.x, y: v.y }
  }
}

/** Where a pixel of the piece's image lies on the Map. */
export function pieceToMap(p: Point, piece: PiecePlacement, grid: Calibration): Point {
  const s = pieceScale(piece, grid)
  const o = pieceOrigin(piece, grid)
  const v = turn({ x: p.x - piece.calibration.offsetX, y: p.y - piece.calibration.offsetY }, piece.rotation)
  return { x: o.x + s * v.x, y: o.y + s * v.y }
}

/** The middle of the piece's image, in Map pixels. */
export function pieceCentre(piece: PiecePlacement, size: ImageSize, grid: Calibration): Point {
  return pieceToMap({ x: size.width / 2, y: size.height / 2 }, piece, grid)
}

/** Which pixel of the piece's image lies at a Map point (it may be outside the image). */
export function mapToPiece(p: Point, piece: PiecePlacement, grid: Calibration): Point {
  const s = pieceScale(piece, grid)
  const o = pieceOrigin(piece, grid)
  const v = turn({ x: (p.x - o.x) / s, y: (p.y - o.y) / s }, ((360 - piece.rotation) % 360) as Rotation)
  return { x: v.x + piece.calibration.offsetX, y: v.y + piece.calibration.offsetY }
}

/** The rectangle the piece covers on the Map. */
export function pieceBounds(piece: PiecePlacement, size: ImageSize, grid: Calibration): Rect {
  const corners = [
    { x: 0, y: 0 },
    { x: size.width, y: 0 },
    { x: 0, y: size.height },
    { x: size.width, y: size.height },
  ].map((p) => pieceToMap(p, piece, grid))
  return boundingRect(corners)
}

/** The whole-Square position that puts the middle of the piece's image as near `centre` as the Grid allows. */
export function placeCentredAt(piece: Omit<PiecePlacement, 'col' | 'row'>, size: ImageSize, grid: Calibration, centre: Point): { col: number; row: number } {
  const s = pieceScale(piece, grid)
  const v = turn({ x: size.width / 2 - piece.calibration.offsetX, y: size.height / 2 - piece.calibration.offsetY }, piece.rotation)
  return {
    col: Math.round((centre.x - s * v.x - grid.offsetX) / grid.pixelsPerSquare),
    row: Math.round((centre.y - s * v.y - grid.offsetY) / grid.pixelsPerSquare),
  }
}

/** Where the piece lies once turned to `rotation`, its middle kept in place as near as whole Squares allow. */
export function turnedInPlace(piece: PiecePlacement, size: ImageSize, grid: Calibration, rotation: Rotation): Pick<PiecePlacement, 'col' | 'row' | 'rotation'> {
  return { rotation, ...placeCentredAt({ calibration: piece.calibration, rotation }, size, grid, pieceCentre(piece, size, grid)) }
}

/**
 * Where a new piece goes: just right of the Map edge, on whole Squares. Unturned, its left edge is on the first Grid
 * line at or past the Map's right edge, and its top edge on the last Grid line at or above the Map's top: level with
 * it when the Grid allows, otherwise less than a Square above it, never below.
 */
export function placeRightOf(map: Rect, piece: Pick<PiecePlacement, 'calibration'>, grid: Calibration): { col: number; row: number } {
  const s = pieceScale(piece, grid)
  const pps = grid.pixelsPerSquare
  return {
    col: Math.ceil((map.x + map.width + s * piece.calibration.offsetX - grid.offsetX) / pps - 1e-9),
    row: Math.floor((map.y + s * piece.calibration.offsetY - grid.offsetY) / pps + 1e-9),
  }
}

/** The front Map Piece whose rectangle on the Map holds `at`, edges included. Pieces are in drawing order. */
export function frontPieceAt<T>(pieces: readonly T[], at: Point, bounds: (piece: T) => Rect): T | undefined {
  for (let i = pieces.length - 1; i >= 0; i--) {
    const b = bounds(pieces[i])
    if (at.x >= b.x && at.y >= b.y && at.x <= b.x + b.width && at.y <= b.y + b.height) return pieces[i]
  }
  return undefined
}

export function boundingRect(points: Point[]): Rect {
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }
}

/** The smallest rectangle holding every one given: the Map edge of its Map Pieces. */
export function unionRect(rects: Rect[]): Rect | null {
  if (rects.length === 0) return null
  return boundingRect(rects.flatMap((r) => [{ x: r.x, y: r.y }, { x: r.x + r.width, y: r.y + r.height }]))
}

/** A rotation turned by a multiple of 90° (negative: anticlockwise). */
export function turnedBy(rotation: Rotation, degrees: number): Rotation {
  return ((((rotation + degrees) % 360) + 360) % 360) as Rotation
}

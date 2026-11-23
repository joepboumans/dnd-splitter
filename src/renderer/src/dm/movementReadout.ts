// The movement readout above a Token on the DM Screen (ADR-0026): its speeds, and how far it moves.
import { parseSpeeds, pathDistance } from '../../../core/movement'
import { snapTokenCentre } from '../../../core/tokens'
import type { Calibration, Point, TokenView } from '../../../core/types'

/** What the readout needs of a Token. */
export type ReadoutToken = Pick<TokenView, 'centre' | 'size' | 'path' | 'moved'> & { statBlock: Pick<TokenView['statBlock'], 'speed'> }

/** A speed, amber once the movement passes it and red past double it. */
export interface ReadoutSpeed {
  text: string
  level: 'ok' | 'amber' | 'red'
}

export interface Readout {
  /** Line 1: "Walk 30 · Fly 60". */
  speeds: ReadoutSpeed[]
  /**
   * Line 2: in Combat "Moved 35 ft (+20)", or "Moved 35 ft · not its turn: 20 ft" when the move would not count;
   * outside it the length of the current Path or drag; null for nothing.
   */
  moved: string | null
}

/**
 * The readout for `token`, with `moving` the route of the drag or Path in progress (from where it is), or null. In
 * Combat the movement is what it moved this turn plus, on its own turn (or its Group's), the move in progress, carrying
 * on the diagonal parity; outside it, the move in progress, else its unsent Path. Null when there is nothing to show.
 */
export function movementReadout(token: ReadoutToken, moving: Point[] | null, calibration: Calibration): Readout | null {
  const offGrid = (points: Point[]) => points.some((p) => {
    const snapped = snapTokenCentre(p, token.size, calibration)
    return Math.abs(snapped.x - p.x) > 1e-6 || Math.abs(snapped.y - p.y) > 1e-6
  })
  const measure = (points: Point[], diagonals = 0) => pathDistance(points, calibration, { offGrid: offGrid(points), diagonals }).feet
  let total: number
  let moved: string | null
  if (token.moved?.ownTurn) {
    const extra = moving ? measure(moving, token.moved.diagonals) : null
    total = token.moved.feet + (extra ?? 0)
    moved = `Moved ${token.moved.feet} ft${extra !== null ? ` (+${extra})` : ''}`
  } else if (token.moved) {
    // Moves outside its own turn do not count: the move in progress stands apart, and the speeds go by its turn's.
    total = token.moved.feet
    moved = `Moved ${token.moved.feet} ft${moving ? ` · not its turn: ${measure(moving)} ft` : ''}`
  } else {
    const route = moving ?? token.path ?? null
    total = route ? measure(route) : 0
    moved = route ? `${total} ft` : null
  }
  const speeds = parseSpeeds(token.statBlock.speed).map(({ name, feet }): ReadoutSpeed => ({
    text: `${name} ${feet}`,
    level: total > 2 * feet ? 'red' : total > feet ? 'amber' : 'ok',
  }))
  if (speeds.length === 0 && moved === null) return null
  return { speeds, moved }
}

// Ping: a short animation the DM sets off on a Token or a Map point, live on both screens and never saved.
import { pointInClearings } from './clearings'
import { pointInPolygon } from './geometry'
import type { ClearingStroke, Point } from './types'

/** How long a Ping lasts, in ms. */
export const PING_MS = 2500

/** Whether players see a Map point: inside a revealed Area (outside every Shape of an Inverse one) or a Clearing. */
export function pointClearOfFog(p: Point, revealedAreas: { inverse?: boolean; shapes: { points: Point[] }[] }[], clearings: ClearingStroke[] = []): boolean {
  const inArea = revealedAreas.some((area) => area.shapes.some((s) => pointInPolygon(p, s.points)) !== !!area.inverse)
  return inArea || pointInClearings(p, clearings)
}

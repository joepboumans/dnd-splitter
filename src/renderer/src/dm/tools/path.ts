// The Path tool (ADR-0026): plan a Token's move waypoint by waypoint. Players see it travel the Path on Send.
import { isOnGrid, snapTokenCentre } from '../../../../core/tokens'
import type { Point, TokenView } from '../../../../core/types'
import { selectedTokenIds } from '../selectTool'
import { emptyPreview, run, samePoint, type MapTool, type PointerInput, type ToolContext } from './context'
import { tokensAt } from './token'

/**
 * Path: with exactly one Token selected, each click adds a waypoint from where the Token is, snapped to a Square centre
 * as the Token would land (an Off-Grid Token takes free points). Enter or a double-click moves the Token along the
 * Path; Esc cancels; Ctrl+Z, Backspace or a right-click takes back the last waypoint. Without one Token selected, a
 * click on a Token selects it and a drag elsewhere pans.
 */
export function pathTool(ctx: ToolContext): MapTool {
  let tokenId: string | null = null
  let waypoints: Point[] = []
  let hover: Point | null = null

  /** The one selected Token, or the one the Path being drawn belongs to. */
  function moving(): TokenView | null {
    const ids = selectedTokenIds(ctx.selection())
    const id = tokenId ?? (ids.length === 1 ? ids[0] : null)
    return ctx.model().tokens.find((t) => t.id === id) ?? null
  }

  /** Where a click at `p` puts a waypoint for `token`. */
  function waypointAt(token: TokenView, p: Point): Point {
    const { calibration } = ctx.model()
    const onGrid = isOnGrid(token.centre, token.size, calibration)
    return onGrid ? snapTokenCentre(p, token.size, calibration) : p
  }

  function clear() {
    tokenId = null
    waypoints = []
  }

  function finish(): boolean {
    if (!tokenId || waypoints.length === 0) return false
    void run(ctx, { type: 'moveTokenAlongPath', tokenId, waypoints })
    clear()
    return true
  }

  function takeBack(): boolean {
    if (waypoints.length === 0) return false
    waypoints.pop()
    if (waypoints.length === 0) tokenId = null
    return true
  }

  /** The route from the Token through the waypoints, and on to the mouse. */
  function route(): { token: TokenView; points: Point[] } | null {
    const token = moving()
    if (!token) return null
    const points = [token.centre, ...waypoints]
    const next = hover && waypointAt(token, hover)
    if (next && !samePoint(next, points[points.length - 1])) points.push(next)
    return { token, points }
  }

  return {
    cursor: 'crosshair',
    press(input: PointerInput) {
      const token = moving()
      if (!token) {
        const hit = tokensAt(ctx, input.map)[0]
        if (!hit) return false
        ctx.callbacks.onTokenSelect(hit.id)
        return true
      }
      const at = waypointAt(token, input.map)
      const last = waypoints[waypoints.length - 1] ?? token.centre
      if (!samePoint(at, last)) {
        tokenId = token.id
        waypoints.push(at)
      }
      return true
    },
    move(input) {
      hover = input.map
    },
    release() {},
    doubleClick: () => void finish(),
    finish,
    takeBack,
    undoDraft: takeBack,
    cancel() {
      clear()
      hover = null
    },
    // Each click is a whole gesture, so a lost pointer keeps the waypoints clicked so far.
    endDrag() {},
    busy: () => waypoints.length > 0,
    modelChanged() {
      // The Token went (undo, delete): the Path being drawn goes with it.
      if (tokenId && !ctx.model().tokens.some((t) => t.id === tokenId)) clear()
    },
    preview() {
      const preview = emptyPreview()
      const r = route()
      if (!r || r.points.length < 2) return preview
      preview.lines.push({ points: r.points, closed: false, path: { clear: r.token.diameterPx / 2 } })
      // At its end is the arrowhead, not a dot.
      const end = r.points[r.points.length - 1]
      for (const at of waypoints) if (!samePoint(at, end)) preview.dots.push({ at, radius: 4, style: 'solid' })
      return preview
    },
    movingToken() {
      const r = route()
      return r && r.points.length >= 2 ? { tokenId: r.token.id, points: r.points } : null
    },
  }
}

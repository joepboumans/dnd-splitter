// Ping: the Ping tool (K) and Ctrl+click in any tool set off gold ripples on a Token or a Map point, live on both screens.
import type { Point } from '../../../../core/types'
import { emptyPreview, run, type MapTool, type ToolContext } from './context'
import { tokensAt } from './token'

/** Pings the top-most Token under `p` (no Stack picker), or else the Map point itself, unsnapped. */
export function pingAt(ctx: ToolContext, p: Point) {
  const token = tokensAt(ctx, p)[0]
  void run(ctx, { type: 'ping', target: token ? { tokenId: token.id } : { point: { x: p.x, y: p.y } } })
}

/** The Ping tool: each click pings; a drag pans, as everywhere. It stays active until another tool or Esc. */
export function pingTool(ctx: ToolContext): MapTool {
  return {
    cursor: 'crosshair',
    press: () => false,
    move() {},
    release() {},
    click: (input) => pingAt(ctx, input.map),
    cancel() {},
    busy: () => false,
    preview: emptyPreview,
  }
}

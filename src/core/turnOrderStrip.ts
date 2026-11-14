// The Turn Order Strip (ADR-0013, ADR-0014): which physical edge of the Player Display it sits on.
import type { DisplaySettings, StripEdge } from './types'

export const STRIP_EDGES: StripEdge[] = ['top', 'right', 'bottom', 'left']

/** The edge the DM picked, else a short edge of the Player Display: the left one, or the top one on a portrait panel. */
export function stripEdgeOf(display: Pick<DisplaySettings, 'widthPx' | 'heightPx' | 'stripEdge'>): StripEdge {
  return display.stripEdge ?? (display.widthPx >= display.heightPx ? 'left' : 'top')
}

const OPPOSITE: Record<StripEdge, StripEdge> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }

/** The edge across the Player Display from `edge`. */
export const oppositeEdge = (edge: StripEdge): StripEdge => OPPOSITE[edge]

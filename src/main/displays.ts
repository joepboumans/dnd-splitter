import type { Resolution } from '../core/tableScale'

export interface DisplayLike {
  id: number
}

export type PlayerDisplayDecision<D> =
  | { kind: 'use'; display: D }
  | { kind: 'ask'; options: D[] }
  | { kind: 'window' }

/**
 * Picks where the Table View window goes: the DM's saved choice if it is still connected, else the only extra display,
 * else ask when there are several, else a normal window.
 */
export function decidePlayerDisplay<D extends DisplayLike>(displays: D[], primaryId: number, preferredId: number | null): PlayerDisplayDecision<D> {
  const extra = displays.filter((d) => d.id !== primaryId)
  const preferred = extra.find((d) => d.id === preferredId)
  if (preferred) return { kind: 'use', display: preferred }
  if (extra.length === 1) return { kind: 'use', display: extra[0] }
  if (extra.length > 1) return { kind: 'ask', options: extra }
  return { kind: 'window' }
}

/**
 * The Player Display's real panel resolution. Electron reports sizes in scaled pixels (a 4K panel at 150% reads
 * 2560x1440), but Table Scale needs the panel's own pixels so one Square still measures one inch on the glass.
 */
export function physicalResolution(display: { bounds: { width: number; height: number }; scaleFactor: number }): Resolution {
  const scale = display.scaleFactor > 0 ? display.scaleFactor : 1
  return { widthPx: Math.round(display.bounds.width * scale), heightPx: Math.round(display.bounds.height * scale) }
}

/** The resolution Table Scale uses: the DM's typed one if any, else the detected one (none when Windowed). */
export function tableScaleResolution(detected: Resolution | null, override: Resolution | null): Resolution | null {
  return override ?? detected
}

export interface DisplayLike {
  id: number
}

export type PlayerDisplayDecision<D> =
  | { kind: 'use'; display: D }
  | { kind: 'ask'; options: D[] }
  | { kind: 'window' }

/**
 * Picks where the Player Screen goes: the DM's saved choice if it is still connected, else the only extra display,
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

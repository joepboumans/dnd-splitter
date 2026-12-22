// Ping: a short animation the DM sets off on a Token or a Map point, live on both screens and never saved.
import { pointInClearings } from './clearings'
import { pointInPolygon } from './geometry'
import type { RevealedArea } from './tokens'
import type { ClearingStroke, PingTarget, PingView, Point } from './types'

/** How long a Ping lasts, in ms. */
export const PING_MS = 2500

/** Whether players see a Map point: inside a revealed Area (outside every Shape of an Inverse one) or a Clearing. */
export function pointClearOfFog(p: Point, revealedAreas: RevealedArea[], clearings: ClearingStroke[] = []): boolean {
  const inArea = revealedAreas.some((area) => area.shapes.some((s) => pointInPolygon(p, s.points)) !== !!area.inverse)
  return inArea || pointInClearings(p, clearings)
}

/** A running Ping and the Map it was set off on. */
type MapPing = PingView & { mapId: string }

/**
 * The running Pings, each on the Map it was set off on. Transient: never saved, undone or Reverted. Pings older than
 * `PING_MS` are dropped whenever the list is read or changed, so no timer is needed.
 */
export class PingList {
  private pings: MapPing[] = []
  /** Numbers Ping ids apart from the Session's saved id counter, so a Ping never changes the Project. */
  private counter = 0

  constructor(private readonly now: () => number) {}

  /** Starts a Ping on `mapId`; one on a Token replaces the Ping already running on it. */
  add(target: PingTarget, mapId: string) {
    const replaced = 'tokenId' in target ? target.tokenId : null
    const others = this.live().filter((p) => !('tokenId' in p.target) || p.target.tokenId !== replaced)
    this.pings = [...others, { id: `ping-${++this.counter}`, target, startedAt: this.now(), mapId }]
  }

  /** Copies of the Pings still running on `mapId`, oldest first. */
  on(mapId: string | null): PingView[] {
    return this.live()
      .filter((p) => p.mapId === mapId)
      .map(({ mapId: _mapId, ...p }) => structuredClone(p))
  }

  private live(): MapPing[] {
    const now = this.now()
    this.pings = this.pings.filter((p) => now - p.startedAt < PING_MS)
    return this.pings
  }
}

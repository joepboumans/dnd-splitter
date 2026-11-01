// The Send transition on the Player Screen: pure timing logic, no Pixi, so it can be unit-tested.
import type { EffectMarkerView, PlayerScreenModel, Point } from '../../../core/types'

/**
 * Where the Player Viewport sits: its centre in Map pixels, the Map's rotation on the glass in degrees, and the Player
 * Zoom (1 = Table Scale).
 */
export interface ViewportPose {
  centre: Point
  rotation: number
  zoom: number
}

export const VIEWPORT_EASE_MS = 600

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

/** Signed degrees to turn from `from` to face the same way as `to`, the shorter way round (-180..180). */
function shortestTurn(from: number, to: number): number {
  return ((((to - from) % 360) + 540) % 360) - 180
}

/** Eases the Player Viewport from where it is to where the latest Send put it. */
export class ViewportTransition {
  private from: ViewportPose = { centre: { x: 0, y: 0 }, rotation: 0, zoom: 1 }
  private to: ViewportPose = { centre: { x: 0, y: 0 }, rotation: 0, zoom: 1 }
  private elapsed = VIEWPORT_EASE_MS

  constructor(private readonly durationMs = VIEWPORT_EASE_MS) {}

  get running(): boolean {
    return this.elapsed < this.durationMs
  }

  /** A Send moved the Player Viewport. `snap` jumps straight there (e.g. the screen was black). */
  send(target: ViewportPose, opts: { snap: boolean }) {
    // The same state again (the main process re-sends the last Send on every DM edit): stay on course.
    const same =
      target.centre.x === this.to.centre.x &&
      target.centre.y === this.to.centre.y &&
      shortestTurn(this.to.rotation, target.rotation) === 0 &&
      target.zoom === this.to.zoom
    if (same && !opts.snap) return
    this.from = opts.snap ? target : this.pose()
    // Unwrap the target rotation so the turn never exceeds 180°: 270° → 0° becomes 270° → 360°.
    this.to = { centre: target.centre, rotation: this.from.rotation + shortestTurn(this.from.rotation, target.rotation), zoom: target.zoom }
    this.elapsed = opts.snap ? this.durationMs : 0
  }

  tick(deltaMs: number) {
    this.elapsed = Math.min(this.durationMs, this.elapsed + deltaMs)
  }

  /** The pose to draw right now. */
  pose(): ViewportPose {
    if (!this.running) return this.to
    const k = easeInOutCubic(this.elapsed / this.durationMs)
    const lerp = (a: number, b: number) => a + (b - a) * k
    return {
      centre: { x: lerp(this.from.centre.x, this.to.centre.x), y: lerp(this.from.centre.y, this.to.centre.y) },
      rotation: lerp(this.from.rotation, this.to.rotation),
      // Eased on a log scale, so zooming from ⅛× to 1× feels as even as from 1× to 2×.
      zoom: Math.exp(lerp(Math.log(this.from.zoom), Math.log(this.to.zoom))),
    }
  }
}

export const MARKER_FADE_MS = 200

/**
 * Fades Effect Markers in and out as they appear, are hidden from players or are deleted; moved, rotated, resized
 * or restyled markers update in place with no easing (ADR 0008).
 */
export class MarkerFades {
  private entries: { marker: EffectMarkerView; alpha: number; target: 0 | 1 }[] = []

  constructor(private readonly durationMs = MARKER_FADE_MS) {}

  get running(): boolean {
    return this.entries.some((e) => e.alpha !== e.target)
  }

  /** The Effect Markers players see now. `snap` shows them at once (e.g. the screen was black). */
  update(markers: EffectMarkerView[], opts: { snap: boolean }) {
    const before = new Map(this.entries.map((e) => [e.marker.id, e]))
    const ids = new Set(markers.map((m) => m.id))
    const current = markers.map((marker) => ({ marker, alpha: opts.snap ? 1 : (before.get(marker.id)?.alpha ?? 0), target: 1 as const }))
    const leaving = opts.snap ? [] : this.entries.filter((e) => !ids.has(e.marker.id)).map((e) => ({ ...e, target: 0 as const }))
    this.entries = [...current, ...leaving]
  }

  tick(deltaMs: number) {
    const step = deltaMs / this.durationMs
    for (const e of this.entries) e.alpha = e.target === 1 ? Math.min(1, e.alpha + step) : Math.max(0, e.alpha - step)
    this.entries = this.entries.filter((e) => e.target === 1 || e.alpha > 0)
  }

  /** Markers to draw right now, with their opacity; markers fading out come last. */
  shown(): { marker: EffectMarkerView; alpha: number }[] {
    return this.entries.map(({ marker, alpha }) => ({ marker, alpha }))
  }
}

/**
 * Whether the Player Screen snaps rather than eases to a newly arrived model. It snaps when the screen was black, which
 * is always the case on the first Send after opening a Project or importing a Map because the main process blacks the
 * Player Screen out first, even if the new Project uses the same Map image. It also snaps when the Map or any Player
 * Display setting changed, as those apply at once.
 */
export function snapsOnReceive(previous: PlayerScreenModel | null, next: PlayerScreenModel | null): boolean {
  if (!previous || !next) return true
  if (previous.map?.imageId !== next.map?.imageId) return true
  const a = previous.display
  const b = next.display
  return (
    a.diagonalCm !== b.diagonalCm ||
    a.widthPx !== b.widthPx ||
    a.heightPx !== b.heightPx ||
    a.squarePx !== b.squarePx ||
    a.scale !== b.scale
  )
}

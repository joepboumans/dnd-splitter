// The Send transition on the Table View window: pure timing logic, no Pixi, so it can be unit-tested.
import { sameJson } from '../../../core/sameJson'
import type { EffectMarkerView, TableViewWindowModel, PlayerTokenView, Point } from '../../../core/types'

/**
 * Where the Table View rectangle sits: its centre in Map pixels, the Map's rotation on the glass in degrees, and the Table
 * Zoom (1 = Table Scale).
 */
export interface TableViewRectPose {
  centre: Point
  rotation: number
  zoom: number
}

export const TABLE_VIEW_RECT_EASE_MS = 600

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

/** Signed degrees to turn from `from` to face the same way as `to`, the shorter way round (-180..180). */
function shortestTurn(from: number, to: number): number {
  return ((((to - from) % 360) + 540) % 360) - 180
}

/** Eases the Table View rectangle from where it is to where the latest Send put it. */
export class TableViewRectTransition {
  private from: TableViewRectPose = { centre: { x: 0, y: 0 }, rotation: 0, zoom: 1 }
  private to: TableViewRectPose = { centre: { x: 0, y: 0 }, rotation: 0, zoom: 1 }
  private elapsed = TABLE_VIEW_RECT_EASE_MS

  constructor(private readonly durationMs = TABLE_VIEW_RECT_EASE_MS) {}

  get running(): boolean {
    return this.elapsed < this.durationMs
  }

  /** A Send moved the Table View rectangle. `snap` jumps straight there (e.g. the screen was black). */
  send(target: TableViewRectPose, opts: { snap: boolean }) {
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
  pose(): TableViewRectPose {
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
 * or restyled markers update in place with no easing (ADR 0008). A placer comes and goes at once.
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
    const current = markers.map((marker) => ({ marker, alpha: opts.snap || marker.placer ? 1 : (before.get(marker.id)?.alpha ?? 0), target: 1 as const }))
    const leaving = opts.snap ? [] : this.entries.filter((e) => !ids.has(e.marker.id) && !e.marker.placer).map((e) => ({ ...e, target: 0 as const }))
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

/** How long a Token takes per Square of its Path on Send, and at most in all (ADR-0026). */
export const GLIDE_MS_PER_SQUARE = 200
export const GLIDE_MAX_MS = 2000

interface Glide {
  /** Where it goes, from where it was drawn as the glide began. */
  route: Point[]
  /** Distance along `route` at each of its points, in Map pixels. */
  along: number[]
  durationMs: number
  elapsedMs: number
}

/**
 * Tokens travelling their Path on Send (ADR-0026): each Token whose Send carries a Path glides along its waypoints from
 * where players saw it at rest, or else from the start of the Path, at about 0.2 s per Square and at most about 2 s, all at the same time, whatever part of
 * the way is under Fog (#245). One that ends under Fog is gone once it arrives. Tokens without a Path jump, as does every
 * Token when the screen snaps.
 */
export class TokenGlides {
  /** Where each Token players see at rest is going: its Sent centre. */
  private targets = new Map<string, Point>()
  /** The id of the Path each Token's latest Send carried: a Path travelled or under way is no news, whatever Send brings it. */
  private paths = new Map<string, string | undefined>()
  private glides = new Map<string, Glide>()

  get running(): boolean {
    return [...this.glides.values()].some((g) => g.elapsedMs < g.durationMs)
  }

  /** The Tokens players see now, with their Map's pixels per Square; `passing` are those they only see on their way. */
  update(tokens: PlayerTokenView[], pixelsPerSquare: number, opts: { snap: boolean; passing?: PlayerTokenView[] }) {
    const targets = new Map<string, Point>()
    const paths = new Map<string, string | undefined>()
    const glides = new Map<string, Glide>()
    for (const t of tokens) targets.set(t.id, t.centre)
    for (const t of [...tokens, ...(opts.passing ?? [])]) {
      paths.set(t.id, t.pathId)
      if (opts.snap) continue
      const going = this.glides.get(t.id)
      // Not moved by this Send, or the same Send again (the main process re-sends it on every DM edit): stay on course.
      if (!t.path || t.pathId === this.paths.get(t.id)) {
        if (going && samePoint(going.route[going.route.length - 1], t.centre)) glides.set(t.id, going)
        continue
      }
      // From where players see it, which may be on its way; one they did not see at rest goes just as its Path does (#245).
      const route = [(this.targets.has(t.id) && this.centre(t.id)) || t.path[0], ...t.path.slice(1)]
      const along = [0]
      for (let i = 1; i < route.length; i++) along.push(along[i - 1] + Math.hypot(route[i].x - route[i - 1].x, route[i].y - route[i - 1].y))
      const squares = along[along.length - 1] / pixelsPerSquare
      glides.set(t.id, { route, along, durationMs: Math.min(GLIDE_MAX_MS, squares * GLIDE_MS_PER_SQUARE), elapsedMs: 0 })
    }
    this.targets = targets
    this.paths = paths
    this.glides = glides
  }

  tick(deltaMs: number) {
    for (const g of this.glides.values()) g.elapsedMs = Math.min(g.durationMs, g.elapsedMs + deltaMs)
  }

  /** Where to draw a Token right now; undefined for one players do not see, as a passing one that has arrived. */
  centre(id: string): Point | undefined {
    const g = this.glides.get(id)
    if (!g || g.elapsedMs >= g.durationMs) return this.targets.get(id)
    const distance = (g.elapsedMs / g.durationMs) * g.along[g.along.length - 1]
    const i = Math.max(1, g.along.findIndex((d) => d >= distance))
    const [from, to] = [g.route[i - 1], g.route[i]]
    const leg = g.along[i] - g.along[i - 1]
    const k = leg > 0 ? (distance - g.along[i - 1]) / leg : 1
    return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k }
  }
}

function samePoint(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y
}

/**
 * Whether the Table View window snaps rather than eases to a newly arrived model. It snaps when the screen was black, which
 * is always the case on the first Send after opening a Project or importing a Map because the main process blacks the
 * Table View window out first, even if the new Project uses the same Map image. It also snaps when the Map or any Table
 * Display setting changed, as those apply at once.
 */
export function snapsOnReceive(previous: TableViewWindowModel | null, next: TableViewWindowModel | null): boolean {
  if (!previous || !next) return true
  if (previous.map?.id !== next.map?.id) return true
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

/**
 * What players see while the images of the Map Sent last load (#516): what they see already, `shown`, with only what never waits for a
 * Send as it is in `next`. Effect Markers, Pings, the Ruler and the marks of Tokens are on the Map of `next`. So they show only when
 * players have that Map already, on the same Grid, and it gets another Map Piece.
 */
export function whileMapLoads(shown: TableViewWindowModel, next: TableViewWindowModel): TableViewWindowModel {
  const display = { ...next.display, scale: next.display.squarePx / shown.calibration.pixelsPerSquare }
  const old = { ...shown, display, combat: next.combat, combatConditions: next.combatConditions }
  if (shown.map?.id !== next.map?.id || !sameJson(shown.calibration, next.calibration)) return old
  const { effectMarkers, markerTextures, pings, ruler } = next
  // Out of Combat a Token's only marks are its Wounds, which wait for a Send.
  const inCombat = !!shown.combat || !!next.combat
  const marks = new Map([...next.tokens, ...next.passingTokens].map((t) => [t.id, t.marks]))
  const marked = (t: PlayerTokenView) => (inCombat && marks.has(t.id) ? { ...t, marks: marks.get(t.id) } : t)
  return { ...old, effectMarkers, markerTextures, pings, ruler, tokens: shown.tokens.map(marked), passingTokens: shown.passingTokens.map(marked) }
}

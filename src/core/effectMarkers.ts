import type { EffectKind, EffectMarkerView, InProgressEffectMarker, Point } from './types'

import { pxPerFoot } from './grid'

/**
 * Outline of an Effect Marker in Map pixels, following 5e rules: a cone is as wide at its far end as it is long,
 * a line runs from its start, and a cube extends out from the centre of one face. Spheres have no outline.
 */
export function effectOutline(kind: EffectKind, origin: Point, sizePx: number, widthPx: number, rotationDeg: number): Point[] {
  const rad = (rotationDeg * Math.PI) / 180
  const d = { x: Math.cos(rad), y: Math.sin(rad) }
  const n = { x: -d.y, y: d.x }
  const at = (along: number, across: number): Point => ({
    x: origin.x + d.x * along + n.x * across,
    y: origin.y + d.y * along + n.y * across,
  })
  switch (kind) {
    case 'sphere':
      return []
    case 'cone':
      return [at(0, 0), at(sizePx, -sizePx / 2), at(sizePx, sizePx / 2)]
    case 'line':
      return [at(0, -widthPx / 2), at(sizePx, -widthPx / 2), at(sizePx, widthPx / 2), at(0, widthPx / 2)]
    case 'cube':
      return [at(0, -sizePx / 2), at(sizePx, -sizePx / 2), at(sizePx, sizePx / 2), at(0, sizePx / 2)]
  }
}

/** How long a newly placed Effect Marker takes to grow to full size, in ms (#285). */
export const MARKER_GROW_MS = 1000

/** How much of its full size an Effect Marker has at the clock time `now`, 0 to 1, easing out. */
export function growthOf({ placedAt }: Pick<EffectMarkerView, 'placedAt'>, now: number): number {
  if (placedAt === undefined) return 1
  const left = 1 - Math.min(1, Math.max(0, (now - placedAt) / MARKER_GROW_MS))
  return 1 - left ** 3
}

/**
 * An Effect Marker at `u` (0 to 1) of its full size: a sphere and a cube grow from their middle, a cone from its tip,
 * and a line lengthens from its Origin at full width.
 */
export function grownMarker(marker: EffectMarkerView, u: number): EffectMarkerView {
  const { kind, outline, radiusPx } = marker
  const towards = (from: Point, to: Point): Point => ({ x: from.x + (to.x - from.x) * u, y: from.y + (to.y - from.y) * u })
  switch (kind) {
    case 'sphere':
      return { ...marker, radiusPx: (radiusPx ?? 0) * u }
    case 'cone':
      return { ...marker, outline: outline.map((p) => towards(outline[0], p)) }
    case 'line':
      return { ...marker, outline: [outline[0], towards(outline[0], outline[1]), towards(outline[3], outline[2]), outline[3]] }
    case 'cube': {
      const middle = { x: (outline[0].x + outline[2].x) / 2, y: (outline[0].y + outline[2].y) / 2 }
      return { ...marker, outline: outline.map((p) => towards(middle, p)) }
    }
  }
}

/** An Effect Marker's own fields: everything in its view except what is drawn from them. */
export type EffectMarkerFields = Omit<EffectMarkerView, 'radiusPx' | 'outline'>

/**
 * How an Effect Marker is drawn at a Calibration's `pixelsPerSquare`: its feet turned into Map pixels, as a radius
 * for a sphere and an outline for the rest. The one place marker sizes in feet become pixels, for the Session and
 * for the DM Screen's mid-drag preview alike.
 */
export function effectMarkerView(marker: EffectMarkerFields, pixelsPerSquare: number): EffectMarkerView {
  const { id, kind, origin, sizeFt, widthFt, rotation, colour, label, hiddenFromPlayers, spellId, damageType } = marker
  const perFoot = pxPerFoot(pixelsPerSquare)
  const sizePx = sizeFt * perFoot
  return {
    id,
    kind,
    origin: { ...origin },
    sizeFt,
    widthFt,
    rotation,
    colour,
    label,
    hiddenFromPlayers,
    ...(spellId ? { spellId } : {}),
    ...(damageType ? { damageType } : {}),
    ...(kind === 'sphere' ? { radiusPx: sizePx } : {}),
    outline: effectOutline(kind, origin, sizePx, widthFt * perFoot, rotation),
  }
}

export function normaliseRotation(deg: number): number {
  const r = deg % 360
  return r < 0 ? r + 360 : r
}

/** Whether an in-progress Effect Marker changes an existing marker, rather than being a new one dragged out. */
export function isMarkerChange(inProgress: InProgressEffectMarker): inProgress is Extract<InProgressEffectMarker, { markerId: string }> {
  return 'markerId' in inProgress
}

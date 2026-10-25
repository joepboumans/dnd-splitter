import type { EffectKind, EffectMarkerView, InProgressEffectMarker, Point } from './types'

export const FEET_PER_SQUARE = 5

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

/** An Effect Marker's own fields: everything in its view except what is drawn from them. */
export type EffectMarkerFields = Omit<EffectMarkerView, 'radiusPx' | 'outline'>

/**
 * How an Effect Marker is drawn at a Calibration's `pixelsPerSquare`: its feet turned into Map pixels, as a radius
 * for a sphere and an outline for the rest. The one place marker sizes in feet become pixels, for the Session and
 * for the DM Screen's mid-drag preview alike.
 */
export function effectMarkerView(marker: EffectMarkerFields, pixelsPerSquare: number): EffectMarkerView {
  const { id, kind, origin, sizeFt, widthFt, rotation, colour, label, hiddenFromPlayers } = marker
  const pxPerFoot = pixelsPerSquare / FEET_PER_SQUARE
  const sizePx = sizeFt * pxPerFoot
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
    ...(kind === 'sphere' ? { radiusPx: sizePx } : {}),
    outline: effectOutline(kind, origin, sizePx, widthFt * pxPerFoot, rotation),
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

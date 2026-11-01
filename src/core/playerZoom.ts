// Player Zoom: an explicit override of Table Scale for showing off the Map (ADR 0009). 1 is Table Scale.
import type { Calibration, DisplaySettings, Rotation } from './types'

/** The zoom levels the DM's zoom snaps to, largest first: 2× down to ⅛× of Table Scale. */
export const ZOOM_NOTCHES = [2, 1, 1 / 2, 1 / 3, 1 / 4, 1 / 6, 1 / 8] as const

export const MAX_PLAYER_ZOOM = 2
const SMALLEST_NOTCH = 1 / 8

/** How close (as a ratio) a zoom must come to a notch to snap onto it: within 10%. */
const SNAP_RATIO = 1.1

/** Float noise allowed when comparing zoom levels, so 0.9999999 still counts as Table Scale. */
const EPSILON = 1e-9

export function isTableScale(zoom: number): boolean {
  return Math.abs(zoom - 1) < EPSILON
}

/** The Player Zoom that shows the whole Map on the Player Display at a rotation, or null without a Map. */
export function fitMapZoom(
  map: { width: number; height: number } | null,
  calibration: Calibration,
  display: DisplaySettings,
  rotation: Rotation,
  squarePx: number,
): number | null {
  if (!map || !(map.width > 0) || !(map.height > 0)) return null
  const sideways = rotation === 90 || rotation === 270
  const glassAcross = sideways ? display.heightPx : display.widthPx
  const glassDown = sideways ? display.widthPx : display.heightPx
  // At zoom z, one Map pixel is z * squarePx / pixelsPerSquare display pixels.
  const perMapPx = squarePx / calibration.pixelsPerSquare
  return Math.min(glassAcross / (map.width * perMapPx), glassDown / (map.height * perMapPx))
}

/** The smallest Player Zoom allowed: ⅛×, or less if that is what it takes to fit the whole Map. */
export function minPlayerZoom(fit: number | null): number {
  return fit === null ? SMALLEST_NOTCH : Math.min(SMALLEST_NOTCH, fit)
}

export function clampZoom(zoom: number, min: number): number {
  if (!Number.isFinite(zoom) || !(zoom > 0)) throw new Error('Player Zoom must be a positive number')
  return Math.min(MAX_PLAYER_ZOOM, Math.max(min, zoom))
}

/** The notch a zoom is magnetically close to, or the zoom itself between notches. */
export function snapZoom(zoom: number): number {
  for (const notch of ZOOM_NOTCHES) {
    if (Math.max(zoom / notch, notch / zoom) < SNAP_RATIO) return notch
  }
  return zoom
}

/**
 * The next notch in a direction (+1 zooms in, -1 zooms out), for the `+` / `-` keys. Below ⅛× the last step out is
 * Fit Map, when that is smaller. Stays put at either end.
 */
export function stepZoom(zoom: number, direction: 1 | -1, min: number): number {
  const stops = [...ZOOM_NOTCHES, ...(min < SMALLEST_NOTCH - EPSILON ? [min] : [])]
  if (direction > 0) {
    const bigger = stops.filter((s) => s > zoom + EPSILON)
    return bigger.length > 0 ? bigger[bigger.length - 1] : zoom
  }
  const smaller = stops.filter((s) => s < zoom - EPSILON)
  return smaller.length > 0 ? smaller[0] : zoom
}

/**
 * One step of the mouse wheel. `raw` is the zoom the wheel has reached without snapping, so scrolling can carry on
 * past a notch; `zoom` is what to show, snapped to a notch unless `free` (Shift held).
 */
export function wheelZoom(raw: number, deltaY: number, free: boolean, min: number): { raw: number; zoom: number } {
  const next = clampZoom(raw * Math.exp(-deltaY * 0.0015), min)
  return { raw: next, zoom: free ? next : snapZoom(next) }
}

/** The notches below 1×, by their denominator. */
const FRACTIONS: Record<number, string> = { 2: '½', 3: '⅓', 4: '¼', 6: '⅙', 8: '⅛' }

/** How the DM Screen writes a Player Zoom: "1×", "½×", or "0.42×" between notches. */
export function zoomLabel(zoom: number): string {
  if (Math.abs(zoom - 2) < EPSILON) return '2×'
  if (isTableScale(zoom)) return '1×'
  const denominator = Math.round(1 / zoom)
  if (Math.abs(zoom * denominator - 1) < EPSILON && FRACTIONS[denominator]) return `${FRACTIONS[denominator]}×`
  return `${zoom >= 0.1 ? zoom.toFixed(2) : zoom.toPrecision(2)}×`
}

import type { Calibration, MapPixels } from './types'

/** A Backdrop colour: `#rrggbb`. */
export function isBackdropColour(colour: unknown): colour is string {
  return typeof colour === 'string' && /^#[0-9a-f]{6}$/i.test(colour)
}

/**
 * The Backdrop's default colour for one image: the average colour of the outermost ring of Grid Squares along its
 * edge. Along each edge the ring runs in to the first Grid line at least half a Square in, so a sliver of a Square
 * cut off by the edge is sampled together with the whole Square next to it. Transparent pixels count for nothing.
 */
export function edgeColour(pixels: MapPixels, map: { width: number; height: number }, calibration: Calibration): string {
  const sums = emptyEdgeSums()
  addEdgeSums(sums, pixels, map, calibration)
  return sumsColour(sums)
}

/** Colour sums of edge rings, so the rings of several Map Pieces average into one Backdrop colour (ADR-0017). */
export interface EdgeSums {
  r: number
  g: number
  b: number
  weight: number
}

export function emptyEdgeSums(): EdgeSums {
  return { r: 0, g: 0, b: 0, weight: 0 }
}

/**
 * Adds one image's edge ring (see edgeColour) to `sums`. Each sampled pixel weighs the image area it stands for,
 * times `areaScale` (Map area per image pixel), so a ring counts by the part of the Map it covers.
 */
export function addEdgeSums(
  sums: EdgeSums,
  pixels: MapPixels,
  image: { width: number; height: number },
  calibration: Calibration,
  areaScale = 1,
): void {
  const { width: w, height: h, rgba } = pixels
  const [left, right] = edgeBands(image.width, calibration.pixelsPerSquare, calibration.offsetX)
  const [top, bottom] = edgeBands(image.height, calibration.pixelsPerSquare, calibration.offsetY)
  const sx = image.width / w
  const sy = image.height / h
  const area = sx * sy * areaScale
  for (let py = 0; py < h; py++) {
    const y = (py + 0.5) * sy
    const rowInRing = y < top || y >= bottom
    for (let px = 0; px < w; px++) {
      const x = (px + 0.5) * sx
      if (!rowInRing && x >= left && x < right) continue
      const i = (py * w + px) * 4
      const a = rgba[i + 3] * area
      sums.r += rgba[i] * a
      sums.g += rgba[i + 1] * a
      sums.b += rgba[i + 2] * a
      sums.weight += a
    }
  }
}

/** The average colour of the sums, `#rrggbb`; black when nothing was sampled. */
export function sumsColour({ r, g, b, weight }: EdgeSums): string {
  if (weight === 0) return '#000000'
  return '#' + [r, g, b].map((v) => Math.round(v / weight).toString(16).padStart(2, '0')).join('')
}

/**
 * Where the ring ends along one axis: the inner edge of the band at the start and at the end, in Map pixels. Grid
 * lines sit at `offset + k * pps`.
 */
function edgeBands(size: number, pps: number, offset: number): [number, number] {
  if (!(pps > 0)) return [size, 0]
  const first = offset + Math.ceil((pps / 2 - offset) / pps) * pps
  const last = offset + Math.floor((size - pps / 2 - offset) / pps) * pps
  // A Map under two Squares across is all ring.
  return first >= last ? [size, 0] : [first, last]
}

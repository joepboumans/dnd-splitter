import type { Calibration } from './types'

export interface Dd2vttMap {
  image: Uint8Array
  calibration: Calibration
}

/** Reads the Map image and Grid Calibration from a Dungeondraft `.dd2vtt` export. Walls, portals and lights are ignored. */
export function parseDd2vtt(bytes: Uint8Array): Dd2vttMap {
  let json: {
    resolution?: { pixels_per_grid?: number; map_origin?: { x?: number; y?: number } }
    image?: string
  }
  try {
    json = JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    throw new Error('Not a valid .dd2vtt file: could not read JSON')
  }
  const ppg = json.resolution?.pixels_per_grid
  if (typeof ppg !== 'number' || ppg <= 0) throw new Error('Not a valid .dd2vtt file: missing resolution.pixels_per_grid')
  if (typeof json.image !== 'string') throw new Error('Not a valid .dd2vtt file: missing image')

  // map_origin is the Grid coordinate at the image's top-left corner.
  const origin = json.resolution?.map_origin ?? {}
  return {
    image: decodeBase64(json.image),
    calibration: {
      pixelsPerSquare: ppg,
      offsetX: positiveMod(-(origin.x ?? 0) * ppg, ppg),
      offsetY: positiveMod(-(origin.y ?? 0) * ppg, ppg),
    },
  }
}

function decodeBase64(text: string): Uint8Array {
  const binary = atob(text.replace(/^data:[^,]*,/, ''))
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i)
  return out
}

export function positiveMod(value: number, modulus: number): number {
  const r = value % modulus
  return r < 0 ? r + modulus : r === 0 ? 0 : r
}

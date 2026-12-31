import type { HealthDescription } from '../../../core/combat'

/** The three kinds of Wound art, drawn in this order. */
export const WOUND_LAYERS = ['scratch', 'blood', 'crack'] as const
export type WoundLayer = (typeof WOUND_LAYERS)[number]

/** Straight (not premultiplied) RGBA pixels, as in `ImageData`. */
export interface RgbaImage {
  width: number
  height: number
  data: Uint8ClampedArray
}

/** The art in each Wounds folder, in name order. */
export type WoundArt = Record<WoundLayer, RgbaImage[]>

/**
 * How far each layer's noise mask is open at each Health Description: cumulative, and changing only at a Health
 * Description, never with exact HP, so players can't read HP from it.
 */
export const WOUND_OPEN: Record<HealthDescription, Record<WoundLayer, number>> = {
  Healthy: { scratch: 0, blood: 0, crack: 0 },
  Hurt: { scratch: 0.45, blood: 0, crack: 0 },
  Bloodied: { scratch: 0.6, blood: 0.35, crack: 0 },
  'Looking Rough': { scratch: 0.75, blood: 0.6, crack: 0.5 },
  Dead: { scratch: 0.85, blood: 0.75, crack: 0.7 },
}

/** Where the four copies of a layer's art sit round the Token's centre, in Token diameters, before their seeded nudge. */
const COPIES = [[-0.35, -0.3], [0.3, 0.25], [0.25, -0.35], [-0.3, 0.3]] as const
const COPY_SIZE = 0.8
const NOISE_GRID = 6
const MASK_EDGE = 0.12

/**
 * A Token's Wounds at a Health Description, `size` pixels across: each layer is four seeded copies of one seeded
 * piece of that folder's art, turned by one seeded angle, masked by seeded value noise opened as far as `WOUND_OPEN`
 * says, then clipped to the Token's circle; scratch, then blood, then crack. The seeds come only from the Token id, so a
 * Token always looks the same at the same Health Description, and a level only ever adds to the one before. Null while
 * nothing is drawn (Healthy).
 */
export function bakeWounds(tokenId: string, level: HealthDescription, size: number, art: WoundArt): RgbaImage | null {
  const open = WOUND_OPEN[level]
  const layers = WOUND_LAYERS.filter((layer) => open[layer] > 0 && art[layer].length > 0)
  if (layers.length === 0) return null
  const n = size * size
  // Premultiplied RGBA, 0..1.
  const out = new Float32Array(n * 4)
  // One for all pixels: making one for each takes most of the time.
  const sampled = new Float64Array(4)
  const R = size / 2
  for (const layer of layers) {
    const random = mulberry32(hash(tokenId + layer))
    const angle = random() * Math.PI * 2
    const source = art[layer][Math.floor(random() * art[layer].length)]
    const w = size * COPY_SIZE
    const copies = COPIES.map(([ox, oy]) => ({ x: (ox + (random() - 0.5) * 0.2) * size, y: (oy + (random() - 0.5) * 0.2) * size }))
    const grid = Array.from({ length: (NOISE_GRID + 1) ** 2 }, random)
    const texture = mipFor(source, w)
    const cos = Math.cos(-angle)
    const sin = Math.sin(-angle)
    const amount = open[layer]
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const cx = px + 0.5 - R
        const cy = py + 0.5 - R
        // A pixel short of the edge, where the Token's band covers it: made larger, the last one would show past the band.
        const inside = clamp01(R - 1 - Math.sqrt(cx * cx + cy * cy) + 0.5)
        if (inside === 0) continue
        const mask = clamp01((amount - valueNoise(grid, (px + 0.5) / size, (py + 0.5) / size)) / MASK_EDGE + 0.5)
        if (mask === 0) continue
        // Into the copies' turned frame.
        const rx = cx * cos - cy * sin
        const ry = cx * sin + cy * cos
        let r = 0, g = 0, b = 0, a = 0
        for (const copy of copies) {
          const u = (rx - copy.x) / w + 0.5
          const v = (ry - copy.y) / w + 0.5
          if (u < 0 || u >= 1 || v < 0 || v >= 1) continue
          sample(texture, u, v, sampled)
          const under = 1 - sampled[3]
          r = sampled[0] + r * under
          g = sampled[1] + g * under
          b = sampled[2] + b * under
          a = sampled[3] + a * under
        }
        const k = mask * inside
        if (a === 0 || k === 0) continue
        const i = (py * size + px) * 4
        const ta = a * k
        out[i] = r * k + out[i] * (1 - ta)
        out[i + 1] = g * k + out[i + 1] * (1 - ta)
        out[i + 2] = b * k + out[i + 2] * (1 - ta)
        out[i + 3] = ta + out[i + 3] * (1 - ta)
      }
    }
  }
  const data = new Uint8ClampedArray(n * 4)
  for (let i = 0; i < n * 4; i += 4) {
    const a = out[i + 3]
    if (a <= 0) continue
    data[i] = Math.round((out[i] / a) * 255)
    data[i + 1] = Math.round((out[i + 1] / a) * 255)
    data[i + 2] = Math.round((out[i + 2] / a) * 255)
    data[i + 3] = Math.round(a * 255)
  }
  return { width: size, height: size, data }
}

/** FNV-1a. */
function hash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x
}

/** Value noise over the Token on a NOISE_GRID × NOISE_GRID grid, smoothstep between the grid's corners. */
function valueNoise(grid: number[], u: number, v: number): number {
  const g = NOISE_GRID
  const fx = u * g
  const fy = v * g
  const ix = Math.min(g - 1, Math.floor(fx))
  const iy = Math.min(g - 1, Math.floor(fy))
  const sx = smoothstep(fx - ix)
  const sy = smoothstep(fy - iy)
  const at = iy * (g + 1) + ix
  const top = grid[at] * (1 - sx) + grid[at + 1] * sx
  const bottom = grid[at + g + 1] * (1 - sx) + grid[at + g + 2] * sx
  return top * (1 - sy) + bottom * sy
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t)
}

/** Premultiplied RGBA, 0..1, for sampling. */
interface Texture {
  width: number
  height: number
  data: Float32Array
}

/** Each art piece's halvings, so a copy drawn small is sampled from art about its own size. */
const mips = new WeakMap<RgbaImage, Texture[]>()

function mipFor(image: RgbaImage, across: number): Texture {
  let chain = mips.get(image)
  if (!chain) {
    chain = [premultiplied(image)]
    while (chain[chain.length - 1].width > 1 && chain[chain.length - 1].height > 1) chain.push(halve(chain[chain.length - 1]))
    mips.set(image, chain)
  }
  let pick = chain[0]
  for (const level of chain) if (level.width >= across) pick = level
  return pick
}

function premultiplied(image: RgbaImage): Texture {
  const data = new Float32Array(image.width * image.height * 4)
  for (let i = 0; i < data.length; i += 4) {
    const a = image.data[i + 3] / 255
    data[i] = (image.data[i] / 255) * a
    data[i + 1] = (image.data[i + 1] / 255) * a
    data[i + 2] = (image.data[i + 2] / 255) * a
    data[i + 3] = a
  }
  return { width: image.width, height: image.height, data }
}

function halve(t: Texture): Texture {
  const width = Math.max(1, t.width >> 1)
  const height = Math.max(1, t.height >> 1)
  const data = new Float32Array(width * height * 4)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      for (let c = 0; c < 4; c++) {
        const at = (dx: number, dy: number) => t.data[((Math.min(t.height - 1, y * 2 + dy) * t.width + Math.min(t.width - 1, x * 2 + dx)) * 4) + c]
        data[(y * width + x) * 4 + c] = (at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1)) / 4
      }
  return { width, height, data }
}

/** Bilinear, clamped at the edges, into `result`. */
function sample(t: Texture, u: number, v: number, result: Float64Array) {
  const fx = Math.max(0, Math.min(t.width - 1, u * t.width - 0.5))
  const fy = Math.max(0, Math.min(t.height - 1, v * t.height - 0.5))
  const x0 = Math.floor(fx)
  const y0 = Math.floor(fy)
  const x1 = Math.min(t.width - 1, x0 + 1)
  const y1 = Math.min(t.height - 1, y0 + 1)
  const tx = fx - x0
  const ty = fy - y0
  const { data } = t
  const a = (y0 * t.width + x0) * 4
  const b = (y0 * t.width + x1) * 4
  const c = (y1 * t.width + x0) * 4
  const d = (y1 * t.width + x1) * 4
  for (let i = 0; i < 4; i++) {
    const top = data[a + i] * (1 - tx) + data[b + i] * tx
    const bottom = data[c + i] * (1 - tx) + data[d + i] * tx
    result[i] = top * (1 - ty) + bottom * ty
  }
}

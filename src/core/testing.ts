// Test fixtures: tiny but valid-looking image headers and .dd2vtt files.

/** A PNG with the given size. Only the signature and IHDR are real; enough for header parsing. */
export function fakePng(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(33)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0)
  const view = new DataView(bytes.buffer)
  view.setUint32(8, 13)
  bytes.set([0x49, 0x48, 0x44, 0x52], 12) // IHDR
  view.setUint32(16, width)
  view.setUint32(20, height)
  bytes.set([8, 6, 0, 0, 0], 24)
  return bytes
}

/** A baseline JPEG with the given size: SOI, an APP0 segment, then SOF0. */
export function fakeJpeg(width: number, height: number): Uint8Array {
  const app0 = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 1, 1, 0, 0, 1, 0, 1, 0, 0]
  const sof0 = [0xff, 0xc0, 0x00, 0x11, 8, height >> 8, height & 0xff, width >> 8, width & 0xff, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]
  return new Uint8Array([0xff, 0xd8, ...app0, ...sof0, 0xff, 0xd9])
}

/** A WebP (VP8X) with the given size; `seed` changes one byte so different fakes are different images. */
export function fakeWebp(width: number, height: number, seed = 0): Uint8Array {
  const bytes = new Uint8Array(30)
  bytes.set([...'RIFF'].map((c) => c.charCodeAt(0)), 0)
  new DataView(bytes.buffer).setUint32(4, 22, true)
  bytes.set([...'WEBPVP8X'].map((c) => c.charCodeAt(0)), 8)
  bytes[20] = seed & 0xff
  const w = width - 1
  const h = height - 1
  bytes.set([w & 0xff, (w >> 8) & 0xff, (w >> 16) & 0xff, h & 0xff, (h >> 8) & 0xff, (h >> 16) & 0xff], 24)
  return bytes
}

export function fakeDd2vtt(opts: {
  width: number
  height: number
  pixelsPerGrid: number
  mapOrigin?: { x: number; y: number }
}): Uint8Array {
  const png = fakePng(opts.width, opts.height)
  const json = {
    format: 0.3,
    resolution: {
      map_origin: opts.mapOrigin ?? { x: 0, y: 0 },
      map_size: { x: opts.width / opts.pixelsPerGrid, y: opts.height / opts.pixelsPerGrid },
      pixels_per_grid: opts.pixelsPerGrid,
    },
    line_of_sight: [],
    portals: [],
    lights: [],
    image: Buffer.from(png).toString('base64'),
  }
  return new TextEncoder().encode(JSON.stringify(json))
}

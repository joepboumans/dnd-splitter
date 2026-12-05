export interface ImageInfo {
  mime: string
  width: number
  height: number
}

/** Whether `bytes` start like a WebP file, as prepared Token Images and Condition Icons must. */
export function isWebp(bytes: Uint8Array): boolean {
  return bytes.length > 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP'
}

/** Reads the type and pixel size from a PNG, JPEG or WebP header. */
export function readImageInfo(bytes: Uint8Array): ImageInfo {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { mime: 'image/png', width: view.getUint32(16), height: view.getUint32(20) }
  }
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    return { mime: 'image/jpeg', ...readJpegSize(bytes, view) }
  }
  if (bytes.length >= 30 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') {
    return { mime: 'image/webp', ...readWebpSize(bytes, view) }
  }
  throw new Error('Unsupported image: expected a PNG, JPG or WebP file')
}

function readJpegSize(bytes: Uint8Array, view: DataView): { width: number; height: number } {
  let i = 2
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) throw new Error('Corrupt JPEG')
    const marker = bytes[i + 1]
    if (marker === 0xff) {
      i += 1
      continue
    }
    const length = view.getUint16(i + 2)
    // SOF0..SOF15 except DHT (C4), JPG (C8) and DAC (CC) carry the frame size.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: view.getUint16(i + 5), width: view.getUint16(i + 7) }
    }
    i += 2 + length
  }
  throw new Error('Corrupt JPEG: no frame header found')
}

function readWebpSize(bytes: Uint8Array, view: DataView): { width: number; height: number } {
  const chunk = ascii(bytes, 12, 4)
  if (chunk === 'VP8X') {
    const w = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16))
    const h = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16))
    return { width: w, height: h }
  }
  if (chunk === 'VP8 ') {
    return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff }
  }
  if (chunk === 'VP8L') {
    const b = view.getUint32(21, true)
    return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 }
  }
  throw new Error('Unsupported WebP variant')
}

function ascii(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(start, start + length))
}

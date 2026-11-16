/** A content hash, so the same bytes always get the same id and different bytes a new one. */
export function contentId(prefix: string, bytes: Uint8Array): string {
  let h = 0x811c9dc5
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i]
    h = Math.imul(h, 0x01000193)
  }
  return `${prefix}-${(h >>> 0).toString(16)}-${bytes.length}`
}

/** A Map Piece image's id. */
export function mapImageId(bytes: Uint8Array): string {
  return contentId('map', bytes)
}

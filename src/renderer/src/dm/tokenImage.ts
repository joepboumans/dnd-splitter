import { centredSquare, fitWithin } from '../../../core/library'

/**
 * Shrinks an image to at most 512 px on its longest side and encodes it as WebP (ADR-0012). The DM Screen does
 * this because Chromium decodes every common image format and encodes WebP; the main process can do neither.
 */
export function prepareTokenImage(source: Uint8Array): Promise<Uint8Array> {
  return reencode(source, (bitmap) => {
    const { width, height } = fitWithin(bitmap.width, bitmap.height)
    return { sx: 0, sy: 0, sw: bitmap.width, sh: bitmap.height, width, height }
  })
}

/** Crops an uploaded Condition Icon to its centred square and shrinks it to 128 px WebP (ADR-0032), as a Token Image. */
export function prepareConditionIcon(source: Uint8Array): Promise<Uint8Array> {
  return reencode(source, (bitmap) => {
    const { sx, sy, side, size } = centredSquare(bitmap.width, bitmap.height)
    return { sx, sy, sw: side, sh: side, width: size, height: size }
  })
}

type Crop = { sx: number; sy: number; sw: number; sh: number; width: number; height: number }

async function reencode(source: Uint8Array, crop: (bitmap: ImageBitmap) => Crop): Promise<Uint8Array> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(new Blob([source as BlobPart]))
  } catch {
    throw new Error('Not an image this app can read')
  }
  try {
    const { sx, sy, sw, sh, width, height } = crop(bitmap)
    const canvas = new OffscreenCanvas(width, height)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Could not shrink the image')
    context.imageSmoothingQuality = 'high'
    context.drawImage(bitmap, sx, sy, sw, sh, 0, 0, width, height)
    const blob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.85 })
    if (blob.type !== 'image/webp') throw new Error('Could not encode the image as WebP')
    return new Uint8Array(await blob.arrayBuffer())
  } finally {
    bitmap.close()
  }
}

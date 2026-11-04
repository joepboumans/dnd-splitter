import { fitWithin } from '../../../core/library'

/**
 * Shrinks an image to at most 512 px on its longest side and encodes it as WebP (ADR-0012). The DM Screen does
 * this because Chromium decodes every common image format and encodes WebP; the main process can do neither.
 */
export async function prepareTokenImage(source: Uint8Array): Promise<Uint8Array> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(new Blob([source as BlobPart]))
  } catch {
    throw new Error('Not an image this app can read')
  }
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height)
    const canvas = new OffscreenCanvas(width, height)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Could not shrink the image')
    context.imageSmoothingQuality = 'high'
    context.drawImage(bitmap, 0, 0, width, height)
    const blob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.85 })
    if (blob.type !== 'image/webp') throw new Error('Could not encode the image as WebP')
    return new Uint8Array(await blob.arrayBuffer())
  } finally {
    bitmap.close()
  }
}

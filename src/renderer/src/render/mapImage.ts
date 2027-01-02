import { ImageSource, Texture } from 'pixi.js'
import type { MapPixels } from '../../../core/types'
import type { MapImage } from '../../../shared/api'

/** The longest side of the Map copy the Backdrop colour is sampled from: a few pixels per Square on big Maps. */
const PIXELS_SIZE = 512

/**
 * Decodes the Map image bytes from the main process into a texture. With mipmaps, or a Map much larger than the window is slow
 * to draw and shimmers as it moves; the nearest one, as two blended blur it. It stays in graphics memory until it is destroyed: Pixi
 * would drop it after a minute behind the picture of a `StillLayer`, and the next frame would wait for the whole Map again.
 */
export async function loadMapTexture(image: MapImage): Promise<Texture> {
  const bitmap = await createImageBitmap(new Blob([image.bytes as BlobPart], { type: image.mime }))
  const source = new ImageSource({ resource: bitmap, autoGenerateMipmaps: true, mipmapFilter: 'nearest' })
  source.autoGarbageCollect = false
  return new Texture({ source })
}

/**
 * A small copy of a decoded Map image, for the Session to sample the Backdrop colour from. Shrinking a large one keeps the window
 * busy for some 25 ms. Only `createImageBitmap` shrinks it to the same pixels as from its file: a canvas gives other colours.
 */
export async function readMapPixels(image: ImageBitmap): Promise<MapPixels> {
  const scale = Math.min(1, PIXELS_SIZE / Math.max(image.width, image.height))
  const width = Math.max(1, Math.round(image.width * scale))
  const height = Math.max(1, Math.round(image.height * scale))
  const bitmap = await createImageBitmap(image, { resizeWidth: width, resizeHeight: height, resizeQuality: 'high' })
  const context = new OffscreenCanvas(width, height).getContext('2d')!
  context.drawImage(bitmap, 0, 0)
  bitmap.close()
  return { width, height, rgba: new Uint8Array(context.getImageData(0, 0, width, height).data.buffer) }
}

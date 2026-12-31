import { ImageSource, Texture } from 'pixi.js'
import type { MapPixels } from '../../../core/types'
import type { MapImage } from '../../../shared/api'

/** The longest side of the Map copy the Backdrop colour is sampled from: a few pixels per Square on big Maps. */
const PIXELS_SIZE = 512

function blobOf(image: MapImage): Blob {
  return new Blob([image.bytes as BlobPart], { type: image.mime })
}

/**
 * Decodes the Map image bytes from the main process into a texture. With mipmaps, or a Map much larger than the window is slow
 * to draw and shimmers as it moves; the nearest one, as two blended blur it. It stays in graphics memory until it is destroyed: Pixi
 * would drop it after a minute behind the picture of a `StillLayer`, and the next frame would wait for the whole Map again.
 */
export async function loadMapTexture(image: MapImage): Promise<Texture> {
  const bitmap = await createImageBitmap(blobOf(image))
  const source = new ImageSource({ resource: bitmap, autoGenerateMipmaps: true, mipmapFilter: 'nearest' })
  source.autoGarbageCollect = false
  return new Texture({ source })
}

/** Decodes a small copy of the Map image, for the Session to sample the Backdrop colour from. */
export async function readMapPixels(image: MapImage): Promise<MapPixels> {
  const probe = await createImageBitmap(blobOf(image))
  const scale = Math.min(1, PIXELS_SIZE / Math.max(probe.width, probe.height))
  const width = Math.max(1, Math.round(probe.width * scale))
  const height = Math.max(1, Math.round(probe.height * scale))
  probe.close()
  const bitmap = await createImageBitmap(blobOf(image), { resizeWidth: width, resizeHeight: height, resizeQuality: 'high' })
  const context = new OffscreenCanvas(width, height).getContext('2d')!
  context.drawImage(bitmap, 0, 0)
  bitmap.close()
  return { width, height, rgba: new Uint8Array(context.getImageData(0, 0, width, height).data.buffer) }
}

import { Texture } from 'pixi.js'
import type { MapImage } from '../../../shared/api'

/** Decodes the Map image bytes from the main process into a texture. */
export async function loadMapTexture(image: MapImage): Promise<Texture> {
  const blob = new Blob([image.bytes as BlobPart], { type: image.mime })
  const bitmap = await createImageBitmap(blob)
  return Texture.from(bitmap)
}

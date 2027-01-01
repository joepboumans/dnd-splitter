import type { Renderer, Texture } from 'pixi.js'
import type { MapPieceImage } from '../../../core/types'
import type { MapImage } from '../../../shared/api'
import { api } from '../api'
import { loadMapTexture } from './mapImage'

/** A Map Piece image of the open Project, fetched from the main process (see `Session.mapImageBytes`). */
async function fetchMapImage({ imageId, mime }: MapPieceImage): Promise<MapImage> {
  const response = await api.mapImage(imageId)
  if (!response.ok) throw new Error(response.error)
  return { imageId, mime, bytes: response.bytes }
}

/**
 * The Map Piece images of a window. It has those of the Map that is drawn (`draw`) and those loaded ahead (`load`), and frees every
 * other one. One that is here or on its way is not asked for again, and one that could not be loaded is. They load before Pixi has
 * started too (#513).
 */
export class MapImages {
  /** Told after an image of the Map that is drawn came in. */
  onDrawnImage = () => {}
  private readonly requests = new Map<string, ImageRequest>()
  /** What `draw` and `load` were last asked for. */
  private drawnIds = new Set<string>()
  private loadedIds = new Set<string>()
  /** Who waits for `loaded`. */
  private waiting: { images: MapPieceImage[]; resolve: () => void }[] = []
  private renderer: Renderer | null = null

  /** Has the images of the Map that is drawn from now on. */
  draw(images: MapPieceImage[]) {
    this.drawnIds = idsOf(images)
    this.request(images)
  }

  /** Loads images without drawing them, so that a later `draw` has the whole Map at once. Keeps them until the next call. */
  load(images: MapPieceImage[]) {
    this.loadedIds = idsOf(images)
    this.request(images)
  }

  /** Whether `load` was last asked for just these. */
  lastLoaded(images: MapPieceImage[]): boolean {
    const ids = idsOf(images)
    return ids.size === this.loadedIds.size && [...ids].every((id) => this.loadedIds.has(id))
  }

  /** An image's texture, or null while it loads or when it was not asked for. */
  texture(imageId: string): Texture | null {
    return this.requests.get(imageId)?.texture ?? null
  }

  /** Whether any of these images is still on its way: not one that is here, can't be loaded, or was freed or never asked for. */
  loading(images: MapPieceImage[]): boolean {
    return images.some(({ imageId }) => {
      const request = this.requests.get(imageId)
      return !!request && !request.texture && !request.failed
    })
  }

  /** Resolves once none of these images is `loading`. */
  loaded(images: MapPieceImage[]): Promise<void> {
    return new Promise((resolve) => {
      this.waiting.push({ images, resolve })
      this.tellWaiting()
    })
  }

  /**
   * Puts every image in graphics memory as soon as it is here, and not in the first frame that draws it, which would take the longer for
   * it (#517).
   */
  uploadWith(renderer: Renderer) {
    this.renderer = renderer
    for (const { texture } of this.requests.values()) if (texture) renderer.texture.initSource(texture.source)
  }

  private request(images: MapPieceImage[]) {
    for (const image of images) {
      const known = this.requests.get(image.imageId)
      if (!known || known.failed) this.fetch(image)
    }
    for (const [imageId, { texture }] of this.requests) {
      if (this.drawnIds.has(imageId) || this.loadedIds.has(imageId)) continue
      if (texture) free(texture)
      this.requests.delete(imageId)
    }
    this.tellWaiting()
  }

  /**
   * Each request is its own: a fetch that returns after its request was dropped or replaced destroys what it loaded, so an image freed
   * while loading and wanted again is here only once.
   */
  private fetch(image: MapPieceImage) {
    const { imageId } = image
    const request: ImageRequest = { texture: null, failed: false }
    this.requests.set(imageId, request)
    fetchMapImage(image)
      .then(loadMapTexture)
      .then(
        (texture) => {
          if (this.requests.get(imageId) !== request) return free(texture)
          request.texture = texture
          this.renderer?.texture.initSource(texture.source)
          if (this.drawnIds.has(imageId)) this.onDrawnImage()
          this.tellWaiting()
        },
        () => {
          request.failed = true
          this.tellWaiting()
        },
      )
  }

  private tellWaiting() {
    const done = this.waiting.filter(({ images }) => !this.loading(images))
    this.waiting = this.waiting.filter((w) => !done.includes(w))
    for (const { resolve } of done) resolve()
  }
}

/** One request for a Map Piece image: its texture once loaded. */
interface ImageRequest {
  texture: Texture | null
  failed: boolean
}

const idsOf = (images: MapPieceImage[]) => new Set(images.map((i) => i.imageId))

/** Gives back an image's graphics memory, and that of the decoded image itself, for which the browser would take its time. */
function free(texture: Texture) {
  const image: ImageBitmap = texture.source.resource
  texture.destroy(true)
  image.close()
}

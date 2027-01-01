import { Container, Graphics, Sprite, type Renderer, type Texture } from 'pixi.js'
import type { MapInfo, MapPieceImage, MapPieceView } from '../../../core/types'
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
 * Draws the Map (ADR-0017): the Backdrop colour over the Map edge, for gaps no Map Piece covers, then each Map Piece
 * in order, the front one last, scaled and turned onto the Grid. Images load from the Project as they are needed and
 * the layer redraws itself once one arrives; an image no Map Piece shows any more is freed. `load` has images loaded without
 * drawing them, so that a later `draw` has the whole Map at once. Both can be called before Pixi has started, so that the images load
 * meanwhile (#513).
 */
export class MapPieceLayer {
  readonly view = new Container()
  private readonly gaps = new Graphics()
  private readonly sprites = new Container()
  private readonly textures = new Map<string, TextureEntry>()
  /** What `load` was last asked for. */
  private keptIds = new Set<string>()
  private last: { map: MapInfo | null; backdrop: string | null } = { map: null, backdrop: null }
  /** What was last drawn, so a model that changes nothing here (an Effect Marker dragged) does not rebuild it. */
  private drawnKey = ''
  /** Who waits for `loaded`. */
  private waiting: { images: MapPieceImage[]; resolve: () => void }[] = []
  private renderer: Renderer | null = null

  /** `onImage` is told after an image came in and the layer has drawn itself with it. */
  constructor(private readonly onImage: () => void = () => {}) {
    this.view.addChild(this.gaps, this.sprites)
  }

  draw(map: MapInfo | null, backdropColour: string | null, force = false) {
    this.last = { map, backdrop: backdropColour }
    const key = JSON.stringify(this.last)
    if (!force && key === this.drawnKey) return
    this.drawnKey = key
    this.gaps.clear()
    if (map && backdropColour) this.gaps.rect(map.x, map.y, map.width, map.height).fill(parseInt(backdropColour.slice(1), 16))
    for (const child of this.sprites.removeChildren()) child.destroy()
    for (const piece of map?.pieces ?? []) {
      const texture = this.texture(piece)
      if (texture) this.sprites.addChild(pieceSprite(piece, texture))
    }
    this.freeUnused()
  }

  /**
   * Loads images without drawing them, and keeps them next to those of the Map drawn until the next call: all others are freed. One
   * that is here already is not asked for again, and one that could not be loaded is.
   */
  load(images: MapPieceImage[]) {
    this.keptIds = new Set(images.map((i) => i.imageId))
    for (const image of images) this.texture(image)
    this.freeUnused()
  }

  /**
   * Puts every image in graphics memory as soon as it is here, and not in the first frame that draws it, which would take the longer for
   * it (#517).
   */
  uploadWith(renderer: Renderer) {
    this.renderer = renderer
    for (const { texture } of this.textures.values()) if (texture) renderer.texture.initSource(texture.source)
  }

  /** Whether any of these images is still on its way: not one that is here, can't be loaded, or was freed or never asked for. */
  loading(images: MapPieceImage[]): boolean {
    return images.some(({ imageId }) => {
      const entry = this.textures.get(imageId)
      return !!entry && !entry.texture && !entry.failed
    })
  }

  /** Resolves once none of these images is `loading`. */
  loaded(images: MapPieceImage[]): Promise<void> {
    return new Promise((resolve) => {
      this.waiting.push({ images, resolve })
      this.tellWaiting()
    })
  }

  /** Whether there is a Map and each of its Map Pieces has its image, so the next frame has the whole Map. */
  get complete(): boolean {
    const pieces = this.last.map?.pieces.length ?? 0
    return pieces > 0 && this.sprites.children.length === pieces
  }

  private tellWaiting() {
    const done = this.waiting.filter(({ images }) => !this.loading(images))
    this.waiting = this.waiting.filter((w) => !done.includes(w))
    for (const { resolve } of done) resolve()
  }

  /** The decoded image a Map Piece is drawn with, or null while it loads or when it was not asked for. */
  image(imageId: string): ImageBitmap | null {
    return this.textures.get(imageId)?.texture?.source.resource ?? null
  }

  destroy() {
    this.last = { map: null, backdrop: null }
    this.load([])
    this.view.destroy({ children: true })
  }

  /**
   * The image's texture, or null while it loads. Each request is its own entry: a fetch that returns after its entry
   * was freed or replaced destroys what it loaded, so an image freed while loading and wanted again loads only once
   * into the layer. An image that failed to load is tried again the next time it is drawn or asked for.
   */
  private texture(image: MapPieceImage): Texture | null {
    const { imageId } = image
    const known = this.textures.get(imageId)
    if (known && !known.failed) return known.texture
    const entry: TextureEntry = { texture: null, failed: false }
    this.textures.set(imageId, entry)
    fetchMapImage(image)
      .then(loadMapTexture)
      .then(
        (texture) => {
          if (this.textures.get(imageId) !== entry) return free(texture)
          entry.texture = texture
          this.renderer?.texture.initSource(texture.source)
          if (this.drawnIds().has(imageId)) {
            this.draw(this.last.map, this.last.backdrop, true)
            this.onImage()
          }
          this.tellWaiting()
        },
        () => {
          entry.failed = true
          this.tellWaiting()
        },
      )
    return null
  }

  private drawnIds(): Set<string> {
    return new Set(this.last.map?.pieces.map((p) => p.imageId))
  }

  /** Frees the images that are neither drawn nor asked for with `load`. */
  private freeUnused() {
    const drawn = this.drawnIds()
    for (const [imageId, entry] of this.textures) {
      if (drawn.has(imageId) || this.keptIds.has(imageId)) continue
      if (entry.texture) free(entry.texture)
      this.textures.delete(imageId)
    }
    this.tellWaiting()
  }
}

/** Gives back an image's graphics memory, and that of the decoded image itself, for which the browser would take its time. */
function free(texture: Texture) {
  const image: ImageBitmap = texture.source.resource
  texture.destroy(true)
  image.close()
}

/** One request for a Map Piece image: its texture once loaded. */
interface TextureEntry {
  texture: Texture | null
  failed: boolean
}

/** A Map Piece's image with its Calibration offset at its origin, scaled and turned about that point. */
function pieceSprite(piece: MapPieceView, texture: Texture): Sprite {
  const sprite = new Sprite(texture)
  sprite.pivot.set(piece.calibration.offsetX, piece.calibration.offsetY)
  sprite.position.set(piece.origin.x, piece.origin.y)
  sprite.scale.set(piece.scale)
  sprite.rotation = (piece.rotation * Math.PI) / 180
  return sprite
}

import { Container, Graphics, Sprite, type Texture } from 'pixi.js'
import type { MapInfo, MapPieceView } from '../../../core/types'
import type { MapImage } from '../../../shared/api'
import { api } from '../api'
import { loadMapTexture } from './mapImage'

/** A Map Piece image of the open Project, fetched from the main process (see `Session.mapImageBytes`). */
async function fetchMapImage(imageId: string, mime: string): Promise<MapImage> {
  const response = await api.mapImage(imageId)
  if (!response.ok) throw new Error(response.error)
  return { imageId, mime, bytes: response.bytes }
}

/**
 * Draws the Map (ADR-0017): the Backdrop colour over the Map edge, for gaps no Map Piece covers, then each Map Piece
 * in order, the front one last, scaled and turned onto the Grid. Images load from the Project as they are needed and
 * the layer redraws itself once one arrives; an image no Map Piece shows any more is freed. It can draw before Pixi has
 * started, so that the images load meanwhile (#513).
 */
export class MapPieceLayer {
  readonly view = new Container()
  private readonly gaps = new Graphics()
  private readonly sprites = new Container()
  private readonly textures = new Map<string, TextureEntry>()
  private last: { map: MapInfo | null; backdrop: string | null } = { map: null, backdrop: null }
  /** What was last drawn, so a model that changes nothing here (an Effect Marker dragged) does not rebuild it. */
  private drawnKey = ''
  /** Who waits for `loaded`. */
  private waiting: (() => void)[] = []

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
    this.freeUnused(new Set((map?.pieces ?? []).map((p) => p.imageId)))
    this.tellWaiting()
  }

  /** Whether there is a Map and each of its Map Pieces has its image, so the next frame has the whole Map. */
  get complete(): boolean {
    const pieces = this.last.map?.pieces.length ?? 0
    return pieces > 0 && this.sprites.children.length === pieces
  }

  /** Resolves once no image of the Map last drawn is still on its way: each Map Piece is drawn with its own, or can't be. At once without a Map. */
  loaded(): Promise<void> {
    return new Promise((resolve) => {
      this.waiting.push(resolve)
      this.tellWaiting()
    })
  }

  private tellWaiting() {
    if ([...this.textures.values()].every(({ texture, failed }) => texture || failed)) for (const resolve of this.waiting.splice(0)) resolve()
  }

  /** The decoded image a Map Piece is drawn with, or null while it loads or when no Map Piece shows it. */
  image(imageId: string): ImageBitmap | null {
    return this.textures.get(imageId)?.texture?.source.resource ?? null
  }

  destroy() {
    this.freeUnused(new Set())
    this.view.destroy({ children: true })
  }

  /**
   * The piece's texture, or null while it loads. Each request is its own entry: a fetch that returns after its entry
   * was freed or replaced destroys what it loaded, so an image freed while loading and wanted again loads only once
   * into the layer. An image that failed to load is tried again the next time it is drawn.
   */
  private texture(piece: MapPieceView): Texture | null {
    const known = this.textures.get(piece.imageId)
    if (known && !known.failed) return known.texture
    const entry: TextureEntry = { texture: null, failed: false }
    this.textures.set(piece.imageId, entry)
    fetchMapImage(piece.imageId, piece.mime)
      .then(loadMapTexture)
      .then(
        (texture) => {
          if (this.textures.get(piece.imageId) !== entry) return texture.destroy(true)
          entry.texture = texture
          this.draw(this.last.map, this.last.backdrop, true)
          this.onImage()
        },
        () => {
          entry.failed = true
          this.tellWaiting()
        },
      )
    return null
  }

  private freeUnused(used: Set<string>) {
    for (const [imageId, entry] of this.textures) {
      if (used.has(imageId)) continue
      entry.texture?.destroy(true)
      this.textures.delete(imageId)
    }
  }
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

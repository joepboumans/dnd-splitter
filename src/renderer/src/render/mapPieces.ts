import { Container, Graphics, Sprite, Texture } from 'pixi.js'
import type { MapInfo, MapPieceView } from '../../../core/types'
import type { MapImage } from '../../../shared/api'
import { api } from '../api'
import { loadMapTexture } from './mapImage'

/** A Map Piece image of the open Project, fetched from the main process (see `Session.mapImageBytes`). */
export async function fetchMapImage(imageId: string, mime: string): Promise<MapImage> {
  const response = await api.mapImage(imageId)
  if (!response.ok) throw new Error(response.error)
  return { imageId, mime, bytes: response.bytes }
}

/**
 * Draws the Map (ADR-0017): the Backdrop colour over the Map edge, for gaps no Map Piece covers, then each Map Piece
 * in order, the front one last, scaled and turned onto the Grid. Images load from the Project as they are needed and
 * the layer redraws itself once one arrives; an image no Map Piece shows any more is freed.
 */
export class MapPieceLayer {
  readonly view = new Container()
  private readonly gaps = new Graphics()
  private readonly sprites = new Container()
  private readonly textures = new Map<string, Texture | 'loading' | 'failed'>()
  private last: { map: MapInfo | null; backdrop: string | null } = { map: null, backdrop: null }
  /** What was last drawn, so a model that changes nothing here (an Effect Marker dragged) does not rebuild it. */
  private drawnKey = ''

  constructor() {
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
  }

  destroy() {
    this.freeUnused(new Set())
    this.view.destroy({ children: true })
  }

  private texture(piece: MapPieceView): Texture | null {
    const known = this.textures.get(piece.imageId)
    if (known instanceof Texture) return known
    if (known === 'loading' || known === 'failed') return null
    this.textures.set(piece.imageId, 'loading')
    fetchMapImage(piece.imageId, piece.mime)
      .then(loadMapTexture)
      .then(
        (texture) => {
          if (this.textures.get(piece.imageId) !== 'loading') return texture.destroy(true)
          this.textures.set(piece.imageId, texture)
          this.draw(this.last.map, this.last.backdrop, true)
        },
        () => this.textures.set(piece.imageId, 'failed'),
      )
    return null
  }

  private freeUnused(used: Set<string>) {
    for (const [imageId, texture] of this.textures) {
      if (used.has(imageId)) continue
      if (texture instanceof Texture) texture.destroy(true)
      this.textures.delete(imageId)
    }
  }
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

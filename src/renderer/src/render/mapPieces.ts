import { Container, Graphics, Sprite, type Texture } from 'pixi.js'
import type { MapInfo, MapPieceView } from '../../../core/types'
import type { MapImages } from './mapImages'

/**
 * Draws the Map (ADR-0017): the Backdrop colour over the Map edge, for gaps no Map Piece covers, then each Map Piece
 * in order, the front one last, scaled and turned onto the Grid. It draws itself again once an image comes in.
 */
export class MapPieceLayer {
  readonly view = new Container()
  private readonly gaps = new Graphics()
  private readonly sprites = new Container()
  private last: { map: MapInfo | null; backdrop: string | null } = { map: null, backdrop: null }
  /** What was last drawn, so a model that changes nothing here (an Effect Marker dragged) does not rebuild it. */
  private drawnKey = ''

  /** `onImage` is told after an image came in and the layer has drawn itself with it. */
  constructor(
    private readonly images: MapImages,
    onImage: () => void = () => {},
  ) {
    this.view.addChild(this.gaps, this.sprites)
    images.onDrawnImage = () => {
      this.drawLast()
      onImage()
    }
  }

  draw(map: MapInfo | null, backdropColour: string | null) {
    this.last = { map, backdrop: backdropColour }
    const key = JSON.stringify(this.last)
    if (key === this.drawnKey) return
    this.drawnKey = key
    this.drawLast()
  }

  private drawLast() {
    const { map, backdrop } = this.last
    const pieces = map?.pieces ?? []
    this.gaps.clear()
    if (map && backdrop) this.gaps.rect(map.x, map.y, map.width, map.height).fill(parseInt(backdrop.slice(1), 16))
    // Before `images.draw`, which frees the images of the Map before.
    for (const child of this.sprites.removeChildren()) child.destroy()
    this.images.draw(pieces)
    for (const piece of pieces) {
      const texture = this.images.texture(piece.imageId)
      if (texture) this.sprites.addChild(pieceSprite(piece, texture))
    }
  }

  /** Whether there is a Map and each of its Map Pieces has its image, so the next frame has the whole Map. */
  get complete(): boolean {
    const pieces = this.last.map?.pieces.length ?? 0
    return pieces > 0 && this.sprites.children.length === pieces
  }

  destroy() {
    this.last = { map: null, backdrop: null }
    this.images.draw([])
    this.view.destroy({ children: true })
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

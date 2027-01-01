import { UPDATE_PRIORITY, type Application } from 'pixi.js'
import type { MapPieceLayer } from './mapPieces'

/**
 * Resolves just after the first frame that has every Map Piece of the Map in it, for `api.mapDrawn` (#510). Never while there is no Map,
 * or an image of it can't be loaded.
 */
export function mapDrawn(app: Application, pieces: MapPieceLayer): Promise<void> {
  return new Promise((resolve) => {
    const look = () => {
      if (!pieces.complete) return
      app.ticker.remove(look)
      resolve()
    }
    // The Map is drawn at LOW, in the same tick as anything in it changed, so UTILITY comes just after it.
    app.ticker.add(look, undefined, UPDATE_PRIORITY.UTILITY)
  })
}

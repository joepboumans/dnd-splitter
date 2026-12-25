import { UPDATE_PRIORITY, type Application } from 'pixi.js'
import { api } from '../api'

declare global {
  interface Window {
    /** Resolves once the Map has been drawn again, with every change made so far; for the e2e tests' pixels (#455). */
    __mapDrawn?: () => Promise<void>
  }
}

/** Draws `app` no more often than the e2e tests ask, and lets them wait for a frame. */
export function paceFrames(app: Application): void {
  app.ticker.maxFPS = api.maxFps
  // Pixi draws at LOW, so UTILITY comes just after it.
  window.__mapDrawn = () => new Promise((resolve) => app.ticker.addOnce(() => resolve(), undefined, UPDATE_PRIORITY.UTILITY))
}

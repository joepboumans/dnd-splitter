import { UPDATE_PRIORITY, type Application } from 'pixi.js'
import { api } from '../api'
import type { FogLayer } from './fog'
import { keepFrame, type Frame } from './frameRate'
import { animates, sceneChanged, type StillLayer } from './stillLayer'

declare global {
  interface Window {
    /** Resolves once the Map shows every change made so far, drawn again if it had to be; for the e2e tests' pixels (#455). */
    __changesDrawn?: () => Promise<void>
  }
}

/** How often what drifts by itself (the mist of the Fog and of the placer, the Marker Textures) is drawn while nothing else changes: it is too slow to show the difference. */
const ANIMATION_FRAME_MS = 1000 / 30

/**
 * Draws `app` only when something changed: a full window of Map 60 times a second keeps a laptop's graphics busy while
 * nothing moves. Also no more often than the e2e tests ask, and lets them wait for a frame. Adds each frame to `frames`,
 * which keeps the last 30 seconds.
 */
export function paceFrames(app: Application, fog: FogLayer, under: StillLayer, frames?: Frame[]) {
  app.ticker.maxFPS = api.maxFps
  let stale = true
  // A canvas of another size, or one whose graphics were lost, is empty.
  app.renderer.on('resize', () => (stale = true))
  app.canvas.addEventListener('webglcontextrestored', () => (stale = true))
  /** When the Map was last drawn, or was due to be for what drifts. */
  let drawnAt = 0
  /** The last frame drew the Map: a drawing that takes long makes the next one late. */
  let drew = false
  // No frames come while the window is hidden, which is no stutter.
  document.addEventListener('visibilitychange', () => (drew = false))
  app.ticker.remove(app.render, app)
  const { render } = app
  // Pixi calls it too, at once when the window gets another size, and that picture needs the same steps.
  app.render = () => {
    const underChanged = fog.beforeDraw()
    under.beforeDraw(app, stale || underChanged)
    stale = false
    render.call(app)
  }
  app.ticker.add(
    () => {
      // Pixi moves `lastTime` on only after this.
      const now = app.ticker.lastTime + app.ticker.elapsedMS
      if (drew && frames) keepFrame(frames, { at: now, ms: app.ticker.elapsedMS })
      drew = false
      // A few ms early, or a frame that comes just too soon waits a whole one more.
      const animationDue = now - drawnAt > ANIMATION_FRAME_MS - 4 && (fog.drifting || animates(app.stage))
      if (!stale && !fog.changed && !animationDue && !sceneChanged(app.stage)) return
      // From when it was due, or it would be drawn more or less often than that, as the monitor's frames happen to come.
      drawnAt = animationDue && now - drawnAt < 2 * ANIMATION_FRAME_MS ? drawnAt + ANIMATION_FRAME_MS : now
      drew = true
      app.render()
    },
    undefined,
    UPDATE_PRIORITY.LOW,
  )
  // The Map is drawn at LOW, so UTILITY comes just after it.
  window.__changesDrawn = () => new Promise((resolve) => app.ticker.addOnce(() => resolve(), undefined, UPDATE_PRIORITY.UTILITY))
}

// The Player Screen: display-only. It draws the Player Screen model and has no input handlers at all.
import 'pixi.js/unsafe-eval'
import { Application, Container, Graphics, Sprite, type Texture } from 'pixi.js'
import type { PlayerScreenModel } from '../../../core/types'
import { api } from '../api'
import { FogLayer } from '../render/fog'
import { drawGrid } from '../render/grid'
import { loadMapTexture } from '../render/mapImage'
import { drawMarkers } from '../render/markers'

declare global {
  interface Window {
    /** Latest Player Screen model (null = black), read by the end-to-end smoke test. */
    __playerModel?: PlayerScreenModel | null
  }
}

async function start() {
  const stage = document.getElementById('stage')!
  const app = new Application()
  await app.init({
    resizeTo: stage,
    background: '#000000',
    antialias: true,
    preference: 'webgl',
    autoDensity: true,
    resolution: window.devicePixelRatio || 1,
  })
  stage.appendChild(app.canvas)

  const world = new Container()
  const mapSprite = new Sprite()
  const grid = new Graphics()
  const fog = new FogLayer(app.renderer, 'player')
  const markers = new Container()
  const clip = new Graphics()
  world.addChild(mapSprite, grid, fog.view, markers)
  world.mask = clip
  app.stage.addChild(world, clip)

  let model: PlayerScreenModel | null = null
  let texture: Texture | null = null
  let imageId: string | null = null
  let loadedSize = ''

  function layout() {
    if (!model) return
    const { viewport, display } = model
    // Fullscreen on the Player Display this is 1; as a normal window the Player Viewport is letterboxed to fit.
    const fit = Math.min(app.screen.width / display.widthPx, app.screen.height / display.heightPx)
    const r = viewport.mapRect
    world.pivot.set(r.x + r.width / 2, r.y + r.height / 2)
    world.position.set(app.screen.width / 2, app.screen.height / 2)
    world.rotation = (viewport.rotation * Math.PI) / 180
    world.scale.set(display.scale * fit)
    clip.clear()
    const w = display.widthPx * fit
    const h = display.heightPx * fit
    clip.rect((app.screen.width - w) / 2, (app.screen.height - h) / 2, w, h).fill(0xffffff)
  }

  function render() {
    window.__playerModel = model
    // Nothing Sent yet: the Player Screen stays black.
    world.visible = !!model
    if (!model) return
    const map = model.map
    mapSprite.visible = !!(map && texture && imageId === map.imageId)
    if (map) {
      const size = `${map.imageId}:${map.width}x${map.height}`
      if (size !== loadedSize) {
        loadedSize = size
        fog.reset()
        fog.setMapSize(map.width, map.height)
      }
      fog.update(model.areas)
      grid.visible = model.gridOverlay
      if (model.gridOverlay) drawGrid(grid, model.calibration, map.width, map.height, 0xffffff, 0.35)
    }
    fog.view.visible = !!map
    drawMarkers(markers, model.effectMarkers, model.calibration.pixelsPerSquare)
    layout()
  }

  api.onMapImage(async (image) => {
    const next = await loadMapTexture(image)
    texture?.destroy(true)
    texture = next
    imageId = image.imageId
    mapSprite.texture = next
    render()
  })
  api.onPlayerModel((next) => {
    model = next
    render()
  })
  app.ticker.add((ticker) => fog.tick(ticker.deltaMS))
  window.addEventListener('resize', () => layout())
  api.ready()
}

start()

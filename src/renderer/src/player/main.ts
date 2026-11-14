// The Player Screen: display-only. It draws the Player Screen model and has no input handlers at all.
import 'pixi.js/unsafe-eval'
import { Application, Container, Graphics, Sprite, type Texture } from 'pixi.js'
import { pixelsPerInch } from '../../../core/tableScale'
import type { PlayerScreenModel, Rect } from '../../../core/types'
import { api } from '../api'
import { anyRotation, grownExtent } from '../render/extent'
import { FogLayer } from '../render/fog'
import { drawGrid } from '../render/grid'
import { loadMapTexture } from '../render/mapImage'
import { drawMarkers } from '../render/markers'
import { TokenLayer } from '../render/tokens'
import { playerFit } from './layout'
import { TurnOrderStrip, type Box } from './strip'
import { MarkerFades, snapsOnReceive, ViewportTransition } from './transition'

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
  const tokens = new TokenLayer()
  const clip = new Graphics()
  // Drawing order (ADR-0010): Map, Tokens, Fog, Effect Markers.
  world.addChild(fog.backdrop, mapSprite, grid, tokens.view, fog.view, markers)
  world.mask = clip
  app.stage.addChild(world, clip)

  let model: PlayerScreenModel | null = null
  let texture: Texture | null = null
  let imageId: string | null = null
  let loadedSize = ''
  let extent: Rect | null = null
  // After a Send the Player Viewport eases to its new place (ADR 0006); Effect Markers fade as they come and go,
  // live (ADR 0008).
  const viewport = new ViewportTransition()
  const fades = new MarkerFades()
  const strip = new TurnOrderStrip()

  /** The Turn Order Strip on its edge of the Player Display, which is letterboxed when Windowed. */
  function drawStrip() {
    if (!model) return strip.draw(null, { left: 0, top: 0, width: 0, height: 0 }, 1, 1)
    const { display } = model
    const fit = playerFit(app.screen, display)
    const width = display.widthPx * fit
    const height = display.heightPx * fit
    const box: Box = { left: (app.screen.width - width) / 2, top: (app.screen.height - height) / 2, width, height }
    // Sized in inches at Table Scale, whatever the Player Zoom.
    strip.draw(model.combat, box, fit, pixelsPerInch(display))
  }

  function layout() {
    if (!model) return
    const { display } = model
    const fit = playerFit(app.screen, display)
    const pose = viewport.pose()
    world.pivot.set(pose.centre.x, pose.centre.y)
    world.position.set(app.screen.width / 2, app.screen.height / 2)
    world.rotation = (pose.rotation * Math.PI) / 180
    world.scale.set(display.scale * pose.zoom * fit)
    // Token Labels turn against the Map so players read them upright (ADR-0010).
    tokens.turnLabels(-world.rotation)
    clip.clear()
    const w = display.widthPx * fit
    const h = display.heightPx * fit
    clip.rect((app.screen.width - w) / 2, (app.screen.height - h) / 2, w, h).fill(0xffffff)
  }

  /** Rebuilds the Effect Markers, one child per marker so each can fade on its own. */
  function drawFadingMarkers() {
    for (const child of markers.removeChildren()) child.destroy({ children: true })
    for (const { marker } of fades.shown()) {
      const layer = new Container()
      drawMarkers(layer, [marker], model?.calibration.pixelsPerSquare ?? 0)
      markers.addChild(layer)
    }
    setMarkerAlphas()
  }

  function setMarkerAlphas() {
    fades.shown().forEach(({ alpha }, i) => (markers.children[i].alpha = alpha))
  }

  /** A new Player Screen model arrived (a Send or an Effect Marker change): start the transitions, or snap (see snapsOnReceive). */
  function receive(next: PlayerScreenModel | null) {
    const snap = snapsOnReceive(model, next)
    model = next
    if (!next) return
    const r = next.viewport.mapRect
    viewport.send({ centre: { x: r.x + r.width / 2, y: r.y + r.height / 2 }, rotation: next.viewport.rotation, zoom: next.viewport.zoom }, { snap })
    fades.update(next.effectMarkers, { snap })
  }

  function render() {
    window.__playerModel = model
    // Nothing Sent yet: the Player Screen stays black.
    world.visible = !!model
    drawStrip()
    if (!model) return
    const map = model.map
    mapSprite.visible = !!(map && texture && imageId === map.imageId)
    if (map) {
      const size = `${map.imageId}:${map.width}x${map.height}`
      if (size !== loadedSize) {
        loadedSize = size
        fog.reset()
        fog.setMapSize(map.width, map.height)
        extent = null
      }
      // Past the Map edge, enough to cover the Player Viewport at any rotation it may turn through.
      extent = grownExtent(extent, map, anyRotation(model.viewport.mapRect))
      fog.setExtent(extent)
      fog.setSquareSize(model.calibration.pixelsPerSquare)
      fog.update(model.areas)
      grid.visible = model.gridOverlay
      if (model.gridOverlay) drawGrid(grid, model.calibration, { x: 0, y: 0, width: map.width, height: map.height }, 0xffffff, 0.35)
      fog.setBackdrop(model.backdropColour, model.gridOverlay ? { calibration: model.calibration, colour: 0xffffff, alpha: 0.35 } : null)
    }
    fog.view.visible = !!map
    fog.backdrop.visible &&= !!map
    tokens.draw(map ? model.tokens : [], -world.rotation)
    drawFadingMarkers()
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
    receive(next)
    render()
  })
  app.ticker.add((ticker) => {
    fog.tick(ticker.deltaMS)
    if (viewport.running) {
      viewport.tick(ticker.deltaMS)
      layout()
    }
    if (fades.running) {
      const count = fades.shown().length
      fades.tick(ticker.deltaMS)
      // A marker finished fading out: drop it, else just update opacities.
      if (fades.shown().length !== count) drawFadingMarkers()
      else setMarkerAlphas()
    }
  })
  window.addEventListener('resize', () => {
    layout()
    drawStrip()
  })
  api.ready()
}

start()

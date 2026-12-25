// The Table View window: display-only. It draws the Table View window model and has no input handlers at all.
import 'pixi.js/unsafe-eval'
import { Application, Container, Graphics } from 'pixi.js'
import { CONDITION_ICON_SIZE } from '../../../core/conditions'
import { PING_MS } from '../../../core/ping'
import { pixelsPerInch } from '../../../core/tableScale'
import type { TableViewWindowModel, Point, Rect } from '../../../core/types'
import { currentTheme, mapColours } from '../../../shared/theme'
import { api } from '../api'
import { anyRotation, grownExtent } from '../render/extent'
import { FogLayer } from '../render/fog'
import { paceFrames } from '../render/frames'
import { drawGrid } from '../render/grid'
import { setMapColours } from '../render/mapColours'
import { mapFontsReady } from '../render/mapFonts'
import { MapPieceLayer } from '../render/mapPieces'
import { drawMarkers } from '../render/markers'
import { setMarkerTextures } from '../render/markerTextures'
import { PingLayer, type DrawnPing } from '../render/ping'
import { RulerLayer } from '../render/ruler'
import { TokenLayer } from '../render/tokens'
import { handoutLayer } from './handouts'
import { playerFit } from './layout'
import { TurnOrderStrip, type Box } from './strip'
import { MarkerFades, snapsOnReceive, TokenGlides, TableViewRectTransition } from './transition'

declare global {
  interface Window {
    /** Latest Table View window model (null = black), read by the end-to-end smoke test. */
    __playerModel?: TableViewWindowModel | null
    /** Where each Token is drawn right now, by id, as it travels its Path (ADR-0026); read by end-to-end tests. */
    __playerTokenCentres?: Record<string, Point>
    /** Whether what was Sent is in place: nothing eases, fades or travels any more; read by end-to-end tests. */
    __playerSettled?: () => boolean
    /** The ids of the Pings drawn in the last frame; read by end-to-end tests. */
    __playerPingsDrawn?: string[]
  }
}

async function start() {
  setMapColours(mapColours(currentTheme(api.initialAppearance)))
  const stage = document.getElementById('stage')!
  const app = new Application()
  const fonts = mapFontsReady()
  await app.init({
    resizeTo: stage,
    background: '#000000',
    antialias: true,
    preference: 'webgl',
    autoDensity: true,
    resolution: window.devicePixelRatio || 1,
  })
  paceFrames(app)
  await fonts
  stage.appendChild(app.canvas)

  const world = new Container()
  const pieces = new MapPieceLayer()
  const grid = new Graphics()
  const fog = new FogLayer(app.renderer, 'player')
  const markers = new Container()
  const tokens = new TokenLayer()
  window.__tokenLayer = tokens
  const ruler = new RulerLayer()
  const pings = new PingLayer()
  const clip = new Graphics()
  // Drawing order (ADR-0010): Map (its Map Pieces, ADR-0017), Tokens, Fog, Effect Markers less the parts of Tokens
  // clear of Fog. So the Fog hides Tokens, markers show over it as ever, and a Token players see is above a marker.
  // The Ruler and Pings go on top: the Ruler shows over Fog, and players only get the Pings on what they can see.
  const tokensClearOfFog = fog.clearOf(tokens.shapes)
  markers.setMask({ mask: tokensClearOfFog, inverse: true })
  world.addChild(fog.backdrop, pieces.view, grid, tokens.view, fog.view, markers, tokensClearOfFog, ruler.view, pings.view)
  world.mask = clip
  app.stage.addChild(world, clip)

  let model: TableViewWindowModel | null = null
  let extent: Rect | null = null
  let animations = true
  /** What `drawMarkers` last returned: an Effect Marker is growing in, or its upload being read (#285, #286). */
  let markersUnsettled = false
  // After a Send the Table View rectangle eases to its new place (ADR 0006); Effect Markers fade as they come and go,
  // live (ADR 0008).
  const tableViewRect = new TableViewRectTransition()
  const fades = new MarkerFades()
  // Tokens whose Send carries a Path travel along it (ADR-0026).
  const glides = new TokenGlides()
  const strip = new TurnOrderStrip()
  const handouts = handoutLayer()

  /** The Turn Order Strip on its edge of the Table Display, which is letterboxed when Windowed. */
  function drawStrip() {
    if (!model) return strip.draw(null, { left: 0, top: 0, width: 0, height: 0 }, 1, 1)
    const { display } = model
    const fit = playerFit(app.screen, display)
    const width = display.widthPx * fit
    const height = display.heightPx * fit
    const box: Box = { left: (app.screen.width - width) / 2, top: (app.screen.height - height) / 2, width, height }
    // Sized in inches at Table Scale, whatever the Table Zoom.
    strip.draw(model.combat, box, fit, pixelsPerInch(display))
  }

  function layout() {
    if (!model) return
    const { display } = model
    const fit = playerFit(app.screen, display)
    const pose = tableViewRect.pose()
    world.pivot.set(pose.centre.x, pose.centre.y)
    world.position.set(app.screen.width / 2, app.screen.height / 2)
    world.rotation = (pose.rotation * Math.PI) / 180
    world.scale.set(display.scale * pose.zoom * fit)
    // Token Labels turn against the Map so players read them upright (ADR-0010).
    tokens.turnLabels(-world.rotation)
    pings.turnLabels(-world.rotation)
    // Condition Icons keep at least 18 px on screen at the new zoom (#193).
    tokens.zoomed()
    clip.clear()
    const w = display.widthPx * fit
    const h = display.heightPx * fit
    clip.rect((app.screen.width - w) / 2, (app.screen.height - h) / 2, w, h).fill(0xffffff)
    handouts.layout(world, { left: (app.screen.width - w) / 2, top: (app.screen.height - h) / 2, width: w, height: h })
  }

  /** Rebuilds the Effect Markers, one child per marker so each can fade on its own. */
  function drawFadingMarkers() {
    for (const child of markers.removeChildren()) child.destroy({ children: true })
    markersUnsettled = false
    if (model) setMarkerTextures(model.markerTextures)
    for (const { marker } of fades.shown()) {
      const layer = new Container()
      if (drawMarkers(layer, [marker], model?.calibration.pixelsPerSquare ?? 0, { animations })) markersUnsettled = true
      markers.addChild(layer)
    }
    setMarkerAlphas()
  }

  function setMarkerAlphas() {
    fades.shown().forEach(({ alpha }, i) => (markers.children[i].alpha = alpha))
  }

  /** A new Table View window model arrived (a Send or an Effect Marker change): start the transitions, or snap (see snapsOnReceive). */
  function receive(next: TableViewWindowModel | null) {
    const snap = snapsOnReceive(model, next)
    model = next
    if (!next) return
    const r = next.tableViewRect.mapRect
    tableViewRect.send({ centre: { x: r.x + r.width / 2, y: r.y + r.height / 2 }, rotation: next.tableViewRect.rotation, zoom: next.tableViewRect.zoom }, { snap })
    fades.update(next.effectMarkers, { snap })
    glides.update(next.tokens, next.calibration.pixelsPerSquare, { snap })
  }

  /** Where each Token is drawn now: on its way along its Path, or where it was Sent. */
  function tokenCentres(): Map<string, Point> {
    const centres = new Map((model?.tokens ?? []).map((t) => [t.id, glides.centre(t.id) ?? t.centre]))
    window.__playerTokenCentres = Object.fromEntries(centres)
    return centres
  }

  /** Draws the Pings at the clock time, each on its Token where it is drawn now (as it travels its Path) or its point. */
  function drawPings(centres: Map<string, Point>) {
    const now = Date.now()
    const sized = new Map((model?.tokens ?? []).map((t) => [t.id, t.diameterPx / 2]))
    const shown = (model?.map ? model.pings : []).flatMap((p): DrawnPing[] => {
      if ('point' in p.target) return [{ id: p.id, centre: p.target.point, radius: model!.calibration.pixelsPerSquare / 2, startedAt: p.startedAt }]
      const centre = centres.get(p.target.tokenId)
      return centre ? [{ id: p.id, centre, radius: sized.get(p.target.tokenId)!, startedAt: p.startedAt }] : []
    })
    pings.draw(shown, now)
    window.__playerPingsDrawn = shown.filter((p) => now - p.startedAt < PING_MS).map((p) => p.id)
  }

  function render() {
    window.__playerModel = model
    // Nothing Sent yet: the Table View window stays black.
    world.visible = !!model
    drawStrip()
    handouts.draw(model?.map ? model.handouts : [])
    if (!model) return
    const map = model.map
    // Gaps inside the Map edge that no Map Piece covers show the Backdrop colour (ADR-0017).
    pieces.draw(map, model.backdropColour)
    if (map) {
      if (fog.showMap(map)) extent = null
      // Past the Map edge, enough to cover the Table View rectangle at any rotation it may turn through.
      extent = grownExtent(extent, map, anyRotation(model.tableViewRect.mapRect))
      fog.setExtent(extent)
      fog.setSquareSize(model.calibration.pixelsPerSquare)
      fog.update(model.areas)
      fog.setClearings(model.clearings)
      fog.setFogEdge(model.fogEdge)
      grid.visible = model.gridOverlay
      if (model.gridOverlay) drawGrid(grid, model.calibration, map, 0xffffff, 0.35)
      fog.setBackdrop(model.backdropColour, model.gridOverlay ? { calibration: model.calibration, colour: 0xffffff, alpha: 0.35 } : null)
    }
    fog.view.visible = !!map
    fog.backdrop.visible &&= !!map
    const centres = tokenCentres()
    tokens.draw(map ? model.tokens.map((t) => ({ ...t, centre: centres.get(t.id)! })) : [], -world.rotation, {
      square: model.calibration.pixelsPerSquare,
      size: model.display.conditionIconSize ?? CONDITION_ICON_SIZE.default,
    })
    drawFadingMarkers()
    ruler.draw(map ? model.ruler : null, model.calibration.pixelsPerSquare)
    drawPings(centres)
    layout()
  }

  window.__playerSettled = () => !(tableViewRect.running || fades.running || glides.running || fog.fading)
  api.onPlayerModel((next, animate) => {
    animations = animate
    receive(next)
    render()
  })
  // Only the colours change: what moves or fades goes on.
  api.onTheme((theme) => {
    if (setMapColours(mapColours(theme))) render()
  })
  app.ticker.add((ticker) => {
    tokens.tick(ticker.deltaMS)
    if (tableViewRect.running) {
      tableViewRect.tick(ticker.deltaMS)
      layout()
    }
    if (glides.running) {
      glides.tick(ticker.deltaMS)
      tokens.moveTo(tokenCentres())
    }
    // One more frame after the last Ping ends clears it away.
    if (pings.running(Date.now()) || window.__playerPingsDrawn?.length) drawPings(tokenCentres())
    const count = fades.shown().length
    const fading = fades.running
    if (fading) fades.tick(ticker.deltaMS)
    // A marker is unsettled, or finished fading out: draw them again, else just update opacities.
    if (markersUnsettled || fades.shown().length !== count) drawFadingMarkers()
    else if (fading) setMarkerAlphas()
    fog.tick(ticker.deltaMS)
  })
  window.addEventListener('resize', () => {
    layout()
    drawStrip()
  })
  api.ready()
}

start()

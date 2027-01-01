// The Table View window: display-only. It draws the Table View window model and has no input handlers at all.
import 'pixi.js/unsafe-eval'
import { Application, Container, Graphics } from 'pixi.js'
import { CONDITION_ICON_SIZE } from '../../../core/conditions'
import { PING_MS, pointClearOfFog } from '../../../core/ping'
import { pixelsPerInch } from '../../../core/tableScale'
import { bareOfFogPastMapEdge, circleClearOfFog, type ClearGround, type RevealedArea } from '../../../core/tokens'
import type { MapPieceImage, PlayerTokenView, TableViewWindowModel, Point, Rect } from '../../../core/types'
import { currentTheme, mapColours } from '../../../shared/theme'
import { api } from '../api'
import { anyRotation, grownExtent } from '../render/extent'
import { FogLayer } from '../render/fog'
import { paceFrames } from '../render/frames'
import { drawGrid } from '../render/grid'
import { setMapColours } from '../render/mapColours'
import { StillLayer } from '../render/stillLayer'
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
import { MarkerFades, snapsOnReceive, TokenGlides, TableViewRectTransition, whileMapLoads } from './transition'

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

/** How long players wait for a Map's images at most. After it the Map is shown without the ones that did not come, with the Backdrop there. */
const IMAGES_LIMIT_MS = 5000
/** How long this waits before it loads the images of a Map the DM opened. The DM View loads the same ones at that moment, and would show them later for it. */
const LOAD_AHEAD_AFTER_MS = 300

const imagesOf = (model: TableViewWindowModel | null): MapPieceImage[] => model?.map?.pieces ?? []
const sameImages = (a: MapPieceImage[], b: MapPieceImage[]) => a.map((i) => i.imageId).join() === b.map((i) => i.imageId).join()

/** Resolves with `done`, or after `ms` without it. */
function atMost(ms: number, done: Promise<void>): Promise<void> {
  return new Promise((resolve) => {
    const limit = setTimeout(resolve, ms)
    void done.then(() => (clearTimeout(limit), resolve()))
  })
}

async function start() {
  setMapColours(mapColours(currentTheme(api.initialAppearance)))
  const stage = document.getElementById('stage')!
  const app = new Application()
  const pieces = new MapPieceLayer()

  /** What main sent last, with its number. Until the scene is there only the Map's images are loaded for it (#513). */
  let latest: { model: TableViewWindowModel | null; number: number } | null = null
  let take = () => {
    // Players see black already: then a Map that is Sent is the open one, whose images `loadAhead` sees to.
    if (!visible) load(imagesOf(latest!.model))
  }
  let recolour = () => {}
  let sceneMade = () => {}
  const scene = new Promise<void>((done) => (sceneMade = done))
  let animations = true
  /** Whether players see the window. Until they do nothing moves or fades, so that they first see what was Sent last in its place (#514). */
  let visible = false
  let telling = false
  /** The images players wait for before the Map Sent last replaces the one on the table (#516): those it has and that one has not. */
  let awaited: MapPieceImage[] = []
  /** Those of the Map the DM has open (#517). */
  let ahead: MapPieceImage[] = []
  let aheadTimer: ReturnType<typeof setTimeout> | undefined
  /** What `pieces` was last asked to load. */
  let asked: MapPieceImage[] | null = null

  function load(images: MapPieceImage[]) {
    asked = images
    pieces.load(images)
  }

  /** Loads the open Map's images in a moment, and frees what neither it nor the Map on the table uses. What players wait for goes first. */
  function loadAhead() {
    const due = () => visible && !awaited.length && asked !== ahead
    if (aheadTimer || !due()) return
    aheadTimer = setTimeout(() => {
      aheadTimer = undefined
      if (due()) load(ahead)
    }, LOAD_AHEAD_AFTER_MS)
  }

  /** Resolves once the images of the Map Sent last are here or can't be loaded, also when another one is Sent meanwhile. */
  async function imagesLoaded(): Promise<void> {
    while (pieces.loading(imagesOf(latest!.model))) await pieces.loaded(imagesOf(latest!.model))
  }

  /** Has the window appear once the latest model is drawn whole. An invisible window gets a frame a second, so this waits for none. */
  async function appear(): Promise<void> {
    if (visible || telling) return
    telling = true
    // Black needs no drawing.
    if (latest!.model) {
      await scene
      // Main has shown the window by itself when they take this long: then it tells here that players see it.
      await atMost(IMAGES_LIMIT_MS, imagesLoaded())
      // Draws at once all there is, at the window's own size.
      app.resize()
    }
    const { number } = latest!
    visible = await api.playerModelDrawn(number)
    telling = false
    loadAhead()
    if (number !== latest!.number) return appear()
  }

  api.onPlayerModel((model, animate, number) => {
    animations = animate
    latest = { model, number }
    take()
    void appear()
  })
  api.onLoadAhead((images) => {
    if (sameImages(images, ahead)) return
    ahead = images
    clearTimeout(aheadTimer)
    aheadTimer = undefined
    loadAhead()
  })
  // Only the colours change: what moves or fades goes on.
  api.onTheme((theme) => {
    if (setMapColours(mapColours(theme))) recolour()
  })
  api.ready()

  const fonts = mapFontsReady()
  await app.init({
    resizeTo: stage,
    background: '#000000',
    antialias: true,
    preference: 'webgl',
    autoDensity: true,
    resolution: window.devicePixelRatio || 1,
  })
  await fonts
  stage.appendChild(app.canvas)
  pieces.uploadWith(app.renderer)

  const world = new Container()
  const grid = new Graphics()
  const fog = new FogLayer(app.renderer, 'player')
  const markers = new Container()
  const tokens = new TokenLayer()
  const under = new StillLayer(tokens.view)
  paceFrames(app, fog, under)
  window.__tokenLayer = tokens
  const ruler = new RulerLayer()
  const pings = new PingLayer()
  const clip = new Graphics()
  // Drawing order (ADR-0010): Map (its Map Pieces, ADR-0017), Tokens, Fog, Effect Markers less the parts of Tokens
  // clear of Fog. So the Fog hides Tokens, markers show over it as ever, and a Token players see is above a marker.
  // The Ruler and Pings go on top: the Ruler shows over Fog, and players only get the Pings on what they can see.
  const tokensClearOfFog = fog.clearOf(tokens.shapes, markers)
  under.content.addChild(fog.backdrop, pieces.view, grid, tokens.view)
  world.addChild(under.view, fog.view, markers, tokensClearOfFog, ruler.view, pings.view)
  app.stage.addChild(world, clip)

  let model: TableViewWindowModel | null = null
  let extent: Rect | null = null
  /** What the model's Fog leaves clear, and its Inverse Areas, revealed or hidden. */
  let ground: ClearGround = { revealedAreas: [], clearings: [] }
  let inverseAreas: RevealedArea[] = []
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
  // What the Strip and the Tokens were last drawn from, so a model that changes neither (an Effect Marker dragged) draws
  // them no more (#461). Whatever else their drawing depends on belongs in the key; a new Theme empties both.
  let drawnStrip = ''
  let drawnTokens = ''

  /** The Turn Order Strip on its edge of the Table Display, which is letterboxed when Windowed. */
  function drawStrip() {
    const drawing = stripDrawing()
    const key = JSON.stringify(drawing)
    if (key === drawnStrip) return
    drawnStrip = key
    strip.draw(...drawing)
  }

  function stripDrawing(): Parameters<TurnOrderStrip['draw']> {
    if (!model) return [null, { left: 0, top: 0, width: 0, height: 0 }, 1, 1, 1]
    const { display } = model
    const fit = playerFit(app.screen, display)
    const width = display.widthPx * fit
    const height = display.heightPx * fit
    const box: Box = { left: (app.screen.width - width) / 2, top: (app.screen.height - height) / 2, width, height }
    // Sized in inches at Table Scale, whatever the Table Zoom.
    return [model.combat, box, fit, pixelsPerInch(display), window.devicePixelRatio]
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
    // Only a letterboxed window has anything to cut off, and a mask as large as the window costs a laptop much. With display
    // scaling the window can be a pixel off the shape of the Table Display.
    const letterbox = Math.max(app.screen.width - w, app.screen.height - h)
    clip.visible = letterbox > 2 / app.renderer.resolution
    world.mask = clip.visible ? clip : null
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
    const snap = !visible || snapsOnReceive(model, next)
    model = next
    if (!next) return
    const shapesOf = (areas: TableViewWindowModel['areas']) => areas.map((a) => ({ inverse: a.inverse, shapes: a.polygons.map((points) => ({ points })) }))
    ground = { revealedAreas: shapesOf(next.areas.filter((a) => !a.fogged)), clearings: next.clearings }
    inverseAreas = shapesOf(next.areas.filter((a) => a.inverse))
    const r = next.tableViewRect.mapRect
    tableViewRect.send({ centre: { x: r.x + r.width / 2, y: r.y + r.height / 2 }, rotation: next.tableViewRect.rotation, zoom: next.tableViewRect.zoom }, { snap })
    fades.update(next.effectMarkers, { snap })
    glides.update(next.tokens, next.calibration.pixelsPerSquare, { snap, passing: next.passingTokens })
  }

  /** Where each Token is drawn now: on its way along its Path, or where it was Sent. A passing one only while on its way. */
  function tokenCentres(): Map<string, Point> {
    const passing = (model?.passingTokens ?? []).flatMap((t): [string, Point][] => {
      const centre = glides.centre(t.id)
      return centre ? [[t.id, centre]] : []
    })
    const centres = new Map([...(model?.tokens ?? []).map((t): [string, Point] => [t.id, glides.centre(t.id) ?? t.centre]), ...passing])
    window.__playerTokenCentres = Object.fromEntries(centres)
    return centres
  }

  /** Whether players would see a Token resting at `centre`: a Token on its Path can be under Fog there (#245). */
  function clearOfFog(t: { diameterPx: number }, centre: Point): boolean {
    return circleClearOfFog(centre, t.diameterPx, ground)
  }

  function drawTokens(centres: Map<string, Point>) {
    if (!model) return
    const drawn = model.map ? [...model.tokens, ...model.passingTokens].filter((t) => centres.has(t.id)) : []
    const iconSize = { square: model.calibration.pixelsPerSquare, size: model.display.conditionIconSize ?? CONDITION_ICON_SIZE.default }
    // All but where they are, which way up (`layout` turns them) and what the Fog conceals: `moveTo` sees to the first and last.
    // The scale is in it since `zoomed` lets icons be up to 2% off their size: the next model draws them exactly.
    const key = JSON.stringify([drawn.map((t) => ({ ...t, centre: null })), iconSize, world.scale.x])
    if (key === drawnTokens) return tokens.moveTo(centres)
    drawnTokens = key
    tokens.draw(drawn.map((t: PlayerTokenView) => ({ ...t, centre: centres.get(t.id)! })), -world.rotation, iconSize)
  }

  // Past the Map edge there is no Fog to cover a Token travelling under it, unless an Inverse Area puts it there: so one
  // that sticks out where there is none, its marks included, is not drawn while the Fog covers the rest of it.
  tokens.concealed = (t, bounds) => !!model?.map && bareOfFogPastMapEdge(bounds, model.map, inverseAreas) && !clearOfFog(t, t.centre)

  /**
   * Draws the Pings at the clock time, each on its Token where it is drawn now (as it travels its Path) or its point. They
   * go over the Fog, so one on a Token still under Fog waits until the Token comes out.
   */
  function drawPings(centres: Map<string, Point>) {
    const now = Date.now()
    const byId = new Map((model?.tokens ?? []).map((t) => [t.id, t]))
    const shown = (model?.map ? model.pings : []).flatMap((p): DrawnPing[] => {
      if ('point' in p.target) {
        // While a Map Piece loads, a point can still be under the Fog it will be clear of.
        return pointClearOfFog(p.target.point, ground) ? [{ id: p.id, centre: p.target.point, radius: model!.calibration.pixelsPerSquare / 2, startedAt: p.startedAt }] : []
      }
      const centre = centres.get(p.target.tokenId)
      const token = byId.get(p.target.tokenId)
      return centre && token && clearOfFog(token, centre) ? [{ id: p.id, centre, radius: token.diameterPx / 2, startedAt: p.startedAt }] : []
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
    const map = model?.map ?? null
    // Gaps inside the Map edge that no Map Piece covers show the Backdrop colour (ADR-0017).
    pieces.draw(map, model?.backdropColour ?? null)
    if (!model) return
    if (map) {
      if (fog.showMap(map)) extent = null
      // Past the Map edge, enough to cover the Table View rectangle at any rotation it may turn through.
      extent = grownExtent(extent, map, anyRotation(model.tableViewRect.mapRect))
      fog.setExtent(extent)
      fog.setSquareSize(model.calibration.pixelsPerSquare)
      fog.update(model.areas, { snap: !visible })
      fog.setClearings(model.clearings)
      fog.setFogEdge(model.fogEdge)
      grid.visible = model.gridOverlay
      if (model.gridOverlay) drawGrid(grid, model.calibration, map, 0xffffff, 0.35)
      fog.setBackdrop(model.backdropColour, model.gridOverlay ? { calibration: model.calibration, colour: 0xffffff, alpha: 0.35 } : null)
    }
    fog.view.visible = !!map
    fog.backdrop.visible &&= !!map
    const centres = tokenCentres()
    drawTokens(centres)
    drawFadingMarkers()
    ruler.draw(map ? model.ruler : null, model.calibration.pixelsPerSquare)
    drawPings(centres)
    layout()
  }

  // Players keep the picture they have until those are here, but for what goes on live (#516). Before they see the window there is none to keep.
  take = () => {
    const shown = new Set(imagesOf(model).map((i) => i.imageId))
    const missing = visible ? imagesOf(latest!.model).filter((i) => !shown.has(i.imageId)) : []
    if (!sameImages(missing, awaited)) {
      awaited = missing
      load(missing)
      void atMost(IMAGES_LIMIT_MS, pieces.loaded(missing)).then(() => missing === awaited && showSent())
    }
    if (!pieces.loading(awaited)) showSent()
    else if (model) show(whileMapLoads(model, latest!.model!))
  }

  /** Shows all of what was Sent last, in the next frame. */
  function showSent() {
    awaited = []
    show(latest!.model)
    loadAhead()
  }

  function show(next: TableViewWindowModel | null) {
    receive(next)
    render()
  }

  window.__playerSettled = () => !(awaited.length || tableViewRect.running || fades.running || glides.running || fog.fading)
  recolour = () => {
    drawnStrip = drawnTokens = ''
    render()
  }
  app.ticker.add((ticker) => {
    tokens.turnRings(ticker.deltaMS)
    tokens.sharpenAtRest(ticker.deltaMS)
    if (tableViewRect.running) {
      tableViewRect.tick(ticker.deltaMS)
      layout()
    }
    const travelling = glides.running
    if (travelling) {
      const drawn = tokenCentres().size
      glides.tick(ticker.deltaMS)
      const centres = tokenCentres()
      // A passing Token that arrived under Fog is no longer drawn.
      if (centres.size !== drawn) drawTokens(centres)
      else tokens.moveTo(centres)
    }
    // One more frame after the last Ping ends clears it away. One on a Token travelling under Fog may show any frame now.
    if (travelling || pings.running(Date.now()) || window.__playerPingsDrawn?.length) drawPings(tokenCentres())
    const count = fades.shown().length
    const fading = fades.running
    if (fading) fades.tick(ticker.deltaMS)
    // A marker is unsettled, or finished fading out: draw them again, else just update opacities.
    if (markersUnsettled || fades.shown().length !== count) drawFadingMarkers()
    else if (fading) setMarkerAlphas()
    fog.tick(ticker.deltaMS)
  })
  // In the frame the window gets another size, before Pixi draws at it.
  app.renderer.on('resize', () => {
    layout()
    drawStrip()
    // What is revealed is drawn at the pixels of the window.
    fog.tick(0)
  })
  if (latest) take()
  sceneMade()
}

start()

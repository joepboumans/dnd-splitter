// The Player Screen: display-only. It draws the Player Screen model and has no input handlers at all.
import 'pixi.js/unsafe-eval'
import { Application, Container, Graphics } from 'pixi.js'
import { CONDITION_ICON_SIZE } from '../../../core/conditions'
import { PING_MS } from '../../../core/ping'
import { pixelsPerInch } from '../../../core/tableScale'
import type { HandoutView, PlayerScreenModel, Point, Rect } from '../../../core/types'
import { api } from '../api'
import { anyRotation, grownExtent } from '../render/extent'
import { FogLayer } from '../render/fog'
import { sanitizeHandoutHtml } from '../render/handoutHtml'
import { drawGrid } from '../render/grid'
import { MapPieceLayer } from '../render/mapPieces'
import { drawMarkers } from '../render/markers'
import { PingLayer, type DrawnPing } from '../render/ping'
import { TokenLayer } from '../render/tokens'
import { CARD_BASE, CARD_CSS, cardElement, placeCard } from '../render/noteCard'
import { playerFit } from './layout'
import { TurnOrderStrip, type Box } from './strip'
import { MarkerFades, snapsOnReceive, TokenGlides, ViewportTransition } from './transition'

declare global {
  interface Window {
    /** Latest Player Screen model (null = black), read by the end-to-end smoke test. */
    __playerModel?: PlayerScreenModel | null
    /** Where each Token is drawn right now, by id, as it travels its Path (ADR-0026); read by end-to-end tests. */
    __playerTokenCentres?: Record<string, Point>
    /** The ids of the Pings drawn in the last frame; read by end-to-end tests. */
    __playerPingsDrawn?: string[]
  }
}

/**
 * Shows the Handout (#273) over the Map, or none. It is not turned: Token Labels turn against the Map to read upright
 * on the Player Display (ADR-0010), and a Handout reads the same way. Its images come as bytes, never paths.
 */
function handoutDrawer() {
  const root = document.getElementById('handout')!
  let shownId: string | null = null
  let urls: string[] = []
  return (handout: HandoutView | null) => {
    root.hidden = !handout
    root.classList.toggle('fill', handout?.layout === 'fill')
    if ((handout?.id ?? null) === shownId) return
    shownId = handout?.id ?? null
    urls.forEach((url) => URL.revokeObjectURL(url))
    urls = []
    root.replaceChildren()
    if (!handout) return
    const card = document.createElement('div')
    if (handout.html === null) card.append(Object.assign(document.createElement('img'), { alt: '' }))
    else {
      card.className = 'note'
      card.innerHTML = sanitizeHandoutHtml(handout.html)
    }
    root.append(card)
    const id = handout.id
    card.querySelectorAll('img').forEach((img) => {
      void api.handoutImage(id, Number(img.dataset.image ?? 0)).then((r) => {
        if (!r.ok || shownId !== id) return
        const url = URL.createObjectURL(new Blob([r.bytes as Uint8Array<ArrayBuffer>]))
        urls.push(url)
        img.src = url
      })
    })
  }
}
const drawHandout = handoutDrawer()

/** PROTOTYPE (#315): the shown Note Pin cards as last Sent, in HTML over everything (so over Fog too), upright like the Token Labels. */
function noteCardsDrawer() {
  const root = Object.assign(document.createElement('div'), { id: 'note-cards' })
  root.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:hidden;'
  document.head.append(Object.assign(document.createElement('style'), { textContent: CARD_CSS }))
  document.body.append(root)
  let shown = ''
  return {
    draw(model: PlayerScreenModel | null) {
      const cards = model?.map ? (model.noteCards ?? []) : []
      const key = JSON.stringify(cards)
      if (key === shown) return
      shown = key
      root.replaceChildren(
        ...cards.map((card) => {
          const el = cardElement(card)
          Object.assign(el.dataset, { width: card.width, x: card.at.x, y: card.at.y })
          return el
        }),
      )
    },
    layout(world: Container) {
      for (const el of root.children as HTMLCollectionOf<HTMLElement>) {
        const at = world.toGlobal({ x: Number(el.dataset.x), y: Number(el.dataset.y) })
        placeCard(el, at, 0, (Number(el.dataset.width) / CARD_BASE) * world.scale.x)
      }
    },
  }
}
const noteCards = noteCardsDrawer()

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
  const pieces = new MapPieceLayer()
  const grid = new Graphics()
  const fog = new FogLayer(app.renderer, 'player')
  const markers = new Container()
  const tokens = new TokenLayer()
  window.__tokenLayer = tokens
  const pings = new PingLayer()
  const clip = new Graphics()
  // Drawing order (ADR-0010): Map (its Map Pieces, ADR-0017), Tokens, Fog, Effect Markers less the parts of Tokens
  // clear of Fog. So the Fog hides Tokens, markers show over it as ever, and a Token players see is above a marker.
  // Pings go on top: players only get those on what they can see.
  const tokensClearOfFog = fog.clearOf(tokens.discs)
  markers.setMask({ mask: tokensClearOfFog, inverse: true })
  world.addChild(fog.backdrop, pieces.view, grid, tokens.view, fog.view, markers, pings.view, tokensClearOfFog)
  world.mask = clip
  app.stage.addChild(world, clip)

  let model: PlayerScreenModel | null = null
  let extent: Rect | null = null
  // After a Send the Player Viewport eases to its new place (ADR 0006); Effect Markers fade as they come and go,
  // live (ADR 0008).
  const viewport = new ViewportTransition()
  const fades = new MarkerFades()
  // Tokens whose Send carries a Path travel along it (ADR-0026).
  const glides = new TokenGlides()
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
    pings.turnLabels(-world.rotation)
    // Condition Icons keep at least 18 px on screen at the new zoom (#193).
    tokens.zoomed()
    clip.clear()
    const w = display.widthPx * fit
    const h = display.heightPx * fit
    clip.rect((app.screen.width - w) / 2, (app.screen.height - h) / 2, w, h).fill(0xffffff)
    noteCards.layout(world)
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
    // Nothing Sent yet: the Player Screen stays black.
    world.visible = !!model
    drawStrip()
    if (!model) return noteCards.draw(null)
    const map = model.map
    // Gaps inside the Map edge that no Map Piece covers show the Backdrop colour (ADR-0017).
    pieces.draw(map, model.backdropColour)
    if (map) {
      if (fog.showMap(map)) extent = null
      // Past the Map edge, enough to cover the Player Viewport at any rotation it may turn through.
      extent = grownExtent(extent, map, anyRotation(model.viewport.mapRect))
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
    drawPings(centres)
    noteCards.draw(model)
    layout()
  }

  api.onPlayerModel((next, handout) => {
    receive(next)
    render()
    drawHandout(handout)
  })
  app.ticker.add((ticker) => {
    tokens.tick(ticker.deltaMS)
    if (viewport.running) {
      viewport.tick(ticker.deltaMS)
      layout()
    }
    if (glides.running) {
      glides.tick(ticker.deltaMS)
      tokens.moveTo(tokenCentres())
    }
    // One more frame after the last Ping ends clears it away.
    if (pings.running(Date.now()) || window.__playerPingsDrawn?.length) drawPings(tokenCentres())
    if (fades.running) {
      const count = fades.shown().length
      fades.tick(ticker.deltaMS)
      // A marker finished fading out: drop it, else just update opacities.
      if (fades.shown().length !== count) drawFadingMarkers()
      else setMarkerAlphas()
    }
    fog.tick(ticker.deltaMS)
  })
  window.addEventListener('resize', () => {
    layout()
    drawStrip()
  })
  api.ready()
}

start()

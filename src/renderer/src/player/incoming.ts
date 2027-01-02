// What main sends the Table View window, from when it comes in until players see it.
import type { MapPieceImage, TableViewWindowModel } from '../../../core/types'
import { api } from '../api'
import type { MapImages } from '../render/mapImages'
import { whileMapLoads } from './transition'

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

/** What draws the models. */
export interface Scene {
  /** Draws a model in the next frame (null = black), with the animations of Effect Markers on or off. */
  show(model: TableViewWindowModel | null, animations: boolean): void
  /** Draws at once all there is, at the window's own size. */
  drawNow(): void
}

/**
 * Takes each model main sends and has the scene show it, once the images of its Map are here: until then players keep the picture
 * they have (#516). Has the window appear with the first one drawn whole (#514), and loads the images of the Map the DM has open
 * ahead (#517). Models come in from the start; until there is a scene only their images are loaded (#513).
 */
export class Incoming {
  /** Whether players see the window. Until they do nothing moves or fades, so that they first see what was Sent last in its place (#514). */
  visible = false
  /** What main sent last, with its number. */
  private latest!: { model: TableViewWindowModel | null; animations: boolean; modelNumber: number }
  /** What the scene shows. */
  private shown: TableViewWindowModel | null = null
  private scene: Scene | null = null
  private sceneMade = () => {}
  private readonly sceneIsThere = new Promise<void>((done) => (this.sceneMade = done))
  /** The images players wait for before the Map Sent last replaces the one on the table (#516): those it has and that one has not. */
  private awaited: MapPieceImage[] = []
  /** Those of the Map the DM has open (#517). */
  private ahead: MapPieceImage[] = []
  private aheadTimer: ReturnType<typeof setTimeout> | undefined
  private telling = false

  constructor(private readonly images: MapImages) {
    api.onPlayerModel((model, animations, modelNumber) => {
      this.latest = { model, animations, modelNumber }
      this.take()
      void this.appear()
    })
    api.onLoadAhead((opened) => {
      if (sameImages(opened, this.ahead)) return
      this.ahead = opened
      clearTimeout(this.aheadTimer)
      this.aheadTimer = undefined
      this.loadAhead()
    })
  }

  /** Shows all that comes in on this scene, beginning with what did already. */
  showOn(scene: Scene) {
    this.scene = scene
    if (this.latest) this.take()
    this.sceneMade()
  }

  /** Whether players still see the picture from before, as images of the Map Sent last are on their way. */
  get waiting(): boolean {
    return this.awaited.length > 0
  }

  private take() {
    const { model } = this.latest
    if (!this.scene) {
      // Players see black already: then a Map that is Sent is the open one, whose images `loadAhead` sees to.
      if (!this.visible) this.images.load(imagesOf(model))
      return
    }
    // Before players see the window there is no picture to keep.
    const shown = new Set(imagesOf(this.shown).map((i) => i.imageId))
    const missing = this.visible ? imagesOf(model).filter((i) => !shown.has(i.imageId)) : []
    if (!sameImages(missing, this.awaited)) {
      this.awaited = missing
      this.images.load(missing)
      void atMost(IMAGES_LIMIT_MS, this.images.loaded(missing)).then(() => missing === this.awaited && this.showLatest())
    }
    if (!this.images.loading(this.awaited)) this.showLatest()
    // But for what goes on live.
    else if (this.shown) this.show(whileMapLoads(this.shown, model!))
  }

  private showLatest() {
    this.awaited = []
    this.show(this.latest.model)
    this.loadAhead()
  }

  private show(model: TableViewWindowModel | null) {
    this.shown = model
    this.scene!.show(model, this.latest.animations)
  }

  /** Has the window appear once the latest model is drawn whole. An invisible window gets a frame a second, so this waits for none. */
  private async appear(): Promise<void> {
    if (this.visible || this.telling) return
    this.telling = true
    // Black needs no drawing.
    if (this.latest.model) {
      await this.sceneIsThere
      // Main has shown the window by itself when they take this long: then it tells here that players see it.
      await atMost(IMAGES_LIMIT_MS, this.imagesLoaded())
      this.scene!.drawNow()
    }
    const { modelNumber } = this.latest
    this.visible = await api.playerModelDrawn(modelNumber)
    this.telling = false
    this.loadAhead()
    if (modelNumber !== this.latest.modelNumber) return this.appear()
  }

  /** Resolves once the images of the Map Sent last are here or can't be loaded, also when another one is Sent meanwhile. */
  private async imagesLoaded(): Promise<void> {
    while (this.images.loading(imagesOf(this.latest.model))) await this.images.loaded(imagesOf(this.latest.model))
  }

  /** Loads the open Map's images in a moment, and frees what neither it nor the Map on the table uses. What players wait for goes first. */
  private loadAhead() {
    const due = () => this.visible && !this.waiting && !this.images.lastLoaded(this.ahead)
    if (this.aheadTimer || !due()) return
    this.aheadTimer = setTimeout(() => {
      this.aheadTimer = undefined
      if (due()) this.images.load(this.ahead)
    }, LOAD_AHEAD_AFTER_MS)
  }
}

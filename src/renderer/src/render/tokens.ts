import { Container, Graphics, ImageSource, Matrix, Sprite, Texture } from 'pixi.js'
import type { DmTokenMarks, HealthMark, PlayerTokenView, Point, Rect, TokenConditionMark, TokenMarks } from '../../../core/types'
import { conditionIconBlob, tokenImageBlob } from './tokenImage'
import { INK, INK_ALPHA } from './edgedLine'
import { mapColour } from './mapColours'
import { MAP_FONT, MAP_NUMBER_FONT } from './mapFonts'
import { CONCENTRATION_BLUE, CONCENTRATION_TURN_MS, CONCENTRATION_WORD, edgeWidth, markRings, ringWords, turnEdge, type MarkRings, type RingAt } from './concentrationRing'
import { lineAcross, lineAt, ringPoints, rings, roundedSquare, SmoothShapes, upTo, type Layers, type Paint, type SmoothShape } from './smoothShapes'
import { inWindow, TokenText, textWidth, type Lettering, type Tracing, type Writing } from './tokenText'
import { loadWoundArt } from './woundArt'
import { bakeWounds, type WoundArt } from './wounds'
import { conditionIconLayout, ICON_SHARE, MIN_ICON_SCREEN_PX, type IconRound } from './conditionIconLayout'
import { BADGE_INK, BUILT_IN_ICON_BOX, conditionIconLook, ICON_TILE_SHARE, type ConditionIconLook } from './conditionIcons'

declare global {
  interface Window {
    /** The screen's Token layer, for the e2e tests to read what it draws. */
    __tokenLayer?: TokenLayer
    /** The Wounds each Token wears right now, by id, at their Health Description; read by end-to-end tests. */
    __tokenWounds?: Record<string, HealthMark>
  }
}

/** A Token as drawn; the DM View fades the ones players cannot see, adds the HP ring to its marks, and says which is `selected`. */
export type DrawnToken = Omit<PlayerTokenView, 'marks'> & { faded?: boolean; selected?: boolean; marks?: TokenMarks | DmTokenMarks }

/** The inside of a Token without a Token Image, the same in every Theme (#426). */
const BODY = 0x1e1e2e
const BLOOD_RED = 0xc81e1e
/** The most pixels across a Token's Wounds are baked at, as large as their art; and where they are not seen, or not at rest yet, as a large one takes some tens of ms. */
const MAX_WOUNDS_PX = 512
const MAX_QUICK_WOUNDS_PX = 256
/** How long the view and the Tokens stand still before their text and Wounds are drawn for a new size on the screen, in ms. */
const STILL_MS = 100

/**
 * Draws Tokens in Map pixels (ADR-0010): a dark disc or the Token Image, in a band of the Token's colour, with the Token Label.
 * Labels are turned by `labelRotation` (radians) so players read them upright however the Table View rectangle is turned.
 * Token Images load from the Project as they are needed; the layer redraws itself once one arrives. An image no
 * drawn Token uses any more, as when another Project is opened, is freed, and one that failed to load is tried again
 * the next time it is needed.
 */
export class TokenLayer {
  readonly view = new Container()
  /** The shapes of each Token and its marks, in white: what Effect Markers leave out, for `FogLayer.clearOf`, so no marker tints them (#429). */
  readonly shapes = new Container()
  /** The turns left on the selected Token's Condition Icons: the DM View draws its brackets over the Token, and these over the brackets. */
  readonly selectedTurnsLeft = new Container()
  private readonly textures = new Map<string, Texture | 'loading' | 'failed'>()
  /** Each Token's baked Wounds, by Token id, with the Health Description and size they were baked at. */
  private readonly wounds = new Map<string, { health: HealthMark; size: number; texture: Texture | null }>()
  /** Some Wounds may have been baked for another size than they have now. */
  private woundsDue = false
  private woundArt: WoundArt | 'loading' | null = null
  private last: { tokens: DrawnToken[]; labelRotation: number; iconSize: IconSize } = { tokens: [], labelRotation: 0, iconSize: { square: 0, size: 0 } }
  /** The letters on each Concentration ring drawn now, turned each frame by `turnRings`: the ring under them looks the same at every angle. */
  private rings: Container[] = []
  /** Time on the clock that turns the Concentration rings, in ms. */
  private elapsed = 0
  private draws = 0
  /** Set by the Table View window: the Tokens to leave out, given all a Token covers with its marks, in Map pixels. */
  concealed: ((token: DrawnToken, bounds: Rect) => boolean) | null = null
  /** The view scale (screen px per Map px) the Condition Icons were last sized for. */
  private iconScale = 1
  private readonly text = new TokenText()
  /** Where the view is in this frame and was in the last one, and for how long it and the Tokens have stood still, in ms. */
  private readonly at = new Matrix()
  private readonly lastAt = new Matrix()
  private stillFor = 0

  /** `iconSize`: the Square in Map px and the Condition Icon size, the least an icon is as a share of it (#206). */
  draw(tokens: DrawnToken[], labelRotation: number, iconSize: IconSize) {
    this.last = { tokens, labelRotation, iconSize }
    this.draws++
    this.rings = []
    this.iconScale = this.viewScale()
    this.text.startOver(this.screenScale())
    this.stillFor = 0
    const before = [...this.view.removeChildren(), ...this.selectedTurnsLeft.removeChildren(), ...this.shapes.removeChildren()]
    for (const token of tokens) {
      this.view.addChild(this.drawToken(token, labelRotation))
      this.shapes.addChild(tokenShape(token, labelRotation, this.iconRoom()))
    }
    // Only now: what looks the same goes on with its `SmoothShapes`' geometry.
    for (const child of before) child.destroy({ children: true })
    this.conceal()
    const icons = tokens.flatMap((t) => (t.marks?.conditions ?? []).flatMap((c) => (c.icon ? [c.icon] : [])))
    this.freeUnused(new Set([...tokens.flatMap((t) => (t.imageId ? [t.imageId] : [])), ...icons]))
    this.freeWounds(new Set(tokens.flatMap((t) => (t.marks?.health ? [t.id] : []))))
    window.__tokenWounds = Object.fromEntries(
      tokens.flatMap((t) => (t.marks?.health && this.wounds.get(t.id)?.texture ? [[t.id, t.marks.health]] : [])),
    )
  }

  /**
   * Call after the view zooms: Condition Icons are never under 18 px on screen, so Tokens whose icons are held at that
   * size are drawn again at the new scale. Nothing is redrawn while every icon is at its own size, `r * 0.42` or the
   * Condition Icon size.
   */
  zoomed() {
    const scale = this.viewScale()
    const floor = (s: number) => MIN_ICON_SCREEN_PX / s
    const icons = this.last.tokens.some((t) => {
      if (!t.marks?.conditions?.length) return false
      const own = Math.max((t.diameterPx / 2) * ICON_SHARE, this.last.iconSize.size * this.last.iconSize.square)
      return Math.abs(Math.max(own, floor(scale)) - Math.max(own, floor(this.iconScale))) > own * 0.02
    })
    if (icons) this.draw(this.last.tokens, this.last.labelRotation, this.last.iconSize)
  }

  /** Screen (CSS) px per Map px, from the zoom of the containers this layer is drawn in. */
  private viewScale(): number {
    let scale = 1
    for (let at: Container | null = this.view; at; at = at.parent) scale *= Math.abs(at.scale.x) || 1
    return scale
  }

  /** Puts Tokens already drawn at `centres`, by id: along their Path (ADR-0026), jumping without one, or not moved at all. */
  moveTo(centres: Map<string, Point>) {
    const { tokens } = this.last
    this.last.tokens = tokens.map((t) => ({ ...t, centre: centres.get(t.id) ?? t.centre }))
    for (const { children } of [this.view, this.shapes]) this.last.tokens.forEach((t, i) => children[i]?.position.set(t.centre.x, t.centre.y))
    // While the DM drags an Effect Marker, this comes with each of its steps, and no Token moves.
    if (this.last.tokens.some(({ centre }, i) => centre.x !== tokens[i].centre.x || centre.y !== tokens[i].centre.y)) this.stillFor = 0
    this.conceal()
  }

  /** Leaves out the Tokens `concealed` says so for: whenever Tokens were drawn or moved, an image that arrived included. */
  private conceal() {
    const { concealed } = this
    if (!concealed) return
    this.last.tokens.forEach((t, i) => {
      const shape = this.shapes.children[i]
      const { x, y, width, height } = shape.getLocalBounds()
      this.view.children[i].visible = shape.visible = !concealed(t, { x: t.centre.x + x, y: t.centre.y + y, width, height })
    })
  }

  /** What the size of Condition Icons depends on besides their Token. */
  private iconRoom(): IconRoom {
    return { viewScale: this.iconScale, ...this.last.iconSize }
  }

  /**
   * Turns the Concentration rings on by `deltaMS`, once a frame: clockwise, one full turn every 20 s, whatever is redrawn. Only each
   * ring's container turns; no Token is drawn again.
   */
  turnRings(deltaMS: number) {
    this.elapsed += deltaMS
    for (const ring of this.rings) ring.rotation = this.spin()
  }

  /**
   * Call it once a frame, `deltaMS` after the last: once a zoom has come to rest, the text and the Wounds on the Tokens are drawn for
   * their new size, and not at each step, which would hold up the zoom (#502).
   */
  sharpenAtRest(deltaMS: number) {
    if (!this.view.getGlobalTransform(this.at, false).equals(this.lastAt)) {
      this.lastAt.copyFrom(this.at)
      this.stillFor = 0
    } else if (this.stillFor < STILL_MS) {
      this.stillFor += deltaMS
      if (this.stillFor < STILL_MS) return
      this.text.sharpen(this.screenScale())
      this.woundsDue = true
    } else if (this.woundsDue) this.woundsDue = this.bakeNextWounds()
  }

  /** Whether every image is there, and the text and the Wounds are drawn for the size they have on the screen now. */
  private sharp(): boolean {
    const loading = this.woundArt === 'loading' || [...this.textures.values()].includes('loading')
    return !loading && !this.woundsDue && this.stillFor >= STILL_MS && this.view.getGlobalTransform(this.at, false).equals(this.lastAt)
  }

  /**
   * What is drawn, for the e2e tests: how often the Tokens were drawn, the Concentration rings, every mark's label and
   * each Token's Condition Icons as `name:picture[:turns left]`, picture being `built-in`, `upload` or `letters`, and
   * each Token's baked Wounds by id as `Health Description|size`, and each Token's Condition Icon diameter in Map px
   * (null without icons). `sharp`: whether all that is still to come once the view and the Tokens stand still is drawn, and
   * `ringsAt` the time on the clock that turns the rings, in ms.
   */
  inspect(): { draws: number; sharp: boolean; ringsAt: number; rings: { rotation: number; word: string }[]; labels: string[]; labelTurns: number[]; icons: string[][]; iconDiameters: (number | null)[]; wounds: Record<string, string> } {
    const labels: string[] = []
    const visit = (c: Container) => {
      if (c.label) labels.push(c.label)
      c.children.forEach(visit)
    }
    this.view.children.forEach(visit)
    return {
      draws: this.draws,
      sharp: this.sharp(),
      ringsAt: this.elapsed,
      rings: this.rings.map((ring) => ({
        rotation: ring.rotation,
        word: ring.children.map((letter) => (letter as Writing).text).join(''),
      })),
      labels,
      // How far each Token Label is turned on the screen, in degrees: its own rotation plus every parent's.
      labelTurns: this.view.children.flatMap((token) => {
        let turn = 0
        for (let c: Container | null = token.getChildByLabel('label'); c; c = c.parent) turn += c.rotation
        return token.getChildByLabel('label') ? [Math.round((turn * 180) / Math.PI)] : []
      }),
      icons: this.view.children.map((token) =>
        (token.getChildByLabel('marks')?.getChildByLabel('conditionIcons')?.children ?? []).map((icon) => icon.label.replace(/^conditionIcon:/, '')),
      ),
      // The first child of an icon is its ground.
      iconDiameters: this.view.children.map((token) => {
        const ground = token.getChildByLabel('marks')?.getChildByLabel('conditionIcons')?.children[0]?.children[0]
        return ground ? ground.getLocalBounds().width / ICON_TILE_SHARE : null
      }),
      wounds: Object.fromEntries([...this.wounds].map(([id, { health, size }]) => [id, `${health}|${size}`])),
    }
  }

  /** How far up from a Token's centre its Condition Icons reach, in Map px, drawn upright as on the DM View; 0 without any. */
  iconsReachUp(tokenId: string): number {
    const icons = this.view.children[this.last.tokens.findIndex((t) => t.id === tokenId)]?.getChildByLabel('marks')?.getChildByLabel('conditionIcons')
    return icons ? -icons.getLocalBounds().y : 0
  }

  private spin() {
    return (this.elapsed / CONCENTRATION_TURN_MS) * 2 * Math.PI
  }

  /** Sets just the label rotation, as the Table View rectangle eases round. */
  turnLabels(labelRotation: number) {
    this.last.labelRotation = labelRotation
    for (const child of [...this.view.children, ...this.shapes.children]) {
      for (const name of ['label', 'marks', 'conditionTurns']) {
        const turned = child.getChildByLabel(name)
        if (turned) turned.rotation = labelRotation
      }
    }
  }

  private freeUnused(used: Set<string>) {
    for (const [imageId, texture] of this.textures) {
      if (used.has(imageId)) continue
      if (texture instanceof Texture) texture.destroy(true)
      this.textures.delete(imageId)
    }
  }

  private freeWounds(wearing: Set<string>) {
    for (const [tokenId, baked] of this.wounds) {
      if (wearing.has(tokenId)) continue
      baked.texture?.destroy(true)
      this.wounds.delete(tokenId)
    }
  }

  /**
   * A Token's Wounds, baked once per Health Description and kept until it changes, or `bakeNextWounds` finds they have another
   * size on the screen. Null while the art is loading; the layer redraws itself once it arrives.
   */
  private woundTexture(tokenId: string, health: HealthMark, diameterPx: number): Texture | null {
    if (this.woundArt === null) {
      this.woundArt = 'loading'
      void loadWoundArt().then((art) => {
        this.woundArt = art
        this.draw(this.last.tokens, this.last.labelRotation, this.last.iconSize)
      })
    }
    if (this.woundArt === 'loading') return null
    const baked = this.wounds.get(tokenId)
    if (baked?.health === health) return baked.texture
    return this.bake(tokenId, health, woundsSize(diameterPx * this.screenScale(), MAX_QUICK_WOUNDS_PX), this.woundArt)
  }

  /** Bakes the Wounds of one Token for the size they have on the screen now, where they were baked for another. One in each frame, as a large one takes a while. Returns whether there was one. */
  private bakeNextWounds(): boolean {
    const { woundArt } = this
    if (!woundArt || woundArt === 'loading') return false
    const scale = this.screenScale()
    for (const [i, { id, diameterPx }] of this.last.tokens.entries()) {
      const baked = this.wounds.get(id)
      const sprite = this.view.children[i].getChildByLabel('wounds')
      if (!baked || !(sprite instanceof Sprite)) continue
      const size = woundsSize(diameterPx * scale, inWindow(sprite) ? MAX_WOUNDS_PX : MAX_QUICK_WOUNDS_PX)
      if (size === baked.size) continue
      sprite.texture = this.bake(id, baked.health, size, woundArt)!
      sprite.setSize(diameterPx)
      return true
    }
    return false
  }

  private bake(tokenId: string, health: HealthMark, size: number, art: WoundArt): Texture | null {
    this.wounds.get(tokenId)?.texture?.destroy(true)
    const pixels = bakeWounds(tokenId, health, size, art)
    let texture: Texture | null = null
    if (pixels) {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(pixels.data), size, size), 0, 0)
      texture = Texture.from(canvas)
    }
    this.wounds.set(tokenId, { health, size, texture })
    return texture
  }

  /** Screen pixels per Map pixel, from the zoom of the containers this layer is drawn in. */
  private screenScale(): number {
    return this.viewScale() * (window.devicePixelRatio || 1)
  }

  private drawToken(token: DrawnToken, labelRotation: number): Container {
    const r = token.diameterPx / 2
    const group = new Container()
    group.position.set(token.centre.x, token.centre.y)
    group.alpha = token.faded ? 0.45 : 1
    const texture = token.imageId ? this.texture(token.imageId) : null
    const woundTexture = token.marks?.health ? this.woundTexture(token.id, token.marks.health, token.diameterPx) : null
    const dead = token.marks?.health === 'Dead'
    const band = Math.max(2, r * 0.17)
    const disc = upTo(r - band / 2, { color: BODY })
    // Drawn with the band, unless something goes over the one and under the other.
    const discApart = !!texture || !!woundTexture || dead
    if (discApart) group.addChild(new SmoothShapes('disc', [rings([{ over: disc }])]))
    if (texture) {
      const sprite = new Sprite(texture)
      sprite.anchor.set(0.5)
      // The whole picture is inside the band, just under its inner edge.
      const inside = r - band * 0.9
      sprite.scale.set((2 * inside) / Math.min(texture.width, texture.height))
      const mask = new Graphics().circle(0, 0, inside).fill(0xffffff)
      sprite.mask = mask
      group.addChild(sprite, mask)
    }
    // Wounds, above the Token Image or dark disc and below its band, label and marks.
    if (woundTexture) {
      const wounds = new Sprite({ texture: woundTexture, label: 'wounds' })
      wounds.anchor.set(0.5)
      wounds.setSize(2 * r)
      group.addChild(wounds)
    }
    const bandLine = lineAt({ at: r - band / 2, width: band }, { color: token.colour ?? mapColour('map-token') })
    // A Dead one is darker, its band too.
    const inBand: Layers = dead ? { over: upTo(r, { color: 0x000000, alpha: 0.45 }), under: bandLine } : { over: bandLine, under: discApart ? undefined : disc }
    group.addChild(tokenRings(r, inBand, token.marks))
    if (token.marks) {
      const { concentration, turnsLeft } = drawMarks(group, token.marks, r, labelRotation, {
        ...this.iconRoom(),
        upload: (id) => this.texture(id, conditionIconBlob),
        text: this.text,
      })
      if (concentration) {
        concentration.rotation = this.spin()
        this.rings.push(concentration)
      }
      if (turnsLeft && token.selected) {
        turnsLeft.position.copyFrom(group.position)
        turnsLeft.alpha = group.alpha
        this.selectedTurnsLeft.addChild(turnsLeft)
      } else if (turnsLeft) group.addChild(turnsLeft)
    }

    if (token.label) {
      // On an image the label sits low so the picture stays readable; on a plain disc it fills the middle.
      const fontSize = Math.max(6, Math.min(r * (texture ? 0.55 : 0.8), r * 1.6 / Math.max(1, token.label.length * 0.6)))
      // Wide letters, as in WMWM, are drawn smaller so the label stays inside the Token's band.
      const text = this.text.write(token.label, LABEL, Math.min(fontSize, (r * 1.6) / textWidth(token.label, LABEL)))
      const holder = new Container({ label: 'label' })
      holder.rotation = labelRotation
      text.position.set(0, texture ? r * 0.55 : 0)
      holder.addChild(text)
      group.addChild(holder)
    }
    return group
  }

  /** A Token Image or uploaded Condition Icon (their ids differ), loaded on first use; null until it arrives. */
  private texture(imageId: string, load: (id: string) => Promise<Blob> = tokenImageBlob): Texture | null {
    const known = this.textures.get(imageId)
    if (known instanceof Texture) return known
    if (known) return null
    this.textures.set(imageId, 'loading')
    void loadTexture(load(imageId)).then(
      (texture) => {
        // Freed while loading: no Token needs it any more.
        if (this.textures.get(imageId) !== 'loading') return texture.destroy(true)
        this.textures.set(imageId, texture)
        this.draw(this.last.tokens, this.last.labelRotation, this.last.iconSize)
      },
      () => {
        if (this.textures.get(imageId) === 'loading') this.textures.set(imageId, 'failed')
      },
    )
    return null
  }
}

/**
 * A Combatant's marks (ADR-0013) over its `tokenRings`: the letters on the Concentration ring and, turned like the Token Label
 * so they read upright, the Dead cross and the Condition Icons. The icons are above the turn ring's points, so players can always
 * read every Condition (#426). Its Health Description shows as Wounds, drawn under these. Returns the letters on the Concentration
 * ring, for `TokenLayer` to turn, and the icons' turns left, for it to draw above everything. `tokenShape` lists the same marks
 * and rings, for Effect Markers to leave out: one added or changed here or in `tokenRings` changes there too.
 */
function drawMarks(group: Container, marks: TokenMarks | DmTokenMarks, r: number, labelRotation: number, icons: MarkSource): { concentration: Container | null; turnsLeft: Container | null } {
  const around = ringsOf(marks, r)
  const concentration = around.concentration ? concentrationWords(around.concentration, icons.text) : null
  if (concentration) group.addChild(concentration)
  const turned = new Container({ label: 'marks' })
  turned.rotation = labelRotation
  if (marks.health === 'Dead') {
    const arm = r * 0.62
    const cross = [arm, -arm].map((y) => lineAcross({ x: arm, y }, Math.max(3, r * 0.16), { color: BLOOD_RED }))
    turned.addChild(new SmoothShapes('dead', cross))
  }
  let turnsLeft: Container | null = null
  const placed = placedIcons(marks, r, around, icons)
  if (placed.length) {
    const row = new Container({ label: 'conditionIcons' })
    // Squares side by side overlap a little: the turns left go above them all, so no icon covers a number.
    const badges = new Container({ label: 'conditionTurns' })
    badges.rotation = labelRotation
    for (const { condition, look, at } of placed) {
      const icon = conditionIcon(condition, look, icons)
      icon.position.copyFrom(at)
      row.addChild(icon)
      if (!look.badge) continue
      const badge = turnsLeftBadge(look.badge, icons.text)
      badge.position.copyFrom(at)
      badges.addChild(badge)
    }
    turned.addChild(row)
    turnsLeft = badges
  }
  group.addChild(turned)
  return { concentration, turnsLeft }
}

/** The rings round a Token of radius `r` with these marks. */
const ringsOf = (marks: TokenMarks | DmTokenMarks, r: number) => markRings(r, { hpRing: 'hp' in marks, concentrating: !!marks.concentrating })

/** Each Condition Icon a Token of radius `r` has: how it looks, and its middle from the Token's, before the icons are turned. */
function placedIcons(marks: TokenMarks | DmTokenMarks, r: number, around: MarkRings, room: IconRoom): { condition: TokenConditionMark; look: ConditionIconLook; at: Point }[] {
  const conditions = marks.conditions ?? []
  if (!conditions.length) return []
  const edge = around.hp ? around.hp.at + around.hp.width / 2 : r + edgeWidth(r) / 2
  const { diameter, places } = conditionIconLayout(conditions.length, { r, edge, ringAt: around.concentration?.at, viewScale: room.viewScale, square: room.square, size: room.size })
  return conditions.map((condition, i) => ({ condition, look: conditionIconLook(condition, diameter), at: places[i] }))
}

/**
 * What a Token covers of the Map, in white: its disc, its rings with the turn ring's points, and its Condition Icons with
 * their turns left. No more than those shapes, so an Effect Marker that leaves them out still shows in between.
 */
function tokenShape({ centre, diameterPx, marks }: DrawnToken, labelRotation: number, room: IconRoom): Container {
  const white = { color: 0xffffff }
  const r = diameterPx / 2
  const shape = new Container()
  shape.position.set(centre.x, centre.y)
  const around = marks && ringsOf(marks, r)
  const round: Layers[] = [{ over: upTo(r, white) }]
  if (around?.hp) round.push({ over: lineAt(around.hp, white) })
  if (around?.concentration) round.push({ over: lineAt({ at: around.concentration.at, width: around.concentration.outline }, white) })
  if (marks?.active) round.push(turnRing(around!.halo, white, white))
  shape.addChild(new SmoothShapes('rings', [rings(round), ...(marks?.active ? [turnPoints(r, around!.halo, white, white)] : [])]))
  const placed = marks ? placedIcons(marks, r, around!, room) : []
  if (placed.length) {
    const icons = new SmoothShapes('marks', placed.flatMap(({ look, at }) => [roundedSquare(at, squareOf(look.edge), { over: upTo(look.edge.width / 2, white) }), ...(look.badge ? [badgeShape(look.badge, white, white, at)] : [])]))
    icons.rotation = labelRotation
    shape.addChild(icons)
  }
  return shape
}

/**
 * The rings of a Token of radius `r`: its `band` and outside it the DM's HP ring, the Concentration ring without its letters, and on
 * its turn a ring with points. Its label tells the tests which: `rings:hp,concentrating,turn`.
 */
function tokenRings(r: number, band: Layers, marks?: TokenMarks | DmTokenMarks): SmoothShapes {
  if (!marks) return new SmoothShapes('rings:', [rings([band])])
  const { hp, concentration, halo } = ringsOf(marks, r)
  const around: [string, Layers][] = []
  let arc: { of: Layers; share: number } | undefined
  if (hp && 'hp' in marks) {
    const share = marks.hp.max > 0 ? Math.max(0, Math.min(1, marks.hp.current / marks.hp.max)) : 0
    const lost = lineAt(hp, { color: 0x000000, alpha: 0.55 })
    const layers = share > 0 ? { over: lineAt(hp, { color: share > 0.5 ? 0x3ccf5a : share > 0.2 ? 0xf0a020 : BLOOD_RED }), under: lost } : { over: lost }
    if (share > 0) arc = { of: layers, share }
    around.push(['hp', layers])
  }
  if (concentration) {
    const { at, outline } = concentration
    // A dark blue band on a thin white outline.
    around.push(['concentrating', { over: lineAt(concentration, { color: CONCENTRATION_BLUE }), under: lineAt({ at, width: outline }, { color: 0xffffff, alpha: 0.9 }) }])
  }
  const [turn, dark] = [{ color: mapColour('map-turn') }, { color: INK, alpha: INK_ALPHA }]
  if (marks.active) around.push(['turn', turnRing(halo, turn, dark)])
  const shapes = [rings([band, ...around.map(([, layers]) => layers)], arc)]
  if (marks.active) shapes.push(turnPoints(r, halo, turn, dark))
  return new SmoothShapes(`rings:${around.map(([name]) => name).join()}`, shapes)
}

/** The turn ring with its dark edge. */
const turnRing = (halo: RingAt, paint: Paint, dark: Paint): Layers => ({ over: lineAt(halo, paint), under: lineAt({ at: halo.at, width: halo.width + 2 * turnEdge(halo) }, dark) })

/** The four points outward on the turn ring's diagonals, with its dark edge: the turn reads by shape, not only by colour. */
const turnPoints = (r: number, halo: RingAt, paint: Paint, dark: Paint): SmoothShape =>
  // Their edge starts within the ring's own, so the two join and it does not cut into the ring.
  ringPoints(halo, { tip: halo.at + halo.width / 2 + r * 0.3, half: (r * 0.2) / halo.at }, paint, { ...dark, width: turnEdge(halo), start: 0.4 })

/** The Square in Map px, and the Condition Icon size as a share of it (#206). */
type IconSize = Pick<IconRound, 'square' | 'size'>

/** What the size of Condition Icons depends on besides their Token: the Square, the least size and the view scale. */
type IconRoom = IconSize & Pick<IconRound, 'viewScale'>

/** What a Token's marks are drawn with: uploaded Condition Icons are null while loading. */
interface MarkSource extends IconRoom {
  upload: (iconId: string) => Texture | null
  text: TokenText
}

/** The size of a rounded square of a Condition Icon's look. */
const squareOf = ({ side, radius }: { side: number; radius: number }) => ({ width: side, height: side, radius })

/**
 * One Condition Icon, centred on its place (ADR-0032), as `look` describes it but without its turns left: a rounded
 * square with an uploaded image, the built-in white symbol, or an imageless Custom Condition's two letters.
 */
function conditionIcon(c: TokenConditionMark, look: ConditionIconLook, icons: MarkSource): Container {
  const { picture } = look
  const name = c.kind === '5e' ? c.condition : c.name
  const icon = new Container({ label: `conditionIcon:${name}:${picture.kind}${c.turnsLeft !== null ? `:${c.turnsLeft}` : ''}` })
  icon.addChild(new SmoothShapes('ground', [roundedSquare({ x: 0, y: 0 }, squareOf(look.tile), { over: upTo(0, { color: mapColour(look.ground) }) })]))
  if (picture.kind === 'upload') {
    const upload = icons.upload(picture.iconId)
    if (upload) {
      const sprite = new Sprite(upload)
      sprite.anchor.set(0.5)
      sprite.setSize(look.tile.side)
      const { side, radius } = look.tile
      const mask = new Graphics().roundRect(-side / 2, -side / 2, side, side, radius).fill(0xffffff)
      sprite.mask = mask
      icon.addChild(sprite, mask)
    }
  } else if (picture.kind === 'built-in') {
    icon.addChild(icons.text.write(picture.path, SYMBOL, look.symbolSide))
  } else {
    const letters = icons.text.write(picture.letters, LETTERS, look.letterHeight)
    letters.position.set(0, look.letterHeight * 0.065)
    icon.addChild(letters)
  }
  const { edge, border } = look
  // The edge is on the outline of a larger square, whose corners are as much rounder.
  const lines = { over: lineAt({ at: 0, width: border.width }, { color: border.colour }), under: lineAt({ at: (edge.side - border.side) / 2, width: edge.width }, { color: edge.colour }) }
  icon.addChild(new SmoothShapes('lines', [roundedSquare({ x: 0, y: 0 }, squareOf(border), lines)]))
  return icon
}

type BadgeLook = NonNullable<ConditionIconLook['badge']>

/** The disc or pill of a Condition Icon's turns left; `icon` is the icon's centre. */
const badgeShape = ({ x, y, width, radius, outlineWidth }: BadgeLook, fill: Paint, line: Paint, icon: Point = { x: 0, y: 0 }) =>
  roundedSquare({ x: icon.x + x, y: icon.y + y }, { width, height: 2 * radius, radius }, { over: lineAt({ at: 0, width: outlineWidth }, line), under: upTo(0, fill) })

/** A Condition Icon's turns left, placed from the icon's centre. */
function turnsLeftBadge(look: BadgeLook, text: TokenText): Container {
  const { turns, x, y, radius, fill, ink, letterHeight, maxWidth } = look
  const badge = new Container({ label: 'turnsLeft' })
  badge.addChild(new SmoothShapes('badge', [badgeShape(look, { color: fill }, { color: ink })]))
  // Two digits fit; more are drawn smaller, to stay inside the badge.
  const number = text.write(turns, TURNS_LEFT, Math.min(letterHeight, maxWidth / textWidth(turns, TURNS_LEFT)))
  number.position.set(x, y + radius * 0.05)
  badge.addChild(number)
  return badge
}

const LABEL: Lettering = { font: MAP_FONT, ink: '#ffffff', outline: 0.18 }
const LETTERS: Lettering = { font: MAP_FONT, ink: '#ffffff' }
const SYMBOL: Tracing = { box: BUILT_IN_ICON_BOX, ink: '#ffffff' }
const TURNS_LEFT: Lettering = { font: MAP_NUMBER_FONT, ink: BADGE_INK }
let measuredWidths: number[] | undefined
/** Each letter's width as a share of its size, with a little spacing, measured once. */
const letterWidths = () => (measuredWidths ??= [...CONCENTRATION_WORD].map((ch) => textWidth(ch, LETTERS) + 0.08))

/**
 * CONCENTRATION in bold white along the Concentration ring on two opposite sides, on every Token size, readable or not, so it
 * always looks the same. Never the spell or its duration.
 */
function concentrationWords({ at, width }: RingAt, text: TokenText): Container {
  const size = width * 0.72
  const words = new Container({ label: 'concentrating' })
  const word = [...CONCENTRATION_WORD, ...CONCENTRATION_WORD]
  ringWords(at, letterWidths().map((w) => w * size)).forEach(({ angle, squeeze }, i) => {
    const letter = text.write(word[i], LETTERS, size)
    letter.position.set(Math.cos(angle) * at, Math.sin(angle) * at)
    // Facing outward: the letter's top points away from the Token.
    letter.rotation = angle + Math.PI / 2
    letter.scale.set(size * squeeze, size)
    words.addChild(letter)
  })
  return words
}

/** The size Wounds are baked at for a Token this many screen pixels across: the next power of two, within limits. */
function woundsSize(screenPx: number, most: number): number {
  return Math.min(most, Math.max(16, 2 ** Math.ceil(Math.log2(Math.max(1, screenPx)))))
}

/** A picture with mipmaps: drawn much smaller than it is, it would show patterns that are not in it (#502). */
async function loadTexture(blob: Promise<Blob>): Promise<Texture> {
  const bitmap = await createImageBitmap(await blob)
  return new Texture({ source: new ImageSource({ resource: bitmap, autoGenerateMipmaps: true, mipmapFilter: 'nearest' }) })
}

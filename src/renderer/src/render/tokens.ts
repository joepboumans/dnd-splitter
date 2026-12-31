import { Container, Graphics, GraphicsContext, ImageSource, Matrix, Sprite, Texture, type FillStyle } from 'pixi.js'
import type { DmTokenMarks, HealthMark, PlayerTokenView, Point, Rect, TokenConditionMark, TokenMarks } from '../../../core/types'
import { conditionIconBlob, tokenImageBlob } from './tokenImage'
import { circle, INK, INK_ALPHA, strokeEdged } from './edgedLine'
import { mapColour } from './mapColours'
import { MAP_FONT, MAP_NUMBER_FONT } from './mapFonts'
import { CONCENTRATION_BLUE, CONCENTRATION_TURN_MS, CONCENTRATION_WORD, edgeWidth, markRings, ringWords, turnEdge, type MarkRings, type RingAt } from './concentrationRing'
import { inWindow, TokenText, textWidth, type Lettering, type Writing } from './tokenText'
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
  /** The Concentration rings drawn now, turned each frame by `tick`. */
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
    for (const child of [...this.view.removeChildren(), ...this.selectedTurnsLeft.removeChildren(), ...this.shapes.removeChildren()]) child.destroy({ children: true })
    for (const token of tokens) {
      this.view.addChild(this.drawToken(token, labelRotation))
      this.shapes.addChild(tokenShape(token, labelRotation, this.iconRoom()))
    }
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
    this.last.tokens = this.last.tokens.map((t) => ({ ...t, centre: centres.get(t.id) ?? t.centre }))
    for (const { children } of [this.view, this.shapes]) this.last.tokens.forEach((t, i) => children[i]?.position.set(t.centre.x, t.centre.y))
    this.stillFor = 0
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
   * Moves the clock on by `deltaMS`, once a frame: the Concentration rings turn clockwise, one full turn every 20 s,
   * whatever is redrawn. Only each ring's container turns; no Token is drawn again. Once a zoom has come to rest, the text
   * and the Wounds on the Tokens are drawn for their new size, and not at each step, which would hold up the zoom (#502).
   */
  tick(deltaMS: number) {
    this.elapsed += deltaMS
    for (const ring of this.rings) ring.rotation = this.spin()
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

  /**
   * What is drawn, for the e2e tests: how often the Tokens were drawn, the Concentration rings, every mark's label and
   * each Token's Condition Icons as `name:picture[:turns left]`, picture being `built-in`, `upload` or `letters`, and
   * each Token's baked Wounds by id as `Health Description|size`, and each Token's Condition Icon diameter in Map px
   * (null without icons).
   */
  inspect(): { draws: number; rings: { rotation: number; word: string }[]; labels: string[]; labelTurns: number[]; icons: string[][]; iconDiameters: (number | null)[]; wounds: Record<string, string> } {
    const labels: string[] = []
    const visit = (c: Container) => {
      if (c.label) labels.push(c.label)
      c.children.forEach(visit)
    }
    this.view.children.forEach(visit)
    return {
      draws: this.draws,
      rings: this.rings.map((ring) => ({
        rotation: ring.rotation,
        word: (ring.getChildByLabel('words')?.children ?? []).map((letter) => (letter as Writing).text).join(''),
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
    const band = Math.max(2, r * 0.17)
    group.addChild(new Graphics().circle(0, 0, r - band / 2).fill({ color: BODY }))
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
    const woundTexture = token.marks?.health ? this.woundTexture(token.id, token.marks.health, token.diameterPx) : null
    if (woundTexture) {
      const wounds = new Sprite({ texture: woundTexture, label: 'wounds' })
      wounds.anchor.set(0.5)
      wounds.setSize(2 * r)
      group.addChild(wounds)
    }
    group.addChild(new Graphics().circle(0, 0, r - band / 2).stroke({ color: token.colour ?? mapColour('map-token'), width: band }))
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
 * A Combatant's marks (ADR-0013): the DM's HP ring, the Concentration ring, a pointed ring on its turn outside them,
 * and, turned like the Token Label so they read upright, the Dead cross and the Condition Icons. The icons are above the
 * turn ring's points, so players can always read every Condition (#426). Its Health Description shows as Wounds, drawn under these.
 * Returns the Concentration ring, for `TokenLayer` to turn, and the icons' turns left, for it to draw above everything.
 * `tokenShape` lists the same marks, for Effect Markers to leave out: a mark added or changed here changes there too.
 */
function drawMarks(group: Container, marks: TokenMarks | DmTokenMarks, r: number, labelRotation: number, icons: MarkSource): { concentration: Container | null; turnsLeft: Container | null } {
  const dead = marks.health === 'Dead'
  const rings = ringsOf(marks, r)
  if ('hp' in marks && rings.hp) {
    const { at, width } = rings.hp
    const share = marks.hp.max > 0 ? Math.max(0, Math.min(1, marks.hp.current / marks.hp.max)) : 0
    const hpRing = new Graphics({ label: 'hpRing' }).circle(0, 0, at).stroke({ color: 0x000000, width, alpha: 0.55 })
    if (share > 0) {
      // A path of its own: an arc is joined to where the last one ended, the centre.
      hpRing.beginPath()
      const colour = share > 0.5 ? 0x3ccf5a : share > 0.2 ? 0xf0a020 : BLOOD_RED
      if (share < 1) hpRing.arc(0, 0, at, -Math.PI / 2, -Math.PI / 2 + share * 2 * Math.PI)
      else circle(hpRing, 0, 0, at, true)
      hpRing.stroke({ color: colour, width })
    }
    group.addChild(hpRing)
  }
  const concentration = rings.concentration ? concentrationRing(rings.concentration, icons.text) : null
  if (concentration) group.addChild(concentration)
  if (marks.active) {
    const { at, width } = rings.halo
    const turn = new Graphics({ label: 'turn' })
    strokeEdged(turn, turnEdge(rings.halo), { draw: (over) => circle(turn, 0, 0, at, over), color: mapColour('map-turn'), width })
    const points = new Graphics({ label: 'turnPoints' })
    drawTurnPoints(points, r, rings.halo, { color: mapColour('map-turn') }, { color: INK, alpha: INK_ALPHA })
    group.addChild(turn, points)
  }
  const turned = new Container({ label: 'marks' })
  turned.rotation = labelRotation
  if (dead) {
    const arm = r * 0.62
    turned.addChild(
      new Graphics({ label: 'dead' })
        .circle(0, 0, r)
        .fill({ color: 0x000000, alpha: 0.45 })
        .moveTo(-arm, -arm)
        .lineTo(arm, arm)
        .moveTo(arm, -arm)
        .lineTo(-arm, arm)
        .stroke({ color: BLOOD_RED, width: Math.max(3, r * 0.16), cap: 'round' }),
    )
  }
  let turnsLeft: Container | null = null
  const placed = placedIcons(marks, r, rings, icons)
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
function placedIcons(marks: TokenMarks | DmTokenMarks, r: number, rings: MarkRings, room: IconRoom): { condition: TokenConditionMark; look: ConditionIconLook; at: Point }[] {
  const conditions = marks.conditions ?? []
  if (!conditions.length) return []
  const edge = rings.hp ? rings.hp.at + rings.hp.width / 2 : r + edgeWidth(r) / 2
  const { diameter, places } = conditionIconLayout(conditions.length, { r, edge, ringAt: rings.concentration?.at, viewScale: room.viewScale, square: room.square, size: room.size })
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
  const round = new Graphics().circle(0, 0, r).fill(white)
  shape.addChild(round)
  if (!marks) return shape
  const rings = ringsOf(marks, r)
  const ring = (at: number, width: number) => round.beginPath().circle(0, 0, at).stroke({ ...white, width })
  if (rings.hp) ring(rings.hp.at, rings.hp.width)
  if (rings.concentration) ring(rings.concentration.at, rings.concentration.outline)
  if (marks.active) {
    ring(rings.halo.at, rings.halo.width + 2 * turnEdge(rings.halo))
    drawTurnPoints(round, r, rings.halo, white, white)
  }
  const placed = placedIcons(marks, r, rings, room)
  if (placed.length) {
    const icons = new Graphics({ label: 'marks' })
    icons.rotation = labelRotation
    for (const { look, at } of placed) {
      const side = look.edge.side + look.edge.width
      icons.roundRect(at.x - side / 2, at.y - side / 2, side, side, look.edge.radius + look.edge.width / 2).fill(white)
      if (look.badge) badgeShape(icons, look.badge, at).fill(white).stroke({ ...white, width: look.badge.outlineWidth })
    }
    shape.addChild(icons)
  }
  return shape
}

/** The four points outward on the turn ring's diagonals, with its dark edge: the turn reads by shape, not only by colour. */
function drawTurnPoints(points: Graphics, r: number, ring: RingAt, fill: FillStyle, dark: FillStyle) {
  const edge = turnEdge(ring)
  const rim = ring.at + ring.width / 2
  const tip = rim + r * 0.3
  const half = (r * 0.2) / ring.at
  const on = (radius: number, angle: number) => [Math.cos(angle) * radius, Math.sin(angle) * radius] as const
  for (const a of [1, 3, 5, 7].map((n) => (n * Math.PI) / 4)) {
    // Its edge starts within the ring's own, so the two join and it does not cut into the ring.
    points
      .beginPath()
      .moveTo(...on(rim + edge * 0.4, a - half))
      .lineTo(...on(tip, a))
      .lineTo(...on(rim + edge * 0.4, a + half))
      .stroke({ ...dark, width: 2 * edge, join: 'round' })
      .poly([...on(ring.at, a - half), ...on(rim, a - half), ...on(tip, a), ...on(rim, a + half), ...on(ring.at, a + half)])
      .fill(fill)
  }
}

/** The Square in Map px, and the Condition Icon size as a share of it (#206). */
type IconSize = Pick<IconRound, 'square' | 'size'>

/** What the size of Condition Icons depends on besides their Token: the Square, the least size and the view scale. */
type IconRoom = IconSize & Pick<IconRound, 'viewScale'>

/** What a Token's marks are drawn with: uploaded Condition Icons are null while loading. */
interface MarkSource extends IconRoom {
  upload: (iconId: string) => Texture | null
  text: TokenText
}

/** Each built-in symbol's shapes, parsed once and shared by every icon that draws it. */
const builtInShapes = new Map<string, GraphicsContext>()
const builtInShape = (path: string) => {
  let shape = builtInShapes.get(path)
  if (!shape) {
    const box = BUILT_IN_ICON_BOX
    shape = new GraphicsContext().svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${box} ${box}"><path fill="#fff" d="${path}"/></svg>`)
    builtInShapes.set(path, shape)
  }
  return shape
}

/** A rounded square of a Condition Icon's look, as a path round the icon's centre. */
const square = (g: Graphics, { side, radius }: { side: number; radius: number }) => g.roundRect(-side / 2, -side / 2, side, side, radius)

/**
 * One Condition Icon, centred on its place (ADR-0032), as `look` describes it but without its turns left: a rounded
 * square with an uploaded image, the built-in white symbol, or an imageless Custom Condition's two letters.
 */
function conditionIcon(c: TokenConditionMark, look: ConditionIconLook, icons: MarkSource): Container {
  const { picture } = look
  const name = c.kind === '5e' ? c.condition : c.name
  const icon = new Container({ label: `conditionIcon:${name}:${picture.kind}${c.turnsLeft !== null ? `:${c.turnsLeft}` : ''}` })
  icon.addChild(square(new Graphics(), look.tile).fill({ color: mapColour(look.ground) }))
  if (picture.kind === 'upload') {
    const upload = icons.upload(picture.iconId)
    if (upload) {
      const sprite = new Sprite(upload)
      sprite.anchor.set(0.5)
      sprite.setSize(look.tile.side)
      const mask = square(new Graphics(), look.tile).fill(0xffffff)
      sprite.mask = mask
      icon.addChild(sprite, mask)
    }
  } else if (picture.kind === 'built-in') {
    const symbol = new Graphics(builtInShape(picture.path))
    symbol.scale.set(look.symbolSide / BUILT_IN_ICON_BOX)
    symbol.position.set(-look.symbolSide / 2, -look.symbolSide / 2)
    icon.addChild(symbol)
  } else {
    const letters = icons.text.write(picture.letters, LETTERS, look.letterHeight)
    letters.position.set(0, look.letterHeight * 0.065)
    icon.addChild(letters)
  }
  const lines = new Graphics()
  for (const line of [look.edge, look.border]) square(lines, line).stroke({ color: line.colour, width: line.width })
  icon.addChild(lines)
  return icon
}

type BadgeLook = NonNullable<ConditionIconLook['badge']>

/** The disc or pill of a Condition Icon's turns left, as a path; `icon` is the icon's centre. */
const badgeShape = (g: Graphics, { x, y, width, radius }: BadgeLook, icon: Point = { x: 0, y: 0 }) =>
  g.roundRect(icon.x + x - width / 2, icon.y + y - radius, width, 2 * radius, radius)

/** A Condition Icon's turns left, placed from the icon's centre. */
function turnsLeftBadge(look: BadgeLook, text: TokenText): Container {
  const { turns, x, y, radius, fill, ink, outlineWidth, letterHeight, maxWidth } = look
  const badge = new Container({ label: 'turnsLeft' })
  badge.addChild(badgeShape(new Graphics(), look).fill({ color: fill }).stroke({ color: ink, width: outlineWidth }))
  // Two digits fit; more are drawn smaller, to stay inside the badge.
  const number = text.write(turns, TURNS_LEFT, Math.min(letterHeight, maxWidth / textWidth(turns, TURNS_LEFT)))
  number.position.set(x, y + radius * 0.05)
  badge.addChild(number)
  return badge
}

const LABEL: Lettering = { font: MAP_FONT, ink: '#ffffff', outline: 0.18 }
const LETTERS: Lettering = { font: MAP_FONT, ink: '#ffffff' }
const TURNS_LEFT: Lettering = { font: MAP_NUMBER_FONT, ink: BADGE_INK }
let measuredWidths: number[] | undefined
/** Each letter's width as a share of its size, with a little spacing, measured once. */
const letterWidths = () => (measuredWidths ??= [...CONCENTRATION_WORD].map((ch) => textWidth(ch, LETTERS) + 0.08))

/**
 * The Concentration ring: a dark blue band on a thin white outline, with CONCENTRATION in bold white along it on two
 * opposite sides, on every Token size, readable or not, so it always looks the same. Never the spell or its duration.
 */
function concentrationRing({ at, width, outline }: { at: number; width: number; outline: number }, text: TokenText): Container {
  const ring = new Container({ label: 'concentrating' })
  const lines = new Graphics().circle(0, 0, at).stroke({ color: 0xffffff, width: outline, alpha: 0.9 })
  ring.addChild(circle(lines, 0, 0, at, true).stroke({ color: CONCENTRATION_BLUE, width }))
  const size = width * 0.72
  const words = new Container({ label: 'words' })
  const word = [...CONCENTRATION_WORD, ...CONCENTRATION_WORD]
  ringWords(at, letterWidths().map((w) => w * size)).forEach(({ angle, squeeze }, i) => {
    const letter = text.write(word[i], LETTERS, size)
    letter.position.set(Math.cos(angle) * at, Math.sin(angle) * at)
    // Facing outward: the letter's top points away from the Token.
    letter.rotation = angle + Math.PI / 2
    letter.scale.set(size * squeeze, size)
    words.addChild(letter)
  })
  ring.addChild(words)
  return ring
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

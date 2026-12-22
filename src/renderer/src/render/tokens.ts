import { CanvasTextMetrics, Container, Graphics, GraphicsContext, Sprite, Text, TextStyle, Texture } from 'pixi.js'
import type { DmTokenMarks, HealthMark, PlayerTokenView, Point, TokenConditionMark, TokenMarks } from '../../../core/types'
import type { FiveECondition } from '../../../core/conditions'
import { conditionIconBlob, tokenImageBlob } from './tokenImage'
import { CONCENTRATION_BLUE, CONCENTRATION_TURN_MS, CONCENTRATION_WORD, edgeWidth, markRings, ringWords } from './concentrationRing'
import { colour, INK, inked, labelFont, lookId, numberFont, onMapLook, plate, tokenColour } from './mapLook'
import { loadWoundArt } from './woundArt'
import { bakeWounds, type WoundArt } from './wounds'
import { conditionIconLayout, ICON_SHARE, MIN_ICON_SCREEN_PX, type IconRound } from './conditionIconLayout'
import { BADGE_FILL, BADGE_INK, BUILT_IN_ICON_BOX, BUILT_IN_ICONS, customLetters, ICON_BORDER_SHARE } from './conditionIcons'

declare global {
  interface Window {
    /** The screen's Token layer, for the e2e tests to read what it draws. */
    __tokenLayer?: TokenLayer
    /** The Wounds each Token wears right now, by id, at their Health Description; read by end-to-end tests. */
    __tokenWounds?: Record<string, HealthMark>
  }
}

/** A Token as drawn; the DM Screen fades the ones players cannot see, and adds the HP ring to its marks. */
export type DrawnToken = Omit<PlayerTokenView, 'marks'> & { faded?: boolean; marks?: TokenMarks | DmTokenMarks }

const BLOOD_RED = 0xc81e1e
/** The most screen pixels across a Token's Wounds are baked at. */
const MAX_WOUNDS_PX = 256

/**
 * Draws Tokens in Map pixels (ADR-0010): the Token Image in a circle, or a coloured circle, with the Token Label.
 * Labels are turned by `labelRotation` (radians) so players read them upright however the Player Viewport is turned.
 * Token Images load from the Project as they are needed; the layer redraws itself once one arrives. An image no
 * drawn Token uses any more, as when another Project is opened, is freed, and one that failed to load is tried again
 * the next time it is needed.
 */
export class TokenLayer {
  readonly view = new Container()
  /** Each Token's circle, filled white: where the Tokens are, for `FogLayer.clearOf`. */
  readonly discs = new Graphics()
  private readonly textures = new Map<string, Texture | 'loading' | 'failed'>()
  /** Each Token's baked Wounds, by Token id, with the Health Description and size they were baked at. */
  private readonly wounds = new Map<string, { key: string; texture: Texture | null }>()
  private woundArt: WoundArt | 'loading' | null = null
  private last: { tokens: DrawnToken[]; labelRotation: number; iconSize: IconSize } = { tokens: [], labelRotation: 0, iconSize: { square: 0, size: 0 } }
  /** The Concentration rings drawn now, turned each frame by `tick`. */
  private rings: Container[] = []
  /** Time on the clock that turns the Concentration rings, in ms. */
  private elapsed = 0
  private draws = 0
  /** The view scale (screen px per Map px) the Condition Icons were last sized for. */
  private iconScale = 1

  /** `iconSize`: the Square in Map px and the Condition Icon size, the least an icon is as a share of it (#206). */
  draw(tokens: DrawnToken[], labelRotation: number, iconSize: IconSize) {
    this.last = { tokens, labelRotation, iconSize }
    this.draws++
    this.rings = []
    this.iconScale = this.viewScale()
    for (const child of this.view.removeChildren()) child.destroy({ children: true })
    for (const token of tokens) this.view.addChild(this.drawToken(token, labelRotation))
    this.discs.clear()
    for (const token of tokens) this.discs.circle(token.centre.x, token.centre.y, token.diameterPx / 2)
    if (tokens.length > 0) this.discs.fill(0xffffff)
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
   * Condition Icon size. Wounds are baked for their size on screen, so Tokens whose Wounds now want another size are
   * drawn again too.
   */
  zoomed() {
    const scale = this.viewScale()
    const floor = (s: number) => MIN_ICON_SCREEN_PX / s
    const icons = this.last.tokens.some((t) => {
      if (!t.marks?.conditions?.length) return false
      const own = Math.max((t.diameterPx / 2) * ICON_SHARE, this.last.iconSize.size * this.last.iconSize.square)
      return Math.abs(Math.max(own, floor(scale)) - Math.max(own, floor(this.iconScale))) > own * 0.02
    })
    const wounds = this.last.tokens.some((t) => {
      const health = t.marks?.health
      const baked = this.wounds.get(t.id)
      return !!health && !!baked && baked.key !== this.woundsBake(health, t.diameterPx).key
    })
    if (icons || wounds) this.draw(this.last.tokens, this.last.labelRotation, this.last.iconSize)
  }

  /** Screen (CSS) px per Map px, from the zoom of the containers this layer is drawn in. */
  private viewScale(): number {
    let scale = 1
    for (let at: Container | null = this.view; at; at = at.parent) scale *= Math.abs(at.scale.x) || 1
    return scale
  }

  /** Moves Tokens already drawn to new centres, by id, as they travel their Path on Send (ADR-0026). */
  moveTo(centres: Map<string, Point>) {
    this.last.tokens = this.last.tokens.map((t) => ({ ...t, centre: centres.get(t.id) ?? t.centre }))
    this.last.tokens.forEach((t, i) => this.view.children[i]?.position.set(t.centre.x, t.centre.y))
    this.discs.clear()
    for (const t of this.last.tokens) this.discs.circle(t.centre.x, t.centre.y, t.diameterPx / 2)
    if (this.last.tokens.length > 0) this.discs.fill(0xffffff)
  }

  /**
   * Moves the clock on by `deltaMS`, once a frame: the Concentration rings turn clockwise, one full turn every 20 s,
   * whatever is redrawn. Only each ring's container turns; no Token is drawn again.
   */
  tick(deltaMS: number) {
    this.elapsed += deltaMS
    for (const ring of this.rings) ring.rotation = this.spin()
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
        word: (ring.getChildByLabel('words')?.children ?? []).map((t) => (t as Text).text).join(''),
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
      // The first child of an icon is its disc.
      iconDiameters: this.view.children.map((token) => token.getChildByLabel('marks')?.getChildByLabel('conditionIcons')?.children[0]?.children[0]?.getLocalBounds().width ?? null),
      wounds: Object.fromEntries([...this.wounds].map(([id, baked]) => [id, baked.key])),
    }
  }

  private spin() {
    return (this.elapsed / CONCENTRATION_TURN_MS) * 2 * Math.PI
  }

  /** Sets just the label rotation, as the Player Viewport eases round. */
  turnLabels(labelRotation: number) {
    this.last.labelRotation = labelRotation
    for (const child of this.view.children) {
      for (const name of ['label', 'marks']) {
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
   * A Token's Wounds, baked once per Health Description and size on screen and kept until either changes. Null while
   * the art is loading; the layer redraws itself once it arrives.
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
    const { key, size } = this.woundsBake(health, diameterPx)
    const baked = this.wounds.get(tokenId)
    if (baked?.key === key) return baked.texture
    baked?.texture?.destroy(true)
    const pixels = bakeWounds(tokenId, health, size, this.woundArt)
    let texture: Texture | null = null
    if (pixels) {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(pixels.data), size, size), 0, 0)
      texture = Texture.from(canvas)
    }
    this.wounds.set(tokenId, { key, texture })
    return texture
  }

  /** The size a Token's Wounds are baked at for its size on screen now, and the key of that bake. */
  private woundsBake(health: HealthMark, diameterPx: number): { key: string; size: number } {
    const size = woundsSize(diameterPx * this.screenScale())
    return { key: `${health}|${size}`, size }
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
    const ring = edgeWidth(r)
    const own = tokenColour(token.colour)
    const forged = lookId() === 'c'
    // C: a dark body, its colour in a band along the edge.
    const band = forged ? Math.max(2, r * 0.17) : ring
    const disc = new Graphics().circle(0, 0, r).fill({ color: forged ? 0x1e1e2e : own })
    group.addChild(disc)
    if (texture) {
      const sprite = new Sprite(texture)
      sprite.anchor.set(0.5)
      const scale = (2 * r) / Math.min(texture.width, texture.height)
      sprite.scale.set(scale)
      const mask = new Graphics().circle(0, 0, forged ? r - band : r - ring / 2).fill(0xffffff)
      sprite.mask = mask
      group.addChild(sprite, mask)
    }
    // Wounds, above the Token Image or plain circle and below its border, label and marks.
    const woundTexture = token.marks?.health ? this.woundTexture(token.id, token.marks.health, token.diameterPx) : null
    if (woundTexture) {
      const wounds = new Sprite({ texture: woundTexture, label: 'wounds' })
      wounds.anchor.set(0.5)
      wounds.setSize(2 * r)
      group.addChild(wounds)
    }
    if (forged) {
      group.addChild(
        new Graphics()
          .circle(0, 0, r - band / 2).stroke({ color: own, width: band })
          .circle(0, 0, r - band).stroke({ color: INK, width: ring * 0.5 })
          .circle(0, 0, r).stroke({ color: INK, width: ring * 0.9 }),
      )
    } else if (inked()) {
      group.addChild(
        new Graphics()
          .circle(0, 0, r - ring * 0.5).stroke({ color: texture ? own : 0xffffff, width: ring * 1.1 })
          .circle(0, 0, r + ring * 0.25).stroke({ color: INK, width: ring * 0.7 }),
      )
      if (texture) group.addChild(new Graphics().circle(0, 0, r - ring * 1.15).stroke({ color: INK, width: ring * 0.4 }))
    } else group.addChild(new Graphics().circle(0, 0, r).stroke({ color: texture ? own : 0xffffff, width: ring, alpha: 0.95 }))
    if (token.marks) {
      // PROTOTYPE: only one Combatant has the turn; a Token labelled "Turn" shows the ring as well.
      const concentration = drawMarks(group, token.label === 'Turn' ? { ...token.marks, active: true } : token.marks, r, labelRotation, {
        viewScale: this.iconScale,
        ...this.last.iconSize,
        upload: (id) => this.texture(id, conditionIconBlob),
      })
      if (concentration) {
        concentration.rotation = this.spin()
        this.rings.push(concentration)
      }
    }

    if (token.label) {
      // On an image the label sits low so the picture stays readable; on a plain circle it fills the middle.
      const fontSize = Math.max(6, Math.min(r * (texture ? 0.55 : 0.8), r * 1.6 / Math.max(1, token.label.length * 0.6)))
      const text = new Text({
        text: token.label,
        style: { fill: 0xffffff, fontSize, fontFamily: labelFont(), fontWeight: '700', stroke: { color: inked() ? INK : 0x000000, width: forged ? 0 : fontSize * (inked() ? 0.26 : 0.18), join: 'round' } },
      })
      text.anchor.set(0.5)
      const holder = new Container({ label: 'label' })
      holder.rotation = labelRotation
      // C: on a picture, a nameplate across the lower edge.
      const written = forged && texture ? plate(text, own, fontSize) : text
      written.position.set(0, texture ? r * (forged ? 0.72 : 0.55) : 0)
      holder.addChild(written)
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
 * A Combatant's marks (ADR-0013): the DM's HP ring, the Concentration ring, a gold halo on its turn outside them, and,
 * turned like the Token Label so they read upright, the Dead cross and the Condition Icons above them all. Its Health
 * Description shows as Wounds, drawn under these. Returns the Concentration ring, for `TokenLayer` to turn.
 */
function drawMarks(group: Container, marks: TokenMarks | DmTokenMarks, r: number, labelRotation: number, icons: IconSource): Container | null {
  const dead = marks.health === 'Dead'
  const rings = markRings(r, { hpRing: 'hp' in marks, concentrating: !!marks.concentrating })
  if ('hp' in marks && rings.hp) {
    const { at, width } = rings.hp
    const share = marks.hp.max > 0 ? Math.max(0, Math.min(1, marks.hp.current / marks.hp.max)) : 0
    const hpRing = new Graphics({ label: 'hpRing' }).circle(0, 0, at).stroke({ color: 0x000000, width, alpha: 0.55 })
    if (share > 0) {
      const colour = share > 0.5 ? 0x3ccf5a : share > 0.2 ? 0xf0a020 : BLOOD_RED
      hpRing.arc(0, 0, at, -Math.PI / 2, -Math.PI / 2 + share * 2 * Math.PI).stroke({ color: colour, width })
    }
    group.addChild(hpRing)
  }
  const concentration = rings.concentration ? concentrationRing(rings.concentration) : null
  if (concentration) group.addChild(concentration)
  if (marks.active) {
    const { at, width } = rings.halo
    const turn = new Graphics({ label: 'turn' })
    if (inked()) turn.circle(0, 0, at).stroke({ color: INK, width: width * 1.9 })
    turn.circle(0, 0, at).stroke({ color: colour('turn'), width })
    if (lookId() === 'c') {
      // Four points outward on the diagonals: the turn reads by shape, not only by colour.
      for (const a of [1, 3, 5, 7].map((n) => (n * Math.PI) / 4)) {
        const out = at + width / 2 + r * 0.3
        const base = at + width * 0.2
        const half = (r * 0.2) / base
        turn
          .poly([Math.cos(a) * out, Math.sin(a) * out, Math.cos(a + half) * base, Math.sin(a + half) * base, Math.cos(a - half) * base, Math.sin(a - half) * base])
          .fill({ color: colour('turn') })
          .stroke({ color: INK, width: width * 0.45, alignment: 0, join: 'round' })
      }
      turn.circle(0, 0, at).stroke({ color: colour('turn'), width })
    }
    group.addChild(turn)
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
  const conditions = marks.conditions ?? []
  if (conditions.length) {
    const edge = rings.hp ? rings.hp.at + rings.hp.width / 2 : r + edgeWidth(r) / 2
    const { diameter, places } = conditionIconLayout(conditions.length, { r, edge, ringAt: rings.concentration?.at, viewScale: icons.viewScale, square: icons.square, size: icons.size })
    const row = new Container({ label: 'conditionIcons' })
    conditions.forEach((c, i) => {
      const icon = conditionIcon(c, diameter, icons)
      icon.position.set(places[i].x, places[i].y)
      row.addChild(icon)
    })
    turned.addChild(row)
  }
  group.addChild(turned)
  return concentration
}

/** The Square in Map px, and the Condition Icon size as a share of it (#206). */
type IconSize = Pick<IconRound, 'square' | 'size'>

/** Where Condition Icons come from as a Token is drawn: the view scale, and uploaded images (null while loading). */
interface IconSource extends IconSize {
  viewScale: number
  upload: (iconId: string) => Texture | null
}

/** Each built-in symbol's shapes, parsed once and shared by every icon that draws it. */
const builtInShapes = new Map<FiveECondition, GraphicsContext>()
const builtInShape = (condition: FiveECondition) => {
  let shape = builtInShapes.get(condition)
  if (!shape) {
    const box = BUILT_IN_ICON_BOX
    shape = new GraphicsContext().svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${box} ${box}"><path fill="#fff" d="${BUILT_IN_ICONS[condition].path}"/></svg>`)
    builtInShapes.set(condition, shape)
  }
  return shape
}

/**
 * One Condition Icon, `d` across and centred on its place (ADR-0032): an uploaded image, the built-in white symbol on
 * a dark disc, or an imageless Custom Condition's two letters on a dark purple disc; a white border round each, the
 * same in every Theme, and its turns left as a number badge at its lower right.
 */
function conditionIcon(c: TokenConditionMark, d: number, icons: IconSource): Container {
  const rr = d / 2
  const upload = c.icon ? icons.upload(c.icon) : null
  const picture = c.icon ? 'upload' : c.kind === '5e' ? 'built-in' : 'letters'
  const name = c.kind === '5e' ? c.condition : c.name
  const icon = new Container({ label: `conditionIcon:${name}:${picture}${c.turnsLeft !== null ? `:${c.turnsLeft}` : ''}` })
  // C: a square tile, so an icon is never taken for a small Token.
  const outline = (g: Graphics, grow = 0) => (lookId() === 'c' ? g.roundRect(-rr * 0.92 - grow, -rr * 0.92 - grow, rr * 1.84 + 2 * grow, rr * 1.84 + 2 * grow, rr * 0.4 + grow) : g.circle(0, 0, rr + grow))
  icon.addChild(outline(new Graphics()).fill({ color: colour(c.kind === 'custom' && !c.icon ? 'customDisc' : 'iconDisc') }))
  if (inked()) icon.addChild(outline(new Graphics(), d * ICON_BORDER_SHARE * 0.7).stroke({ color: INK, width: d * ICON_BORDER_SHARE }))
  if (upload) {
    const sprite = new Sprite(upload)
    sprite.anchor.set(0.5)
    sprite.setSize(d)
    const mask = outline(new Graphics()).fill(0xffffff)
    sprite.mask = mask
    icon.addChild(sprite, mask)
  } else if (c.kind === '5e') {
    // The symbol fills the disc inside its border.
    const symbol = new Graphics(builtInShape(c.condition))
    const scale = (d * 0.66) / BUILT_IN_ICON_BOX
    symbol.scale.set(scale)
    symbol.position.set((-BUILT_IN_ICON_BOX * scale) / 2, (-BUILT_IN_ICON_BOX * scale) / 2)
    icon.addChild(symbol)
  } else if (!c.icon) {
    const letters = new Text({ text: customLetters(c.name), style: LETTER_STYLE })
    letters.anchor.set(0.5)
    letters.scale.set((d * 0.46) / LETTER_PX)
    letters.position.set(0, d * 0.03)
    icon.addChild(letters)
  }
  icon.addChild(outline(new Graphics()).stroke({ color: 0xffffff, width: d * ICON_BORDER_SHARE * (lookId() === 'c' ? 0.75 : 1) }))
  if (c.turnsLeft !== null) {
    const b = d * 0.27
    const at = rr * 0.72
    const badge = new Container({ label: 'turnsLeft' })
    badge.addChild(new Graphics().circle(at, at, b).fill({ color: BADGE_FILL }).stroke({ color: BADGE_INK, width: Math.max(0.4, d * 0.04) }))
    const number = new Text({ text: String(c.turnsLeft), style: BADGE_STYLE })
    number.anchor.set(0.5)
    number.scale.set((b * 1.45) / LETTER_PX)
    number.position.set(at, at + b * 0.05)
    badge.addChild(number)
    icon.addChild(badge)
  }
  return icon
}

/** Letters are drawn at this size and scaled down, so they stay sharp when the Map is zoomed in. */
const LETTER_PX = 32
const LETTER_STYLE = new TextStyle({ fill: 0xffffff, fontSize: LETTER_PX, fontFamily: 'system-ui, sans-serif', fontWeight: '700' })
const BADGE_STYLE = new TextStyle({ fill: BADGE_INK, fontSize: LETTER_PX, fontFamily: 'system-ui, sans-serif', fontWeight: '800' })
let measuredWidths: number[] | undefined
onMapLook(() => {
  LETTER_STYLE.fontFamily = labelFont()
  BADGE_STYLE.fontFamily = numberFont()
  measuredWidths = undefined
})
/** Each letter's width at LETTER_PX, with a little spacing, measured once. */
const letterWidths = () => (measuredWidths ??= [...CONCENTRATION_WORD].map((ch) => CanvasTextMetrics.measureText(ch, LETTER_STYLE).width + LETTER_PX * 0.08))

/**
 * The Concentration ring: a dark blue band on a thin white outline, with CONCENTRATION in bold white along it on two
 * opposite sides, on every Token size, readable or not, so it always looks the same. Never the spell or its duration.
 */
function concentrationRing({ at, width, outline }: { at: number; width: number; outline: number }): Container {
  const ring = new Container({ label: 'concentrating' })
  if (inked()) ring.addChild(new Graphics().circle(0, 0, at).stroke({ color: INK, width: outline + (outline - width) * 1.6 }))
  ring.addChild(new Graphics().circle(0, 0, at).stroke({ color: 0xffffff, width: outline, alpha: 0.9 }).circle(0, 0, at).stroke({ color: CONCENTRATION_BLUE, width }))
  const scale = (width * 0.72) / LETTER_PX
  const words = new Container({ label: 'words' })
  const word = [...CONCENTRATION_WORD, ...CONCENTRATION_WORD]
  ringWords(at, letterWidths().map((w) => w * scale)).forEach(({ angle, squeeze }, i) => {
    const letter = new Text({ text: word[i], style: LETTER_STYLE })
    letter.anchor.set(0.5)
    letter.position.set(Math.cos(angle) * at, Math.sin(angle) * at)
    // Facing outward: the letter's top points away from the Token.
    letter.rotation = angle + Math.PI / 2
    letter.scale.set(scale * squeeze, scale)
    words.addChild(letter)
  })
  ring.addChild(words)
  return ring
}

/** The size Wounds are baked at for a Token this many screen pixels across: the next power of two, within limits. */
function woundsSize(screenPx: number): number {
  return Math.min(MAX_WOUNDS_PX, Math.max(16, 2 ** Math.ceil(Math.log2(Math.max(1, screenPx)))))
}

async function loadTexture(blob: Promise<Blob>): Promise<Texture> {
  const bitmap = await createImageBitmap(await blob)
  return Texture.from(bitmap)
}

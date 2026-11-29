import { CanvasTextMetrics, Container, Graphics, Sprite, Text, TextStyle, Texture } from 'pixi.js'
import type { DmTokenMarks, PlayerTokenView, Point, TokenMarks } from '../../../core/types'
import { tokenImageBlob } from './tokenImage'
import { CONCENTRATION_BLUE, CONCENTRATION_TURN_MS, CONCENTRATION_WORD, edgeWidth, markRings, ringWords } from './concentrationRing'

declare global {
  interface Window {
    /** The screen's Token layer, for the e2e tests to read what it draws. */
    __tokenLayer?: TokenLayer
  }
}

/** A Token as drawn; the DM Screen fades the ones players cannot see, and adds the HP ring to its marks. */
export type DrawnToken = Omit<PlayerTokenView, 'marks'> & { faded?: boolean; marks?: TokenMarks | DmTokenMarks }

const TURN_GOLD = 0xffc83d
const BLOOD_RED = 0xc81e1e
const CONDITION_DOT = 0xb36bff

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
  private last: { tokens: DrawnToken[]; labelRotation: number } = { tokens: [], labelRotation: 0 }
  /** The Concentration rings drawn now, turned each frame by `tick`. */
  private rings: Container[] = []
  /** Time on the clock that turns the Concentration rings, in ms. */
  private elapsed = 0
  private draws = 0

  draw(tokens: DrawnToken[], labelRotation = 0) {
    this.last = { tokens, labelRotation }
    this.draws++
    this.rings = []
    for (const child of this.view.removeChildren()) child.destroy({ children: true })
    for (const token of tokens) this.view.addChild(this.drawToken(token, labelRotation))
    this.discs.clear()
    for (const token of tokens) this.discs.circle(token.centre.x, token.centre.y, token.diameterPx / 2)
    if (tokens.length > 0) this.discs.fill(0xffffff)
    this.freeUnused(new Set(tokens.flatMap((t) => (t.imageId ? [t.imageId] : []))))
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

  /** What is drawn, for the e2e tests: how often the Tokens were drawn, the Concentration rings and every mark's label. */
  inspect(): { draws: number; rings: { rotation: number; word: string }[]; labels: string[] } {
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

  private drawToken(token: DrawnToken, labelRotation: number): Container {
    const r = token.diameterPx / 2
    const group = new Container()
    group.position.set(token.centre.x, token.centre.y)
    group.alpha = token.faded ? 0.45 : 1
    const texture = token.imageId ? this.texture(token.imageId) : null
    const ring = edgeWidth(r)
    const disc = new Graphics().circle(0, 0, r).fill({ color: token.colour })
    group.addChild(disc)
    if (texture) {
      const sprite = new Sprite(texture)
      sprite.anchor.set(0.5)
      const scale = (2 * r) / Math.min(texture.width, texture.height)
      sprite.scale.set(scale)
      const mask = new Graphics().circle(0, 0, r - ring / 2).fill(0xffffff)
      sprite.mask = mask
      group.addChild(sprite, mask)
    }
    group.addChild(new Graphics().circle(0, 0, r).stroke({ color: texture ? token.colour : 0xffffff, width: ring, alpha: 0.95 }))
    if (token.marks) {
      const concentration = drawMarks(group, token.marks, r, labelRotation)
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
        style: { fill: 0xffffff, fontSize, fontFamily: 'system-ui, sans-serif', fontWeight: '700', stroke: { color: 0x000000, width: fontSize * 0.18 } },
      })
      text.anchor.set(0.5)
      const holder = new Container({ label: 'label' })
      holder.rotation = labelRotation
      text.position.set(0, texture ? r * 0.55 : 0)
      holder.addChild(text)
      group.addChild(holder)
    }
    return group
  }

  private texture(imageId: string): Texture | null {
    const known = this.textures.get(imageId)
    if (known instanceof Texture) return known
    if (known) return null
    this.textures.set(imageId, 'loading')
    void loadTokenTexture(imageId).then(
      (texture) => {
        // Freed while loading: no Token needs it any more.
        if (this.textures.get(imageId) !== 'loading') return texture.destroy(true)
        this.textures.set(imageId, texture)
        this.draw(this.last.tokens, this.last.labelRotation)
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
 * turned like the Token Label so they read upright, the Dead cross, the Bloodied (one drop) or Looking Rough (two
 * drops) badge and the Condition dots. Returns the Concentration ring, for `TokenLayer` to turn.
 */
function drawMarks(group: Container, marks: TokenMarks | DmTokenMarks, r: number, labelRotation: number): Container | null {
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
    group.addChild(new Graphics({ label: 'turn' }).circle(0, 0, rings.halo.at).stroke({ color: TURN_GOLD, width: rings.halo.width }))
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
  } else if (marks.health) {
    turned.addChild(healthBadge(marks.health === 'Bloodied' ? 1 : 2, r))
  }
  const conditions = 'conditions' in marks ? marks.conditions : []
  if (conditions.length) {
    const dot = Math.max(2, r * 0.12)
    const shown = conditions.slice(0, 6)
    const dots = new Graphics({ label: 'conditions' })
    shown.forEach((_, i) => {
      dots.circle((i - (shown.length - 1) / 2) * dot * 2.6, -r + dot * 0.2, dot)
    })
    dots.fill({ color: CONDITION_DOT }).stroke({ color: 0xffffff, width: Math.max(1, dot * 0.35) })
    turned.addChild(dots)
  }
  group.addChild(turned)
  return concentration
}

/** Letters are drawn at this size and scaled down, so they stay sharp when the Map is zoomed in. */
const LETTER_PX = 32
const LETTER_STYLE = new TextStyle({ fill: 0xffffff, fontSize: LETTER_PX, fontFamily: 'system-ui, sans-serif', fontWeight: '700' })
let letterWidths: number[] | undefined
/** Each letter's width at LETTER_PX, with a little spacing, measured once. */
const LETTER_WIDTHS = () => (letterWidths ??= [...CONCENTRATION_WORD].map((ch) => CanvasTextMetrics.measureText(ch, LETTER_STYLE).width + LETTER_PX * 0.08))

/**
 * The Concentration ring: a dark blue band on a thin white outline, with CONCENTRATION in bold white along it on two
 * opposite sides, on every Token size, readable or not, so it always looks the same. Never the spell or its duration.
 */
function concentrationRing({ at, width, outline }: { at: number; width: number; outline: number }): Container {
  const ring = new Container({ label: 'concentrating' })
  ring.addChild(new Graphics().circle(0, 0, at).stroke({ color: 0xffffff, width: outline, alpha: 0.9 }).circle(0, 0, at).stroke({ color: CONCENTRATION_BLUE, width }))
  const scale = (width * 0.72) / LETTER_PX
  const words = new Container({ label: 'words' })
  const word = [...CONCENTRATION_WORD, ...CONCENTRATION_WORD]
  ringWords(at, LETTER_WIDTHS().map((w) => w * scale)).forEach(({ angle, squeeze }, i) => {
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

/** A round badge at the Token's upper right with one drop (Bloodied) or two (Looking Rough). */
function healthBadge(drops: 1 | 2, r: number): Graphics {
  const size = Math.max(5, r * 0.34)
  const badge = new Graphics({ label: drops === 1 ? 'bloodied' : 'lookingRough' })
  const cx = r * 0.72
  const cy = -r * 0.72
  badge.circle(cx, cy, size).fill({ color: 0xffffff }).stroke({ color: BLOOD_RED, width: Math.max(1, size * 0.18) })
  const dropR = size * (drops === 1 ? 0.42 : 0.32)
  const xs = drops === 1 ? [cx] : [cx - size * 0.36, cx + size * 0.36]
  for (const x of xs) {
    const y = cy + dropR * 0.45
    // A drop: a circle with a point on top.
    badge.moveTo(x, y - dropR * 2.1).lineTo(x + dropR * 0.95, y - dropR * 0.3).arc(x, y, dropR, -0.3, Math.PI + 0.3).lineTo(x, y - dropR * 2.1).fill({ color: BLOOD_RED })
  }
  return badge
}

async function loadTokenTexture(imageId: string): Promise<Texture> {
  const bitmap = await createImageBitmap(await tokenImageBlob(imageId))
  return Texture.from(bitmap)
}

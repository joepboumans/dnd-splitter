import { Container, Graphics, Sprite, Text, Texture } from 'pixi.js'
import type { DmTokenMarks, HealthMark, PlayerTokenView, Point, TokenMarks } from '../../../core/types'
import { tokenImageBlob } from './tokenImage'
import { loadWoundArt } from './woundArt'
import { bakeWounds, type WoundArt } from './wounds'

declare global {
  interface Window {
    /** The Wounds each Token wears right now, by id, at their Health Description; read by end-to-end tests. */
    __tokenWounds?: Record<string, HealthMark>
  }
}

/** A Token as drawn; the DM Screen fades the ones players cannot see, and adds the HP ring to its marks. */
export type DrawnToken = Omit<PlayerTokenView, 'marks'> & { faded?: boolean; marks?: TokenMarks | DmTokenMarks }

const TURN_GOLD = 0xffc83d
const BLOOD_RED = 0xc81e1e
const CONDITION_DOT = 0xb36bff
const CONCENTRATION_BLUE = 0x3a6fd8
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
  private last: { tokens: DrawnToken[]; labelRotation: number } = { tokens: [], labelRotation: 0 }

  draw(tokens: DrawnToken[], labelRotation = 0) {
    this.last = { tokens, labelRotation }
    for (const child of this.view.removeChildren()) child.destroy({ children: true })
    for (const token of tokens) this.view.addChild(this.drawToken(token, labelRotation))
    this.discs.clear()
    for (const token of tokens) this.discs.circle(token.centre.x, token.centre.y, token.diameterPx / 2)
    if (tokens.length > 0) this.discs.fill(0xffffff)
    this.freeUnused(new Set(tokens.flatMap((t) => (t.imageId ? [t.imageId] : []))))
    this.freeWounds(new Set(tokens.flatMap((t) => (t.marks?.health ? [t.id] : []))))
    window.__tokenWounds = Object.fromEntries(
      tokens.flatMap((t) => (t.marks?.health && this.wounds.get(t.id)?.texture ? [[t.id, t.marks.health]] : [])),
    )
  }

  /** Moves Tokens already drawn to new centres, by id, as they travel their Path on Send (ADR-0026). */
  moveTo(centres: Map<string, Point>) {
    this.last.tokens = this.last.tokens.map((t) => ({ ...t, centre: centres.get(t.id) ?? t.centre }))
    this.last.tokens.forEach((t, i) => this.view.children[i]?.position.set(t.centre.x, t.centre.y))
    this.discs.clear()
    for (const t of this.last.tokens) this.discs.circle(t.centre.x, t.centre.y, t.diameterPx / 2)
    if (this.last.tokens.length > 0) this.discs.fill(0xffffff)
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
        this.draw(this.last.tokens, this.last.labelRotation)
      })
    }
    if (this.woundArt === 'loading') return null
    const size = woundsSize(diameterPx * this.screenScale())
    const key = `${health}|${size}`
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

  /** Screen pixels per Map pixel, from the zoom of the containers this layer is drawn in. */
  private screenScale(): number {
    let scale = window.devicePixelRatio || 1
    for (let at: Container | null = this.view; at; at = at.parent) scale *= Math.abs(at.scale.x) || 1
    return scale
  }

  private drawToken(token: DrawnToken, labelRotation: number): Container {
    const r = token.diameterPx / 2
    const group = new Container()
    group.position.set(token.centre.x, token.centre.y)
    group.alpha = token.faded ? 0.45 : 1
    const texture = token.imageId ? this.texture(token.imageId) : null
    const ring = Math.max(1.5, r * 0.08)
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
    // Wounds, above the Token Image or plain circle and below its border, label and marks.
    const woundTexture = token.marks?.health ? this.woundTexture(token.id, token.marks.health, token.diameterPx) : null
    if (woundTexture) {
      const wounds = new Sprite({ texture: woundTexture, label: 'wounds' })
      wounds.anchor.set(0.5)
      wounds.setSize(2 * r)
      group.addChild(wounds)
    }
    group.addChild(new Graphics().circle(0, 0, r).stroke({ color: texture ? token.colour : 0xffffff, width: ring, alpha: 0.95 }))
    if (token.marks) drawMarks(group, token.marks, r, ring, labelRotation)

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
 * A Combatant's marks (ADR-0013): a gold halo on its turn, the DM's HP ring, and, turned like the Token Label so they
 * read upright, the Dead cross, the Condition dots and the Concentrating symbol. Its Health Description shows as Wounds,
 * drawn under these.
 */
function drawMarks(group: Container, marks: TokenMarks | DmTokenMarks, r: number, ring: number, labelRotation: number) {
  const dead = marks.health === 'Dead'
  if ('hp' in marks) {
    const at = r + ring * 1.5
    const width = Math.max(2, ring * 1.4)
    const share = marks.hp.max > 0 ? Math.max(0, Math.min(1, marks.hp.current / marks.hp.max)) : 0
    const hpRing = new Graphics({ label: 'hpRing' }).circle(0, 0, at).stroke({ color: 0x000000, width, alpha: 0.55 })
    if (share > 0) {
      const colour = share > 0.5 ? 0x3ccf5a : share > 0.2 ? 0xf0a020 : BLOOD_RED
      hpRing.arc(0, 0, at, -Math.PI / 2, -Math.PI / 2 + share * 2 * Math.PI).stroke({ color: colour, width })
    }
    group.addChild(hpRing)
  }
  if (marks.active) {
    const at = r + ring * ('hp' in marks ? 4 : 1.8)
    group.addChild(new Graphics({ label: 'turn' }).circle(0, 0, at).stroke({ color: TURN_GOLD, width: Math.max(2.5, ring * 1.6) }))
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
  if (marks.concentrating) turned.addChild(concentrationBadge(r))
  group.addChild(turned)
}

/** The Concentrating symbol at the Token's upper left: two rings, never the spell or its duration. */
function concentrationBadge(r: number): Graphics {
  const size = Math.max(5, r * 0.3)
  const cx = -r * 0.72
  const cy = -r * 0.72
  return new Graphics({ label: 'concentrating' })
    .circle(cx, cy, size)
    .fill({ color: CONCENTRATION_BLUE })
    .stroke({ color: 0xffffff, width: Math.max(1, size * 0.18) })
    .circle(cx, cy, size * 0.45)
    .stroke({ color: 0xffffff, width: Math.max(1, size * 0.22) })
}

/** The size Wounds are baked at for a Token this many screen pixels across: the next power of two, within limits. */
function woundsSize(screenPx: number): number {
  return Math.min(MAX_WOUNDS_PX, Math.max(16, 2 ** Math.ceil(Math.log2(Math.max(1, screenPx)))))
}

async function loadTokenTexture(imageId: string): Promise<Texture> {
  const bitmap = await createImageBitmap(await tokenImageBlob(imageId))
  return Texture.from(bitmap)
}

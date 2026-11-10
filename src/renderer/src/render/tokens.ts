import { Container, Graphics, Sprite, Text, Texture } from 'pixi.js'
import type { PlayerTokenView } from '../../../core/types'
import { api } from '../api'

/** A Token as drawn; the DM Screen fades the ones players cannot see. */
export type DrawnToken = PlayerTokenView & { faded?: boolean }

/**
 * Draws Tokens in Map pixels (ADR-0010): the Token Image in a circle, or a coloured circle, with the Token Label.
 * Labels are turned by `labelRotation` (radians) so players read them upright however the Player Viewport is turned.
 * Token Images load from the Project as they are needed; the layer redraws itself once one arrives. An image no
 * drawn Token uses any more, as when another Project is opened, is freed, and one that failed to load is tried again
 * the next time it is needed.
 */
export class TokenLayer {
  readonly view = new Container()
  private readonly textures = new Map<string, Texture | 'loading' | 'failed'>()
  private last: { tokens: DrawnToken[]; labelRotation: number } = { tokens: [], labelRotation: 0 }

  draw(tokens: DrawnToken[], labelRotation = 0) {
    this.last = { tokens, labelRotation }
    for (const child of this.view.removeChildren()) child.destroy({ children: true })
    for (const token of tokens) this.view.addChild(this.drawToken(token, labelRotation))
    this.freeUnused(new Set(tokens.flatMap((t) => (t.imageId ? [t.imageId] : []))))
  }

  /** Sets just the label rotation, as the Player Viewport eases round. */
  turnLabels(labelRotation: number) {
    this.last.labelRotation = labelRotation
    for (const child of this.view.children) {
      const label = child.getChildByLabel('label')
      if (label) label.rotation = labelRotation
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
    group.addChild(new Graphics().circle(0, 0, r).stroke({ color: texture ? token.colour : 0xffffff, width: ring, alpha: 0.95 }))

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

async function loadTokenTexture(imageId: string): Promise<Texture> {
  const response = await api.tokenImage(imageId)
  if (!response.ok) throw new Error(response.error)
  const bitmap = await createImageBitmap(new Blob([response.bytes as BlobPart], { type: 'image/webp' }))
  return Texture.from(bitmap)
}

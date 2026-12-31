// What is written on Tokens, and the symbols of their Condition Icons (#502). Each text is drawn for its size on the screen, so
// it is as sharp there as the page's own text at every zoom: a picture of one size, made larger or smaller, is blurry or ragged.
import { CanvasTextMetrics, ImageSource, Sprite, Texture, type Container } from 'pixi.js'

/** How a text looks: its font, the colour of its letters, and how wide the black line round them is, as a share of its size. */
export interface Lettering {
  font: string
  ink: string
  outline?: number
}
/** The same for a symbol. Its text is an SVG path in a square `box` this large, and its size is that of the box. */
export interface Tracing {
  box: number
  ink: string
}

/** How many pixels a picture of a text has for each one of the screen: with twice as many, letters keep their shape between pixels and as they turn. */
const FINENESS = 2
/** The most pixels tall a text is drawn: any taller, one letter fills the window. */
const MAX_PX = 1024
/** The same where it is not seen, as large ones take much memory. */
const MAX_UNSEEN_PX = 256
/** The size texts are measured at, in pixels. */
const MEASURED_PX = 32
/** Round each picture, so its edges fade out like those of its letters, in pixels. */
const MARGIN_PX = 2

const fontAt = (font: string, px: number) => `700 ${px}px ${font}`

let measuring: OffscreenCanvasRenderingContext2D | undefined
/** How wide a text is with the line round it, as a share of its size. */
export function textWidth(text: string, { font, outline = 0 }: Lettering): number {
  measuring ??= new OffscreenCanvas(1, 1).getContext('2d')!
  measuring.font = fontAt(font, MEASURED_PX)
  return measuring.measureText(text).width / MEASURED_PX + outline
}

/** A text on a Token, its middle at its own position. Its scale is its size. */
export class Writing extends Sprite {
  constructor(
    readonly text: string,
    readonly lettering: Lettering | Tracing,
    /** How tall it is, as a font size in Map pixels. */
    readonly size: number,
    picture: Texture,
  ) {
    super({ texture: picture, anchor: 0.5, scale: size, label: '' })
  }
}

/**
 * Writes on Tokens. A text drawn before, for about the same size, is not drawn again, however often the Tokens are: `sharpen`
 * does that once they and the view stand still.
 */
export class TokenText {
  /** The pictures of each text, by how many pixels tall they are. */
  private readonly pictures = new Map<string, Map<number, Texture>>()
  private writings: Writing[] = []
  private screenScale = 1

  /** Call it before all Tokens are drawn again, with how many pixels of the screen a Map pixel is across. */
  startOver(screenScale: number) {
    this.writings = []
    this.screenScale = screenScale
  }

  /** Writes a text `size` Map pixels tall, to put on a Token. */
  write(text: string, lettering: Lettering | Tracing, size: number): Writing {
    const wanted = this.pixelsFor(size, true)
    // Whether it is in the window is not known yet, so one drawn now is small.
    let px = this.pixelsFor(size, false)
    // The nearest there is, unless it is so far off that it would show and a new one would be nearer.
    let off = Math.max(2, wanted / px)
    for (const drawn of this.picturesOf(text, lettering).keys()) {
      const by = Math.max(drawn / wanted, wanted / drawn)
      if (by <= off) [px, off] = [drawn, by]
    }
    const writing = new Writing(text, lettering, size, this.picture(text, lettering, px))
    this.writings.push(writing)
    return writing
  }

  /** Draws each text for its size on the screen now, where it was drawn for another, and frees the pictures none uses any more. */
  sharpen(screenScale: number) {
    this.screenScale = screenScale
    const used = new Set<Texture>()
    for (const writing of this.writings) {
      const { text, lettering, size } = writing
      writing.texture = this.picture(text, lettering, this.pixelsFor(size, inWindow(writing)))
      used.add(writing.texture)
    }
    for (const [key, sizes] of this.pictures) {
      for (const [px, picture] of sizes) {
        if (used.has(picture)) continue
        picture.destroy(true)
        sizes.delete(px)
      }
      if (!sizes.size) this.pictures.delete(key)
    }
  }

  /** Frees every picture, once no Token is drawn any more. */
  destroy() {
    this.writings = []
    for (const sizes of this.pictures.values()) for (const picture of sizes.values()) picture.destroy(true)
    this.pictures.clear()
  }

  /** How many pixels tall a text of `size` Map pixels is drawn. */
  private pixelsFor(size: number, seen: boolean): number {
    return Math.ceil(Math.min(seen ? MAX_PX : MAX_UNSEEN_PX, FINENESS * size * this.screenScale))
  }

  private picturesOf(text: string, lettering: Lettering | Tracing): Map<number, Texture> {
    // All of how it looks: a Token Label and a Condition Icon can have the same letters, and only one has a line round them.
    const key = JSON.stringify([lettering, text])
    const sizes = this.pictures.get(key) ?? new Map<number, Texture>()
    this.pictures.set(key, sizes)
    return sizes
  }

  private picture(text: string, lettering: Lettering | Tracing, px: number): Texture {
    const sizes = this.picturesOf(text, lettering)
    const picture = sizes.get(px) ?? ('font' in lettering ? drawn(text, lettering, px) : traced(text, lettering, px))
    sizes.set(px, picture)
    return picture
  }
}

/** Whether part of something on the Map is in the window, which the Map fills. */
export const inWindow = (part: Container) => {
  const { minX, minY, maxX, maxY } = part.getBounds()
  return maxX > 0 && maxY > 0 && minX < innerWidth && minY < innerHeight
}

/** A picture of a text `px` pixels tall, with the text in its middle. One of it is as large as the text's size, so a sprite's scale is that size. */
function drawn(text: string, lettering: Lettering, px: number): Texture {
  const { font, ink, outline = 0 } = lettering
  // Pixi's measure, for the place of the letters above and below the middle.
  const { ascent, descent } = CanvasTextMetrics.measureFont(fontAt(font, MEASURED_PX))
  const canvas = new OffscreenCanvas(Math.ceil(textWidth(text, lettering) * px) + 2 * MARGIN_PX, Math.ceil(((ascent + descent) / MEASURED_PX + outline) * px) + 2 * MARGIN_PX)
  const context = canvas.getContext('2d')!
  const middle = canvas.width / 2
  const baseline = canvas.height / 2 + ((ascent - descent) / 2 / MEASURED_PX) * px
  Object.assign(context, { font: fontAt(font, px), textAlign: 'center', fillStyle: ink, strokeStyle: '#000000', lineWidth: outline * px, lineJoin: 'round' })
  if (outline) context.strokeText(text, middle, baseline)
  context.fillText(text, middle, baseline)
  return new Texture({ source: new ImageSource({ resource: canvas, resolution: px }) })
}

/** The same of a symbol, whose box is `px` pixels across. */
function traced(path: string, { box, ink }: Tracing, px: number): Texture {
  const canvas = new OffscreenCanvas(px + 2 * MARGIN_PX, px + 2 * MARGIN_PX)
  const context = canvas.getContext('2d')!
  context.translate(MARGIN_PX, MARGIN_PX)
  context.scale(px / box, px / box)
  context.fillStyle = ink
  context.fill(new Path2D(path))
  return new Texture({ source: new ImageSource({ resource: canvas, resolution: px }) })
}

import type { JSHandle, Page } from '@playwright/test'
import type { Command } from '../src/core/types'

export const hex = (rgb: number[]) => `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`
export const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
/** Whether a pixel is a colour, each channel at most `by` off. */
export const is = (pixel: number[], hex: string, by = 24) => rgb(hex).every((v, i) => Math.abs(v - pixel[i]) <= by)
/** Brighter than any Fog, mist wisps included, and far darker than the colours that specs give their Maps and Tokens. */
const FOG_AT_MOST = 80
/** A short word for a colour, so that a failure reads as what players saw: one of `named`, Fog or black, or else the colour itself. */
export function word(pixel: number[], named: Record<string, string>): string {
  const name = Object.keys(named).find((name) => is(pixel, named[name], 14))
  return name ?? (Math.max(...pixel) < 3 ? 'black' : Math.max(...pixel) <= FOG_AT_MOST ? 'Fog' : hex(pixel))
}
/** Mostly the dark edge of a line, next to a light Map or a light line. */
export const dark = (pixel: number[]) => Math.max(...pixel) < 130

/** A colour as the browser writes it, "rgb(…)" or "rgba(…)", as its channels and its alpha. */
export const rgba = (css: string) => {
  const [r, g, b, a = 1] = css.match(/[\d.]+/g)!.map(Number)
  return [r, g, b, a]
}

/** WCAG relative luminance of a colour. */
const luminance = (colour: number[]) => {
  const [r, g, b] = colour.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** The WCAG contrast of two solid colours, from 1 to 21. */
export const contrast = (a: number[], b: number[]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** Gives the Session a Command from the DM View; returns the id of what it created, if anything. */
export const dispatch = (dm: Page, command: Command) =>
  dm.evaluate(async (command) => {
    const r = await window.dndSplitter.dispatch(command)
    if (!r.ok) throw new Error(`${command.type}: ${r.error}`)
    return r.result.createdId!
  }, command)

/** The Combatants' ids of these Tokens, all in Combat, in the same order. */
export const combatantsOf = (dm: Page, tokenIds: string[]) =>
  dm.evaluate(
    (tokenIds) =>
      new Promise<string[]>((done) => {
        const stop = window.dndSplitter.onDmModel((m) => (stop(), done(tokenIds.map((id) => m.combat!.combatants.find((c) => c.tokenId === id)!.id))))
        window.dndSplitter.ready()
      }),
    tokenIds,
  )

/** Where Map points are on a screen's page now. */
export const onScreen = (page: Page, points: { x: number; y: number }[]) =>
  page.evaluate((points) => {
    const { left, top } = document.querySelector('canvas')!.getBoundingClientRect()
    return points.map((p) => {
      const { x, y } = window.__tokenLayer!.view.toGlobal(p)
      return { x: left + x, y: top + y }
    })
  }, points)

/** A screenshot of `page` that has every change made so far: its Map is drawn less often than the page (#455). */
async function drawnScreenshot(page: Page, options?: Parameters<Page['screenshot']>[0]): Promise<Buffer> {
  await page.evaluate(() => window.__changesDrawn?.())
  return page.screenshot(options)
}

/** Reads a screenshot's pixels from a canvas in `decoder` that it is decoded on. */
async function decoded<T>(shot: Buffer, decoder: Page, read: (canvas: JSHandle<CanvasRenderingContext2D>) => Promise<T>): Promise<T> {
  const canvas = await decoder.evaluateHandle(async (shot) => {
    const image = new Image()
    image.src = `data:image/png;base64,${shot}`
    await image.decode()
    const context = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d')!
    context.drawImage(image, 0, 0)
    return context
  }, shot.toString('base64'))
  try {
    return await read(canvas)
  } finally {
    await canvas.dispose()
  }
}

/**
 * The colours (RGB) along part of one row of a screenshot, decoded on a canvas in `decoder`: from a fraction `fx` of
 * its width, at a fraction `fy` of its height, `width` pixels long (null: to the end of the row).
 */
async function screenshotRow(shot: Buffer, decoder: Page, fx: number, fy: number, width: number | null): Promise<number[][]> {
  return decoded(shot, decoder, (canvas) =>
    canvas.evaluate(
      (context, { fx, fy, width }) => {
        const image = context.canvas
        const x = Math.round(image.width * fx)
        const length = width ?? image.width - x
        const row = context.getImageData(x, Math.round(image.height * fy), length, 1).data
        return Array.from({ length }, (_, i) => [row[i * 4], row[i * 4 + 1], row[i * 4 + 2]])
      },
      { fx, fy, width },
    ),
  )
}

/** The colour players see at a fraction of the Table View window's width and height. */
export async function playerPixel(player: Page, dm: Page, fx: number, fy: number): Promise<number[]> {
  return (await screenshotRow(await drawnScreenshot(player), dm, fx, fy, 1))[0]
}

/** The colour of every pixel along a row of the Table View window, at a fraction of its height. */
export async function playerRow(player: Page, dm: Page, fy: number): Promise<number[][]> {
  return screenshotRow(await drawnScreenshot(player), dm, 0, fy, null)
}

/** The colour of the DM View at a page point. */
export async function dmPixel(dm: Page, at: { x: number; y: number }): Promise<number[]> {
  const shot = await drawnScreenshot(dm, { clip: { x: Math.round(at.x), y: Math.round(at.y), width: 1, height: 1 } })
  return (await screenshotRow(shot, dm, 0, 0, 1))[0]
}

/**
 * The colours of a window at points of its page, from one screenshot decoded on a canvas in `decoder`, the DM View. With
 * display scaling the points are pixels of the screen, `devicePixelRatio` times those of the page.
 * `partOnly` takes only the part the points are in, which on a large window is several times as fast as all of it (#470).
 * On Linux that sends the page a move from the hidden screen's own cursor, which would move what the mouse drags or aims:
 * so the DM View is read whole, unless a test that does neither asks for the part.
 */
export async function pixelsAt(window: Page, decoder: Page, points: { x: number; y: number }[], { partOnly = window !== decoder } = {}): Promise<number[][]> {
  const clip = partOnly ? await partWith(window, points) : undefined
  const { x: left, y: top } = clip ?? { x: 0, y: 0 }
  return decoded(await drawnScreenshot(window, clip && { clip }), decoder, (canvas) =>
    canvas.evaluate((context, points) => {
      const { width, height } = context.canvas
      const { data } = context.getImageData(0, 0, width, height)
      return points.map((p) => {
        const i = (p.y * width + p.x) * 4
        return [data[i], data[i + 1], data[i + 2]]
      })
    }, points.map((p) => ({ x: Math.floor(p.x) - left, y: Math.floor(p.y) - top }))),
  )
}

/** The smallest part of a window with all these page points; undefined for the whole of it, when one lies outside or a page pixel is not one of the screenshot's. */
async function partWith(window: Page, points: { x: number; y: number }[]) {
  const size = await window.evaluate(() => ({ width: innerWidth, height: innerHeight, scale: devicePixelRatio }))
  const [xs, ys] = [points.map((p) => Math.floor(p.x)), points.map((p) => Math.floor(p.y))]
  const [x, y, right, bottom] = [Math.min(...xs), Math.min(...ys), Math.max(...xs) + 1, Math.max(...ys) + 1]
  return size.scale === 1 && x >= 0 && y >= 0 && right <= size.width && bottom <= size.height ? { x, y, width: right - x, height: bottom - y } : undefined
}

/** Every colour in part of a window's page, once each, from a screenshot decoded on a canvas in `decoder`. */
export async function coloursIn(window: Page, decoder: Page, clip: { x: number; y: number; width: number; height: number }): Promise<number[][]> {
  const size = await window.evaluate(() => ({ width: innerWidth, height: innerHeight }))
  const [x, y] = [Math.max(0, clip.x), Math.max(0, clip.y)]
  const inside = { x, y, width: Math.min(size.width, clip.x + clip.width) - x, height: Math.min(size.height, clip.y + clip.height) - y }
  return decoded(await drawnScreenshot(window, { clip: inside }), decoder, (canvas) =>
    canvas.evaluate((context) => {
      const { data } = context.getImageData(0, 0, context.canvas.width, context.canvas.height)
      const seen = new Set<number>()
      for (let i = 0; i < data.length; i += 4) seen.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2])
      return [...seen].map((c) => [c >> 16, (c >> 8) & 255, c & 255])
    }),
  )
}

/** Part of a window, read by page point. */
export interface Picture {
  clip: { x: number; y: number; width: number; height: number }
  /** The colour (RGB) at a page point. */
  at: (x: number, y: number) => number[]
  /** Every page point whose colour `matches`. */
  where: (matches: (rgb: number[], x: number, y: number) => boolean) => { x: number; y: number }[]
}

/** The part `clip` of a window in a PNG of it, which starts at `from`; null: in all of the PNG, by its own pixels. Decoded on a canvas in `decoder`. */
async function pictureIn(png: Buffer, decoder: Page, clip: Picture['clip'] | null, from = { x: 0, y: 0 }): Promise<Picture> {
  const { raw, x, y, width, height } = await decoded(png, decoder, (canvas) =>
    canvas.evaluate((context, { clip, from }) => {
      const { x, y, width, height } = clip ?? { x: 0, y: 0, width: context.canvas.width, height: context.canvas.height }
      const { data } = context.getImageData(x - from.x, y - from.y, width, height)
      let text = ''
      for (let i = 0; i < data.length; i += 32768) text += String.fromCharCode(...data.subarray(i, i + 32768))
      return { raw: btoa(text), x, y, width, height }
    }, { clip, from }),
  )
  const data = Buffer.from(raw, 'base64')
  const at = (px: number, py: number) => {
    const i = ((Math.floor(py) - y) * width + Math.floor(px) - x) * 4
    return [data[i], data[i + 1], data[i + 2]]
  }
  const where: Picture['where'] = (matches) => {
    const found: { x: number; y: number }[] = []
    for (let py = y; py < y + height; py++) for (let px = x; px < x + width; px++) if (matches(at(px, py), px, py)) found.push({ x: px, y: py })
    return found
  }
  return { clip: { x, y, width, height }, at, where }
}

/**
 * A picture of the square reaching `reach` page pixels round a page point, less what is outside the window; decoded on a canvas in `decoder`.
 * `partOnly: false` takes it from the whole window, for a test whose mouse drags or aims something there, as with `pixelsAt`.
 */
export async function pictureRound(window: Page, decoder: Page, centre: { x: number; y: number }, reach: number, { partOnly = true } = {}): Promise<Picture> {
  const size = await window.evaluate(() => ({ width: innerWidth, height: innerHeight }))
  const [x, y] = [Math.max(0, Math.floor(centre.x - reach)), Math.max(0, Math.floor(centre.y - reach))]
  const clip = { x, y, width: Math.min(size.width, Math.ceil(centre.x + reach)) - x, height: Math.min(size.height, Math.ceil(centre.y + reach)) - y }
  return pictureIn(await drawnScreenshot(window, { ...(partOnly && { clip }), scale: 'css' }), decoder, clip, partOnly ? clip : undefined)
}

/** A picture of a window's canvas without what lies over it, or of the part `clip` of it, by the pixels of the screen; decoded on a canvas in `decoder`. */
export async function canvasPicture(window: Page, decoder: Page, clip: Picture['clip'] | null = null): Promise<Picture> {
  return pictureIn(await drawnScreenshot(window, { style: 'body * { visibility: hidden !important } canvas { visibility: visible !important }' }), decoder, clip)
}

/**
 * Gives `page` a new size with `resize` and returns the canvas as it is first painted at that size, as `canvasPicture` has it.
 * What the canvas leaves bare of the window is magenta.
 */
export async function firstPictureAt(page: Page, decoder: Page, resize: () => Promise<unknown>): Promise<Picture> {
  const first = await page.evaluateHandle(async () => {
    const canvas = document.querySelector('canvas')!
    let painted = (_: string) => {}
    const first = { png: new Promise<string>((done) => (painted = done)) }
    let watching = () => {}
    const watched = new Promise<void>((done) => (watching = done))
    const size = [innerWidth, innerHeight].join()
    // It is told after all else that follows a window's size, and just before the frame is painted.
    new ResizeObserver(() => {
      if ([innerWidth, innerHeight].join() === size) return watching()
      const { left, top, width, height } = canvas.getBoundingClientRect()
      const [across, down] = [canvas.width / width, canvas.height / height]
      const context = Object.assign(document.createElement('canvas'), { width: Math.round(innerWidth * devicePixelRatio), height: Math.round(innerHeight * devicePixelRatio) }).getContext('2d')!
      context.fillStyle = '#ff00ff'
      context.fillRect(0, 0, context.canvas.width, context.canvas.height)
      context.drawImage(canvas, Math.round(left * across), Math.round(top * down))
      painted(context.canvas.toDataURL())
    }).observe(document.documentElement)
    await watched
    return first
  })
  await resize()
  return pictureIn(Buffer.from((await first.evaluate((f) => f.png)).split(',')[1], 'base64'), decoder, null)
}

/** A picture, by the pixels of the screen, of a text as `page` itself writes it: the way the Turn Order Strip is written. Decoded on a canvas in `decoder`. */
export async function pagePicture(page: Page, decoder: Page, { text, style }: { text: string; style: string }): Promise<Picture> {
  const written = await page.evaluateHandle(({ text, style }) => {
    const written = Object.assign(document.createElement('div'), { textContent: text })
    written.style.cssText = `position: fixed; left: 0; top: 0; z-index: 2147483647; padding: 4px; line-height: 1.3; white-space: nowrap; ${style}`
    return document.body.appendChild(written)
  }, { text, style })
  try {
    return await pictureIn(await written.asElement()!.screenshot(), decoder, null)
  } finally {
    await written.evaluate((element) => element.remove())
    await written.dispose()
  }
}

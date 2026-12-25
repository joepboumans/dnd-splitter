import type { Page } from '@playwright/test'

export const hex = (rgb: number[]) => `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`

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
  await page.evaluate(() => window.__mapDrawn?.())
  return page.screenshot(options)
}

/**
 * The colours (RGB) along part of one row of a screenshot, decoded on a canvas in `decoder`: from a fraction `fx` of
 * its width, at a fraction `fy` of its height, `width` pixels long (null: to the end of the row).
 */
async function screenshotRow(shot: Buffer, decoder: Page, fx: number, fy: number, width: number | null): Promise<number[][]> {
  return decoder.evaluate(
    async ({ shot, fx, fy, width }) => {
      const image = new Image()
      image.src = `data:image/png;base64,${shot}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      const x = Math.round(image.width * fx)
      const length = width ?? image.width - x
      const row = context.getImageData(x, Math.round(image.height * fy), length, 1).data
      return Array.from({ length }, (_, i) => [row[i * 4], row[i * 4 + 1], row[i * 4 + 2]])
    },
    { shot: shot.toString('base64'), fx, fy, width },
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

/** The colours of a window at points of its page, from one screenshot decoded on a canvas in `decoder`. */
export async function pixelsAt(window: Page, decoder: Page, points: { x: number; y: number }[]): Promise<number[][]> {
  const shot = (await drawnScreenshot(window)).toString('base64')
  return decoder.evaluate(
    async ({ shot, points }) => {
      const image = new Image()
      image.src = `data:image/png;base64,${shot}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      const { data } = context.getImageData(0, 0, image.width, image.height)
      return points.map((p) => {
        const i = (Math.floor(p.y) * image.width + Math.floor(p.x)) * 4
        return [data[i], data[i + 1], data[i + 2]]
      })
    },
    { shot, points },
  )
}

/** Every colour in part of a window's page, once each, from a screenshot decoded on a canvas in `decoder`. */
export async function coloursIn(window: Page, decoder: Page, clip: { x: number; y: number; width: number; height: number }): Promise<number[][]> {
  const size = await window.evaluate(() => ({ width: innerWidth, height: innerHeight }))
  const [x, y] = [Math.max(0, clip.x), Math.max(0, clip.y)]
  const inside = { x, y, width: Math.min(size.width, clip.x + clip.width) - x, height: Math.min(size.height, clip.y + clip.height) - y }
  const shot = (await window.screenshot({ clip: inside })).toString('base64')
  return decoder.evaluate(async (shot) => {
    const image = new Image()
    image.src = `data:image/png;base64,${shot}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    const { data } = context.getImageData(0, 0, image.width, image.height)
    const seen = new Set<number>()
    for (let i = 0; i < data.length; i += 4) seen.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2])
    return [...seen].map((c) => [c >> 16, (c >> 8) & 255, c & 255])
  }, shot)
}

/** Part of a window as it is drawn now, read by page point. */
export interface Picture {
  clip: { x: number; y: number; width: number; height: number }
  /** The colour (RGB) at a page point. */
  at: (x: number, y: number) => number[]
  /** Every page point whose colour `matches`. */
  where: (matches: (rgb: number[], x: number, y: number) => boolean) => { x: number; y: number }[]
}

/** A picture of the square reaching `reach` page pixels round a page point, less what is outside the window; decoded on a canvas in `decoder`. */
export async function pictureRound(window: Page, decoder: Page, centre: { x: number; y: number }, reach: number): Promise<Picture> {
  const size = await window.evaluate(() => ({ width: innerWidth, height: innerHeight }))
  const [x, y] = [Math.max(0, Math.floor(centre.x - reach)), Math.max(0, Math.floor(centre.y - reach))]
  const clip = { x, y, width: Math.min(size.width, Math.ceil(centre.x + reach)) - x, height: Math.min(size.height, Math.ceil(centre.y + reach)) - y }
  const shot = (await window.screenshot({ clip, scale: 'css' })).toString('base64')
  const raw = await decoder.evaluate(async (shot) => {
    const image = new Image()
    image.src = `data:image/png;base64,${shot}`
    await image.decode()
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height })
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    const { data } = context.getImageData(0, 0, image.width, image.height)
    let text = ''
    for (let i = 0; i < data.length; i += 32768) text += String.fromCharCode(...data.subarray(i, i + 32768))
    return btoa(text)
  }, shot)
  const data = Buffer.from(raw, 'base64')
  const at = (px: number, py: number) => {
    const i = ((Math.floor(py) - y) * clip.width + Math.floor(px) - x) * 4
    return [data[i], data[i + 1], data[i + 2]]
  }
  const where: Picture['where'] = (matches) => {
    const found: { x: number; y: number }[] = []
    for (let py = y; py < y + clip.height; py++) for (let px = x; px < x + clip.width; px++) if (matches(at(px, py), px, py)) found.push({ x: px, y: py })
    return found
  }
  return { clip, at, where }
}

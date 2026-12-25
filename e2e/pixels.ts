import type { Page } from '@playwright/test'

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

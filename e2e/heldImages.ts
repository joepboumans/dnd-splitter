import type { ElectronApplication, Page } from '@playwright/test'
import { IPC } from '../src/shared/api'
import { ask } from './electronApp'

/** How main answers for the images of Map Pieces, once `answerMapImages` was called. */
interface MapImageAnswers {
  /** The ids asked for, each once, in the order they were first asked for; those after the first `letThrough` wait. */
  asked: string[]
  letThrough: number
  /** None is found any more. */
  fail: boolean
  /** The ids that Table View windows asked for, each time. */
  toTableView: string[]
}

/** Has main answer as `how` says from now on, and for the rest as before. */
const answerMapImages = (app: ElectronApplication, how: Partial<MapImageAnswers>) =>
  ask(() => app.evaluate(({ ipcMain }, { channel, how }) => {
    const main = globalThis as unknown as { mapImageAnswers?: MapImageAnswers }
    if (main.mapImageAnswers) return void Object.assign(main.mapImageAnswers, how)
    const answers = (main.mapImageAnswers = { asked: [], letThrough: Infinity, fail: false, toTableView: [], ...how })
    const answer = (ipcMain as unknown as { _invokeHandlers: Map<string, (...args: unknown[]) => unknown> })._invokeHandlers.get(channel)!
    ipcMain.removeHandler(channel)
    ipcMain.handle(channel, async (event, imageId: string) => {
      if (event.sender.getURL().includes('player.html')) answers.toTableView.push(imageId)
      if (answers.fail) return { ok: false, error: 'No such image' }
      if (!answers.asked.includes(imageId)) answers.asked.push(imageId)
      while (answers.asked.indexOf(imageId) >= answers.letThrough) await new Promise((resolve) => setTimeout(resolve, 10))
      return answer(event, imageId)
    })
  }, { channel: IPC.mapImage, how }))

/**
 * Has each Map Piece's image that a window asks for from now on wait, in the order they are first asked for, until the returned
 * function lets that many through. Call it before a Map opens: the Table View window loads the open one ahead (#517).
 */
export async function holdMapImages(app: ElectronApplication): Promise<(letThrough: number) => Promise<void>> {
  await answerMapImages(app, { asked: [], letThrough: 0 })
  return (letThrough) => answerMapImages(app, { letThrough })
}

/** Has no Map Piece's image be found any more, as when the Project's file is damaged. */
export const failMapImages = (app: ElectronApplication) => answerMapImages(app, { fail: true })

/**
 * Returns which images a window keeps, of those it hands to the graphics card from now on: by their size ("5504x3072"), in that order. One
 * no longer counts once it is deleted there and closed here.
 */
export async function imagesKept(page: Page): Promise<() => Promise<string[]>> {
  await page.evaluate(() => {
    const kept: { size: string; image: ImageBitmap; texture: WebGLTexture | null }[] = []
    const { texImage2D, deleteTexture } = WebGL2RenderingContext.prototype
    Object.assign(WebGL2RenderingContext.prototype, {
      texImage2D(this: WebGL2RenderingContext, ...args: unknown[]) {
        const image = args.at(-1)
        if (image instanceof ImageBitmap) kept.push({ size: `${image.width}x${image.height}`, image, texture: this.getParameter(this.TEXTURE_BINDING_2D) as WebGLTexture })
        return (texImage2D as (...args: unknown[]) => void).apply(this, args)
      },
      deleteTexture(this: WebGL2RenderingContext, texture: WebGLTexture | null) {
        for (const k of kept) if (k.texture === texture) k.texture = null
        deleteTexture.call(this, texture)
      },
    })
    Object.assign(window, { imagesKept: () => kept.filter((k) => k.texture || k.image.width).map((k) => k.size) })
  })
  return () => page.evaluate(() => (window as unknown as { imagesKept: () => string[] }).imagesKept())
}

/** The ids of the Map Piece images that Table View windows ask for from now on, in order. */
export async function tableViewAsks(app: ElectronApplication): Promise<() => Promise<string[]>> {
  await answerMapImages(app, { toTableView: [] })
  return () => app.evaluate(() => (globalThis as unknown as { mapImageAnswers: MapImageAnswers }).mapImageAnswers.toTableView)
}

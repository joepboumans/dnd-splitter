import type { ElectronApplication } from '@playwright/test'
import { IPC } from '../src/shared/api'

/**
 * Has each Map Piece's image that a window asks for from now on wait, in the order they are first asked for, until the returned
 * function lets that many through.
 */
export async function holdMapImages(app: ElectronApplication): Promise<(letThrough: number) => Promise<void>> {
  await app.evaluate(({ ipcMain }, channel) => {
    const answer = (ipcMain as unknown as { _invokeHandlers: Map<string, (...args: unknown[]) => unknown> })._invokeHandlers.get(channel)!
    const asked: string[] = []
    const held = { letThrough: 0 }
    Object.assign(globalThis, { heldMapImages: held })
    ipcMain.removeHandler(channel)
    ipcMain.handle(channel, async (event, imageId: string) => {
      if (!asked.includes(imageId)) asked.push(imageId)
      while (asked.indexOf(imageId) >= held.letThrough) await new Promise((resolve) => setTimeout(resolve, 10))
      return answer(event, imageId)
    })
  }, IPC.mapImage)
  return (letThrough) => app.evaluate((_electron, letThrough) => void Object.assign((globalThis as unknown as { heldMapImages: object }).heldMapImages, { letThrough }), letThrough)
}

/** Has no Map Piece's image be found any more, as when the Project's file is damaged. */
export const failMapImages = (app: ElectronApplication) =>
  app.evaluate(({ ipcMain }, channel) => {
    ipcMain.removeHandler(channel)
    ipcMain.handle(channel, () => ({ ok: false, error: 'No such image' }))
  }, IPC.mapImage)

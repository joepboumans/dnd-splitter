import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication } from '@playwright/test'
import { IPC } from '../src/shared/api'
import { withApp } from './electronApp'
import { onScreen, pixelsAt } from './pixels'
import { solidPng } from './pngFixture'

/** Has each Map Piece's image wait, in the order they are asked for, until the returned function lets that many through. */
async function holdMapImages(app: ElectronApplication): Promise<(letThrough: number) => Promise<void>> {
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

test('the app reports that its Map is drawn only once every Map Piece is on the DM View (#510)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-times-'))
  const file = join(folder, 'times')
  const reported = () => readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as { event: string; at: number; pid: number })
  const events = () => reported().map((r) => r.event)
  const before = Date.now()
  try {
    await withApp(async (app, dm) => {
      expect(events(), 'without a Map nothing is drawn').toEqual(['started'])
      const letThrough = await holdMapImages(app)
      await dm.evaluate(async ([hall, cellar]) => {
        const { dispatch } = window.dndSplitter
        await dispatch({ type: 'importImageMap', bytes: new Uint8Array(hall), name: 'Hall' })
        const added = await dispatch({ type: 'addMapPiece', bytes: new Uint8Array(cellar), format: 'image', name: 'Cellar' })
        await dispatch({ type: 'moveMapPiece', mapPieceId: added.ok ? added.result.createdId! : '', col: 3, row: 0 })
      }, [solidPng(400, 400, [200, 40, 40]), solidPng(400, 400, [40, 40, 200])].map((png) => [...png]))
      // The Fog lies over both, which leaves them their hue.
      const hue = ([r, , b]: number[]) => (r > 2 * b ? 'red' : b > 1.5 * r ? 'blue' : 'neither')
      const pieces = async () => (await pixelsAt(dm, dm, await onScreen(dm, [{ x: 100, y: 200 }, { x: 300, y: 200 }]))).map(hue)

      await letThrough(1)
      await expect.poll(pieces, 'the Hall, and no Cellar over it yet').toEqual(['red', 'red'])
      expect(events(), 'with one of the two Map Pieces').toEqual(['started'])

      await letThrough(2)
      await expect.poll(events).toEqual(['started', 'map-drawn'])
      expect(await pieces()).toEqual(['red', 'blue'])
      const [started, drawn] = reported()
      expect(started.at).toBeGreaterThanOrEqual(before)
      expect(drawn.at).toBeGreaterThan(started.at)
      expect(drawn.at).toBeLessThanOrEqual(Date.now())
      const pid = await app.evaluate(() => process.pid)
      expect([started.pid, drawn.pid]).toEqual([pid, pid])
    }, undefined, { env: { DND_SPLITTER_TIMES: file } })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('an app that is not measured says nothing of it (#510)', () =>
  withApp(async (app, dm) => {
    const said: string[] = []
    app.process().stdout!.on('data', (text) => said.push(String(text)))
    dm.on('console', (message) => said.push(message.text()))
    await dm.evaluate((hall) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(hall), name: 'Hall' }), [...solidPng(400, 400, [200, 40, 40])])
    await expect.poll(async () => (await pixelsAt(dm, dm, await onScreen(dm, [{ x: 100, y: 200 }])))[0][0]).toBeGreaterThan(80)
    // Main answers this only after the DM View's signal, which was sent before it.
    await dm.evaluate(() => window.dndSplitter.isObsidianVault())
    expect(said).toEqual([])
  }))

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { Session } from '../src/core'
import { tableViewBrowserWindow, withApp } from './electronApp'
import { holdMapImages } from './heldImages'
import { onScreen, pixelsAt } from './pixels'
import { solidPng } from './pngFixture'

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

test('an app that is measured shows the Table View window by itself, and reports when it did and when players saw it (#514)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-times-'))
  const [file, lastProjectPath] = [join(folder, 'times'), join(folder, 'hall.dndsplit')]
  const project = new Session()
  project.dispatch({ type: 'importImageMap', bytes: new Uint8Array(solidPng(400, 400, [200, 40, 40])), name: 'Hall' })
  project.dispatch({ type: 'send' })
  writeFileSync(lastProjectPath, project.save())
  writeFileSync(join(folder, 'settings.json'), JSON.stringify({ tourSeen: true, lastProjectPath }))
  const reported = () => readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as { event: string; at: number })
  try {
    await withApp(async (app) => {
      await expect.poll(() => reported().map((r) => r.event)).toEqual(['started', 'map-drawn', 'show', 'table-view-visible'])
      expect(await (await tableViewBrowserWindow(app)).evaluate((w) => w!.isVisible())).toBe(true)
      const [, drawn, show, visible] = reported()
      expect(show.at).toBeGreaterThan(drawn.at)
      expect(visible.at).toBeGreaterThan(show.at)
    }, folder, { env: { DND_SPLITTER_TIMES: file } })
  } finally {
    rmSync(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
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

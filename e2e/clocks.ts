import type { Page } from '@playwright/test'
import { MARKER_GROW_MS } from '../src/core/effectMarkers'
import type { TokenLayer } from '../src/renderer/src/render/tokens'

/**
 * The two clocks a window's animations follow: `date` (Date.now) for Effect Markers growing in, a placer's mist and Pings,
 * and `textures` (performance.now) for Marker Textures. Each can be stopped and let run again in any order: a clock's own
 * time is kept once, so nothing here restores what something else had set.
 */
type Clock = 'date' | 'textures'

async function setClock(windows: Page[], clock: Clock, set: { at?: number | null; ahead?: number }) {
  await Promise.all(
    windows.map((w) =>
      w.evaluate(
        ({ clock, set }) => {
          interface State { at: number | null; ahead: number }
          const page = window as unknown as { __clocks?: Record<'date' | 'textures', State> }
          if (!page.__clocks) {
            const clocks = (page.__clocks = { date: { at: null, ahead: 0 }, textures: { at: null, ahead: 0 } })
            const [date, textures] = [Date.now.bind(Date), performance.now.bind(performance)]
            Date.now = () => clocks.date.at ?? date() + clocks.date.ahead
            performance.now = () => clocks.textures.at ?? textures() + clocks.textures.ahead
          }
          Object.assign(page.__clocks[clock], set)
        },
        { clock, set },
      ),
    ),
  )
  await Promise.all(windows.map(nextFrame))
}

/** Waits until `page` has drawn what has just changed: what follows its clocks, the previews of Marker Textures included, or the place of a Story Board. */
export const nextFrame = (page: Page) => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))

/** Stops the clock Effect Markers grow and a placer's mist drifts by at `at`, in each of these windows; null lets it run again. */
export const growthClock = (windows: Page[], at: number | null) => setClock(windows, 'date', { at })

/**
 * Stops the clock Marker Textures cycle by at `at` ms (each frame of an upload shows 250), in each of these windows; null
 * lets it run again. Reading a running one can keep catching the same frame, as a reading takes about as long as a cycle.
 */
export const textureClock = (windows: Page[], at: number | null) => setClock(windows, 'textures', { at })

/** Shows every Effect Marker at its full size from now on, in these windows, instead of growing in: their clock runs that much ahead, also after `growthClock` lets it run again. */
export const markersFullSize = (windows: Page[]) => setClock(windows, 'date', { ahead: MARKER_GROW_MS })

/**
 * Stops the Concentration rings, in each of these windows, at `at` ms on the clock that turns them, a full turn in
 * `CONCENTRATION_TURN_MS`, or where they are 'now'; null lets them turn on. It follows neither of the clocks above, but the frames
 * drawn. Only the rings stand still: text and Wounds still get sharp.
 */
export const ringClock = (windows: Page[], at: number | 'now' | null) =>
  Promise.all(
    windows.map((w) =>
      w.evaluate(async (at) => {
        const layer = window.__tokenLayer! as Partial<Pick<TokenLayer, 'turnRings'>> & Pick<TokenLayer, 'inspect'>
        delete layer.turnRings
        if (at !== null) {
          if (at !== 'now') layer.turnRings!(at - layer.inspect().ringsAt)
          layer.turnRings = () => {}
        }
        // A frame may be on its way to the screen.
        await window.__changesDrawn!()
        await window.__changesDrawn!()
      }, at),
    ),
  )

/**
 * Stops the mist of the Fog on the Table View window at `at` seconds, or with null lets it drift again: it follows neither of the
 * clocks above, but the frames drawn. Needs a Map that was Sent; on the DM View there is no mist to stop.
 */
export const mistClock = (page: Page, at: number | null) =>
  page.evaluate(async (at) => {
    interface Mist { draw?: (renderer: unknown, seconds: number) => void }
    interface Part { parent: Part | null; children: Part[]; filters?: readonly Mist[] }
    let scene = window.__tokenLayer!.view as unknown as Part
    while (scene.parent) scene = scene.parent
    const parts: Part[] = [scene]
    for (const part of parts) parts.push(...part.children)
    for (const mist of parts.flatMap((part) => part.filters ?? [])) {
      const { draw } = Object.getPrototypeOf(mist) as Required<Mist>
      if (!draw) continue
      delete mist.draw
      if (at === null) continue
      await new Promise<void>((drawn) => {
        mist.draw = (renderer) => (draw.call(mist, renderer, at), drawn())
      })
      // The frame the mist was drawn for.
      await window.__changesDrawn!()
    }
  }, at)

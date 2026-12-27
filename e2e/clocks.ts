import type { Page } from '@playwright/test'
import { MARKER_GROW_MS } from '../src/core/effectMarkers'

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

/** Waits until `page` has drawn what follows its clocks, the previews of Marker Textures included. */
const nextFrame = (page: Page) => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))

/** Stops the clock Effect Markers grow and a placer's mist drifts by at `at`, in each of these windows; null lets it run again. */
export const growthClock = (windows: Page[], at: number | null) => setClock(windows, 'date', { at })

/**
 * Stops the clock Marker Textures cycle by at `at` ms (each frame of an upload shows 250), in each of these windows; null
 * lets it run again. Reading a running one can keep catching the same frame, as a reading takes about as long as a cycle.
 */
export const textureClock = (windows: Page[], at: number | null) => setClock(windows, 'textures', { at })

/** Shows every Effect Marker at its full size from now on, in these windows, instead of growing in: their clock runs that much ahead, also after `growthClock` lets it run again. */
export const markersFullSize = (windows: Page[]) => setClock(windows, 'date', { ahead: MARKER_GROW_MS })

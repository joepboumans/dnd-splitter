import { useEffect, useState } from 'react'
import { FRAMES_KEPT_MS, percentile, slowestPerPart } from '../render/frameRate'
import type { MapView } from './MapView'

/** How wide the bars are where there is room (px): one for each tenth of a second. */
const WIDTH = 300
const HEIGHT = 80
/** What the graph takes beside them: its padding and border in styles.css (px). */
const EDGES = 18
const fps = (ms: number) => (ms ? Math.round(1000 / ms) : 0)

/** The frame rate graph (GLOSSARY, F7): how smoothly the DM View's Map was drawn over the last 30 seconds. At most `room` px wide. */
export function FrameRate({ view, room }: { view: MapView; room: number }) {
  const [now, setNow] = useState(() => performance.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(performance.now()), 500)
    return () => clearInterval(timer)
  }, [])
  const frames = view.frames.filter((f) => now - f.at < FRAMES_KEPT_MS)
  const [p50, p95, p99, slowest] = [0.5, 0.95, 0.99, 1].map((share) => percentile(frames, share))
  const width = Math.max(0, Math.min(WIDTH, Math.floor(room) - EDGES))
  const top = Math.max(60, fps(p50))
  const y = (rate: number) => HEIGHT - (Math.min(rate, top) / top) * HEIGHT
  const bars = slowestPerPart(frames, now, width).map((ms, x) => (ms ? `M${x + 0.5} ${HEIGHT}V${y(1000 / ms)}` : ''))
  return (
    <section className="frame-rate" aria-label="Frame rate">
      <svg viewBox={`0 0 ${width} ${HEIGHT}`} width={width} height={HEIGHT} aria-hidden>
        <path className="bars" d={bars.join('')} />
        <path className="half" d={`M0 ${y(top / 2)}H${width}`} />
      </svg>
      <div className="frame-rate-axis"><span>{FRAMES_KEPT_MS / 1000} s ago</span><span>top {top} fps, line {top / 2}</span><span>now</span></div>
      {frames.length ? (
        <dl>
          {([['p50', p50], ['p95', p95], ['p99', p99], ['slowest', slowest]] as const).map(([name, ms]) => (
            <div key={name}><dt>{name}</dt><dd>{fps(ms)} fps</dd><dd>{ms.toFixed(1)} ms</dd></div>
          ))}
        </dl>
      ) : (
        <p>The Map is at rest: move it to see its frame rate.</p>
      )}
    </section>
  )
}

import { useLayoutEffect, useState, type CSSProperties } from 'react'
import { useEscape } from './dialogs'
import { stepFrom, TOUR, type TourStep } from './tourSteps'

const onScreen = (step: TourStep) => !!document.querySelector(step.at)

/**
 * Where the bubble goes: right of the control when there is room, else above or under it; inside a control too big
 * for that, or centred when the control is not on screen. Low controls get it bottom-aligned, so it stays on screen.
 */
function bubbleAt(rect: DOMRect | null): CSSProperties {
  const [w, gap, width, height] = [320, 16, window.innerWidth, window.innerHeight]
  const beside = !!rect && rect.right + gap + w <= width - gap
  if (!rect || (!beside && rect.height > height / 2)) {
    const box = rect ?? { left: 0, top: 0, width, height }
    return { left: box.left + box.width / 2 - w / 2, top: box.top + box.height / 2 - 100 }
  }
  const left = beside ? rect.right + gap : Math.max(gap, Math.min(rect.left, width - w - gap))
  const low = rect.top + rect.height / 2 > height / 2
  if (beside) return low ? { left, bottom: Math.max(gap, height - rect.bottom) } : { left, top: Math.max(gap, rect.top) }
  return low ? { left, bottom: height - rect.top + gap } : { left, top: rect.bottom + gap }
}

/**
 * The guided tour (#282): dims the DM View and walks a spotlight over the real controls, one bubble per step,
 * passing over steps whose control is not on screen. The first step offers the sample Project or the DM's own Map.
 */
export function Tour({ onSample, onImportMap, onEnd }: { onSample: () => Promise<boolean>; onImportMap: () => Promise<boolean>; onEnd: () => void }) {
  const [i, setI] = useState(() => stepFrom(-1, 1, onScreen) ?? 0)
  const step = TOUR[i]
  // Measured before the first paint, so the bubble opens in its place instead of gliding there.
  const [rect, setRect] = useState(() => document.querySelector(step.at)?.getBoundingClientRect() ?? null)
  // The app's own confirm dialog (Open sample asking first) sits above the tour and takes Esc for itself.
  useEscape(() => !document.querySelector('[role="alertdialog"]') && onEnd())
  // Measured every frame: the window, panels and the Map's arrival all move the control while the tour is open.
  useLayoutEffect(() => {
    let frame = 0
    let last = ''
    const measure = () => {
      const r = document.querySelector(step.at)?.getBoundingClientRect() ?? null
      const key = r ? `${r.left} ${r.top} ${r.width} ${r.height} ${window.innerWidth} ${window.innerHeight}` : ''
      if (key !== last) {
        last = key
        setRect(r)
      }
      frame = requestAnimationFrame(measure)
    }
    measure()
    return () => cancelAnimationFrame(frame)
  }, [step.at])

  const go = (by: 1 | -1) => {
    const to = stepFrom(i, by, onScreen)
    if (to === null) onEnd()
    else setI(to)
  }
  const thenNext = (start: () => Promise<boolean>) => () => void start().then((started) => started && go(1))
  const present = TOUR.filter(onScreen)
  const last = stepFrom(i, 1, onScreen) === null

  const pad = 6
  const hole = rect && { left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }
  return (
    <div className="tour" role="dialog" aria-label="Guided tour">
      {hole ? <div className="tour-hole" style={hole} /> : <div className="tour-dim" />}
      <div className="tour-bubble" style={bubbleAt(rect)}>
        <small className="muted">
          {present.indexOf(step) + 1} / {present.length}
        </small>
        <h3>{step.title}</h3>
        <p>{step.text}</p>
        {i === 0 && (
          <div className="row wrap">
            <button className="primary" onClick={thenNext(onSample)}>
              Start with the sample Map
            </button>
            <button onClick={thenNext(onImportMap)}>Import my own Map</button>
          </div>
        )}
        <div className="row">
          <button className="tour-skip" onClick={onEnd}>
            Skip tour
          </button>
          <span style={{ flex: 1 }} />
          <button disabled={stepFrom(i, -1, onScreen) === null} onClick={() => go(-1)}>
            Back
          </button>
          <button className={i === 0 ? '' : 'primary'} onClick={() => go(1)}>
            {last ? 'Done' : 'Next'}
          </button>
        </div>
      </div>
    </div>
  )
}

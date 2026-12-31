import { expect, it } from 'vitest'
import { keepFrame, percentile, slowestPerPart, type Frame } from './frameRate'

it('gives the time within which a share of the frames came', () => {
  const frames = Array.from({ length: 100 }, (_, i): Frame => ({ at: i, ms: 100 - i }))
  expect([0.5, 0.95, 0.99, 1].map((share) => percentile(frames, share))).toEqual([50, 95, 99, 100])
  expect(percentile([], 0.99)).toBe(0)
})

it('keeps the frames of the last 30 seconds', () => {
  const frames: Frame[] = []
  for (const at of [0, 1000, 30_500]) keepFrame(frames, { at, ms: 16 })
  expect(frames.map((f) => f.at)).toEqual([1000, 30_500])
})

it('shows the slowest frame of each part, and none where the Map was at rest or the frame is too old', () => {
  const frames = [{ at: 5_000, ms: 500 }, { at: 11_000, ms: 16 }, { at: 12_000, ms: 80 }, { at: 40_000, ms: 20 }]
  expect(slowestPerPart(frames, 40_000, 3)).toEqual([80, 0, 20])
})

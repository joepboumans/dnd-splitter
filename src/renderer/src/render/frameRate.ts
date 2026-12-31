/**
 * A frame that followed one in which the Map was drawn: when it came, and how long after the last one (ms). So it tells how late drawing
 * the Map made the next frame, not how often the Map was drawn: a Marker Texture alone is drawn every other frame.
 */
export interface Frame {
  at: number
  ms: number
}

/** How far back frames are kept (ms). */
export const FRAMES_KEPT_MS = 30_000

/** Adds a frame and forgets those that are too old. */
export function keepFrame(frames: Frame[], frame: Frame) {
  frames.push(frame)
  while (frame.at - frames[0].at > FRAMES_KEPT_MS) frames.shift()
}

/** The time within which a share of the frames came, e.g. 0.99 of them (ms); 0 without frames. */
export function percentile(frames: Frame[], share: number): number {
  const sorted = frames.map((f) => f.ms).sort((a, b) => a - b)
  return sorted[Math.max(0, Math.ceil(share * sorted.length) - 1)] ?? 0
}

/** The slowest frame in each of `count` equal parts of the time kept, up to `now` (ms); 0 where the Map was at rest. */
export function slowestPerPart(frames: Frame[], now: number, count: number): number[] {
  const slowest = new Array<number>(count).fill(0)
  for (const { at, ms } of frames) {
    const part = Math.floor(count * (1 - (now - at) / FRAMES_KEPT_MS))
    if (part >= 0) slowest[Math.min(part, count - 1)] = Math.max(slowest[Math.min(part, count - 1)], ms)
  }
  return slowest
}

import { describe, expect, it } from 'vitest'
import { stepFrom, TOUR, type TourStep } from './tourSteps'

const titles = (onScreen: (step: TourStep) => boolean) => {
  const seen: string[] = []
  for (let i = stepFrom(-1, 1, onScreen); i !== null; i = stepFrom(i, 1, onScreen)) seen.push(TOUR[i].title)
  return seen
}

describe('the guided tour', () => {
  it('walks all nine steps when every control is on screen', () => {
    expect(titles(() => true)).toHaveLength(9)
  })

  it('skips a step whose control is not on screen, going forward and back', () => {
    const missing = new Set([TOUR[1].at, TOUR[4].at])
    const onScreen = (step: TourStep) => !missing.has(step.at)

    expect(titles(onScreen)).toEqual([TOUR[0], TOUR[2], TOUR[3], TOUR[5], TOUR[6], TOUR[7], TOUR[8]].map((s) => s.title))
    expect(stepFrom(5, -1, onScreen)).toBe(3)
    expect(stepFrom(2, -1, onScreen)).toBe(0)
  })

  it('has no step before the first or after the last', () => {
    expect(stepFrom(0, -1, () => true)).toBeNull()
    expect(stepFrom(8, 1, () => true)).toBeNull()
  })
})

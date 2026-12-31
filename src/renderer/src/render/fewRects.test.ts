import { describe, expect, it } from 'vitest'
import { fewRects } from './fewRects'

describe('fewRects', () => {
  it('leaves rectangles that are apart as they are', () => {
    const apart = [{ x: 0, y: 0, width: 10, height: 10 }, { x: 100, y: 0, width: 10, height: 10 }]
    expect(fewRects(apart, 4)).toEqual(apart)
  })

  it('joins those that share so much that one round both is no larger', () => {
    // A Token that moved a little: where it was, and where it is.
    expect(fewRects([{ x: 0, y: 0, width: 10, height: 10 }, { x: 3, y: 0, width: 10, height: 10 }], 4)).toEqual([{ x: 0, y: 0, width: 13, height: 10 }])
  })

  it('keeps two that only touch at a corner apart', () => {
    expect(fewRects([{ x: 0, y: 0, width: 10, height: 10 }, { x: 9, y: 9, width: 10, height: 10 }], 4)).toHaveLength(2)
  })

  it('joins the nearest ones when there are too many', () => {
    const rects = [{ x: 0, y: 0, width: 10, height: 10 }, { x: 500, y: 500, width: 10, height: 10 }, { x: 20, y: 0, width: 10, height: 10 }]
    expect(fewRects(rects, 2)).toEqual([{ x: 0, y: 0, width: 30, height: 10 }, { x: 500, y: 500, width: 10, height: 10 }])
  })

  it('has nothing to join without any', () => expect(fewRects([], 4)).toEqual([]))
})

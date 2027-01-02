import { describe, expect, it } from 'vitest'
import { HeldOpen } from './heldOpen'

/** The DM View's page, which counts the times it is asked. */
function page() {
  let asked = 0
  const held = new HeldOpen(() => asked++)
  return { held, asked: () => asked }
}

describe('closing the DM View', () => {
  it('goes on unasked while its page has nothing that is not saved', () => {
    const { held, asked } = page()
    expect(held.holds()).toBe(false)
    held.told(true)
    held.told(false)
    expect(held.holds()).toBe(false)
    expect(asked()).toBe(0)
  })

  it('waits while there is something, and asks the page to ask, however often the DM tries', () => {
    const { held, asked } = page()
    held.told(true)
    expect(held.holds()).toBe(true)
    expect(asked()).toBe(1)
    // The page answers that it heard, and the DM chooses to stay.
    held.told(true)
    expect(held.holds()).toBe(true)
    expect(asked()).toBe(2)
  })

  it('goes on once the page says there is nothing left', () => {
    const { held } = page()
    held.told(true)
    expect(held.holds()).toBe(true)
    held.told(true)
    held.told(false)
    expect(held.holds()).toBe(false)
  })

  it('goes on at the second try when the page still has not answered the first', () => {
    const { held, asked } = page()
    held.told(true)
    expect(held.holds()).toBe(true)
    expect(held.holds()).toBe(false)
    expect(asked()).toBe(1)
  })
})

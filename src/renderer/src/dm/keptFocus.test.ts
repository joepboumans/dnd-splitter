import { describe, expect, it } from 'vitest'
import { keptFocus } from './keptFocus'

/** A button or a text field as the browser has it: `on` until it is disabled or taken away. */
const field = () => {
  const el = { isConnected: true, disabled: false, matches: (selector: string) => selector === ':disabled' && el.disabled }
  return el
}

describe('the focus an Item window keeps', () => {
  it('comes back to the window when the button with it is disabled or taken away, once', () => {
    for (const gone of [{ disabled: true }, { isConnected: false }]) {
      const focus = keptFocus()
      const button = field()
      focus.entered(button)
      expect(focus.lost()).toBe(false)
      Object.assign(button, gone)
      expect(focus.lost()).toBe(true)
      focus.returned()
      expect(focus.lost()).toBe(false)
    }
  })

  it('stays away once the DM took it elsewhere, also when what had it goes later', () => {
    const focus = keptFocus()
    const button = field()
    focus.entered(button)
    focus.left(false)
    button.disabled = true
    expect(focus.lost()).toBe(false)
  })

  it('is still the window’s when the browser says it left because the button went', () => {
    const focus = keptFocus()
    const button = field()
    focus.entered(button)
    button.disabled = true
    focus.left(false)
    expect(focus.lost()).toBe(true)
  })

  it('is only lent to a question about the window', () => {
    const focus = keptFocus()
    const text = field()
    focus.entered(text)
    focus.left(true)
    text.isConnected = false
    expect(focus.lost()).toBe(true)
  })
})

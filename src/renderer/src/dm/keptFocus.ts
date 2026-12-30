import { useEffect, useState, type FocusEvent, type RefObject } from 'react'

/** The part of an element this needs. */
type Focused = Pick<Element, 'isConnected' | 'matches'>

const gone = (el: Focused) => !el.isConnected || el.matches(':disabled')

/**
 * Tells a focus the browser dropped (the button with it was disabled, or taken away with what it was in) from one the DM
 * took elsewhere: the first still belongs to the box it was in. Pure; `useKeptFocus` joins it to a box.
 */
export function keptFocus() {
  let last: Focused | null = null
  return {
    entered: (el: Focused) => void (last = el),
    /** The focus left what had it; a question about the box (`toQuestion`) only borrows it. */
    left: (toQuestion: boolean) => {
      if (last && !gone(last) && !toQuestion) last = null
    },
    /** The box had the focus, and what had it is gone. */
    lost: () => !!last && gone(last),
    returned: () => void (last = null),
  }
}

/**
 * Gives `box` itself the focus when what had it inside is gone, so its keys, Esc above all, stay its own. Spread the
 * returned handlers on it.
 */
export function useKeptFocus(box: RefObject<HTMLElement>) {
  const [focus] = useState(keptFocus)
  useEffect(() => {
    const el = box.current!
    const observer = new MutationObserver(() => {
      if (!focus.lost()) return
      const active = document.activeElement
      // A disabled button is still the active element until the next frame.
      if (active === document.body || el.contains(active)) {
        focus.returned()
        el.focus({ preventScroll: true })
      } else if (!active?.closest('[role=alertdialog]')) focus.returned()
    })
    observer.observe(el, { subtree: true, childList: true, attributeFilter: ['disabled'] })
    return () => observer.disconnect()
  }, [box, focus])
  return {
    // Not of a dialog opened from it, whose events come by here though it is drawn elsewhere: that gives the focus back itself.
    onFocus: (e: FocusEvent<HTMLElement>) => e.currentTarget.contains(e.target) && focus.entered(e.target),
    onBlur: (e: FocusEvent<HTMLElement>) => focus.left(!!e.relatedTarget?.closest('[role=alertdialog]')),
  }
}

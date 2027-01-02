import { useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useCloseUnder } from '../dialogs'
import { useCloseOutside, useMenuAt } from '../MoveToMap'
import type { OpenMenu } from './boardKit'

/** What is open over a Story Board (`kit.openMenu`), whole inside the DM View. It has the keyboard, which goes back to where it was after, or else to the board (`giveKeyboard`). */
export function BoardMenu({ menu, onClose, giveKeyboard }: { menu: OpenMenu; onClose: () => void; giveKeyboard: () => void }) {
  const { at, label, asks, items } = menu
  const ref = useRef<HTMLDivElement>(null)
  // Its corner is a little before the mouse, or a double-click would close it: the second press would be beside it.
  useMenuAt(ref, { x: at.x - 4, y: at.y - 4 })
  useCloseOutside(ref, onClose)
  useCloseUnder(onClose)
  const before = useRef<Element | null>(null)
  useLayoutEffect(() => {
    before.current ??= document.activeElement
    ;(ref.current!.querySelector('input') ?? ref.current!).focus({ preventScroll: true })
  }, [menu])
  useEffect(
    () => () => {
      // A press elsewhere, or what was chosen here, has taken it along.
      if (document.activeElement !== document.body) return
      ;(before.current as HTMLElement).focus({ preventScroll: true })
      giveKeyboard()
    },
    [giveKeyboard],
  )
  return createPortal(
    <div
      ref={ref}
      className="token-menu board-menu"
      role={asks ? 'dialog' : 'menu'}
      aria-label={label}
      tabIndex={-1}
      // The second click of a double-click on the board, which opened it under the mouse.
      onClickCapture={(e) => e.detail > 1 && e.stopPropagation()}
    >
      {items}
    </div>,
    document.body,
  )
}

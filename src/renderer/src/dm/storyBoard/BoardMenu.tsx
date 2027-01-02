import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useCloseUnder } from '../dialogs'
import { useCloseOutside, useMenuAt } from '../MoveToMap'
import { useKit, type OpenMenu } from './boardKit'

/** What the keyboard goes through in one. */
const USED = 'input, button:not(:disabled)'

/** What is open over a Story Board (`kit.openMenu`), whole inside the DM View. It has the keyboard, which goes back to where it was after, or else to the board (`giveKeyboard`). */
export function BoardMenu({ menu, onClose, giveKeyboard }: { menu: OpenMenu; onClose: () => void; giveKeyboard: () => void }) {
  const { at, label, asks, byKeys, items } = menu
  const ref = useRef<HTMLDivElement>(null)
  // Its corner is a little before the mouse, or a double-click would close it: the second press would be beside it.
  useMenuAt(ref, { x: at.x - 4, y: at.y - 4 })
  useCloseOutside(ref, onClose)
  const before = useRef<Element | null>(null)
  const giveBack = useCallback(() => {
    ;(before.current as HTMLElement).focus({ preventScroll: true })
    giveKeyboard()
  }, [giveKeyboard])
  useCloseUnder(() => {
    // A question gives the keyboard back to what has it as it comes: not to this, which is gone by then.
    if (document.querySelector('[role=alertdialog]')) giveBack()
    onClose()
  })
  useLayoutEffect(() => {
    before.current ??= document.activeElement
    ;(ref.current!.querySelector<HTMLElement>(byKeys ? USED : 'input') ?? ref.current!).focus({ preventScroll: true })
  }, [menu, byKeys])
  useEffect(
    () => () => {
      // A press elsewhere, or what was chosen here, has taken it along.
      if (document.activeElement === document.body) giveBack()
    },
    [giveBack],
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
      // All keys are its own while it is open, and Tab stays in it.
      onKeyDown={(e) => {
        e.stopPropagation()
        const by = e.key === 'Tab' ? (e.shiftKey ? -1 : 1) : asks ? 0 : e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
        if (!by) return
        e.preventDefault()
        const all = [...ref.current!.querySelectorAll<HTMLElement>(USED)]
        // From none of them, down begins at the first and up at the last.
        const from = Math.max(all.indexOf(document.activeElement as HTMLElement), by < 0 ? 0 : -1)
        all.at((from + by) % all.length)?.focus()
      }}
    >
      {items}
    </div>,
    document.body,
  )
}

/** An entry of a menu over the board: it closes that, and then does `run`. */
export function MenuItem({ label, hint, keys, danger, run }: {
  label: string
  hint?: string
  /** What does the same on the board itself. */
  keys?: string
  danger?: boolean
  run: () => void
}) {
  const kit = useKit()
  return (
    <button role="menuitem" className={danger ? 'danger' : undefined} title={hint} onClick={() => (kit.openMenu(null), run())}>
      {label}
      {keys && <kbd aria-hidden>{keys}</kbd>}
    </button>
  )
}

import { useEffect, useRef, useState, type MouseEvent, type RefObject } from 'react'
import { api } from '../api'
import { historyStep, oneStepPerClick, type NoteHistory } from './noteHistory'

/**
 * The mouse Back/Forward buttons and Alt+←/→ of the Item window `box` with a Note (#313): spread the returned handlers on it.
 * Windows sends the mouse buttons to the app window as `app-command` instead, which goes to the window the pointer is over.
 * Alt+←/→ go to the Item window with the focus, else to the one the pointer is over; with the focus in the Vault, where a click on
 * a Note leaves it, and the pointer over none, to the one last used (`last`).
 */
export function useHistoryInput(box: RefObject<HTMLElement | null>, navigate: (step: (h: NoteHistory) => NoteHistory) => Promise<boolean>, last: boolean) {
  const over = useRef(false)
  const latest = useRef(navigate)
  latest.current = navigate
  const lastUsed = useRef(last)
  lastUsed.current = last
  /** So a click that comes as both a mouseup and an app-command steps once. */
  const [counts] = useState(oneStepPerClick)
  useEffect(
    () =>
      api.onAppCommand((command) => {
        const step = historyStep({ command, over: over.current })
        if (step && counts('command')) void latest.current(step)
      }),
    [],
  )
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const step = historyStep(e)
      const focused = document.activeElement?.closest('.item-window')
      const fromVault = () => lastUsed.current && !!document.activeElement?.closest('.vault') && !document.querySelector('.item-window:hover')
      if (!step || !(focused ? focused === box.current : over.current || fromVault())) return
      e.preventDefault()
      // Before the Note editor, which has its own Alt+arrow keys.
      e.stopPropagation()
      void latest.current(step)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [box])
  return {
    onPointerEnter: () => void (over.current = true),
    onPointerLeave: () => void (over.current = false),
    // Without this Chromium may take the button for its own page history.
    onMouseDown: (e: MouseEvent) => historyStep(e) && e.preventDefault(),
    onMouseUp: (e: MouseEvent) => {
      const step = historyStep(e)
      if (!step) return
      e.preventDefault()
      if (counts('mouse')) void navigate(step)
    },
  }
}

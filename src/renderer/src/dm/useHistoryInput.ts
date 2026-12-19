import { useEffect, useRef, type MouseEvent, type RefObject } from 'react'
import { api } from '../api'
import { historyStep, type NoteHistory } from './noteHistory'

/**
 * The mouse Back/Forward buttons and Alt+←/→ over the Notes drawer `box` (#313): spread the returned handlers on it.
 * Windows sends the mouse buttons to the app window as `app-command` instead, which goes to the drawer the pointer was
 * last over. Alt+←/→ work while the pointer or focus is on the drawer: opening a Note drops the focus.
 */
export function useHistoryInput(box: RefObject<HTMLElement | null>, navigate: (step: (h: NoteHistory) => NoteHistory) => Promise<boolean>) {
  const over = useRef(false)
  const latest = useRef(navigate)
  latest.current = navigate
  /** When the page last took a mouse button, so an app-command for the same click does not step twice. */
  const mouseAt = useRef(0)
  useEffect(
    () =>
      api.onAppCommand((command) => {
        const step = historyStep({ command, overDrawer: over.current })
        if (step && Date.now() - mouseAt.current > 500) void latest.current(step)
      }),
    [],
  )
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const step = historyStep(e)
      if (!step || !(over.current || box.current?.contains(document.activeElement))) return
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
      mouseAt.current = Date.now()
      void navigate(step)
    },
  }
}

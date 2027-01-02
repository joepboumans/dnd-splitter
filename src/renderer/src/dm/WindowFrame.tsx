import { DotsSixIcon, PushPinIcon, XIcon } from '@phosphor-icons/react'
import { useLayoutEffect, type KeyboardEvent, type MouseEventHandler, type ReactNode, type RefObject } from 'react'
import { FloatingBox } from './FloatingBox'
import { useFloatingRoom } from './floatingRoom'
import { drawnZ, focusItemWindow, isBoardWindow, keepItemWindow, leastOf, placeItemWindow, toggleKept, type ItemWindow } from './itemWindowList'
import type { ItemWindowsState, Unsaved } from './ItemWindows'
import type { useHistoryInput } from './useHistoryInput'

/** Holds window `id` as one with unsaved edits, with its `save`, while `dirty`. */
export function useUnsaved(unsaved: Unsaved, id: number, dirty: boolean, save: (() => Promise<boolean>) | null) {
  // Before anything else can happen: an item opened next must not replace it.
  useLayoutEffect(() => {
    if (!dirty) return
    unsaved.set(id, save)
    return () => void unsaved.delete(id)
  }, [dirty, save, unsaved, id])
}

/** The frame of an Item window (`FloatingBox`): its title bar, a double click on which keeps it open or takes a Story Board to full screen and back, and Esc. */
export function WindowFrame({ win, state, name, plain = false, inFolder, title, dirty, box, historyInput, before, actions, onKey, onContextMenu, onEsc, children }: {
  win: ItemWindow
  state: ItemWindowsState
  name: string
  /** A plain title bar on one line, without a border or grip: a Note's (#408). */
  plain?: boolean
  /** The name of the folder it is in, before its own where there is room; none at the top of the Notes folder. */
  inFolder?: string
  /** What resting on the name says. */
  title: string
  dirty: boolean
  box: RefObject<HTMLElement>
  historyInput?: ReturnType<typeof useHistoryInput>
  /** In the title bar, before the name and after it. */
  before?: ReactNode
  actions?: ReactNode
  /** Every key pressed in it, also while none of what is in it has the focus. */
  onKey?: (e: KeyboardEvent<HTMLElement>) => void
  onContextMenu?: MouseEventHandler<HTMLElement>
  /** Takes an Esc for something open in the window; false to let it close the window. */
  onEsc: (box: HTMLElement) => boolean
  children: ReactNode
}) {
  const { setWindows } = state
  const { id, kept, full } = win
  const board = isBoardWindow(win)
  return (
    <FloatingBox
      box={box}
      className={`item-window${plain ? ' plain-bar' : ''}${full ? ' full' : ''}`}
      label={`Item window ${name}`}
      place={{ ...win.at, w: win.size.width, h: win.size.height }}
      least={leastOf(win)}
      room={useFloatingRoom(false)}
      z={drawnZ(win)}
      quiet={win.quiet}
      onUsed={() => setWindows((ws, othersZ) => focusItemWindow(ws, id, othersZ))}
      // In full screen it is as large as the DM View, and keeps the place it goes back to.
      onPlace={({ x, y, w, h }) => !full && setWindows((ws) => placeItemWindow(ws, id, { x, y }, { width: w, height: h }))}
      onKeyDown={(e) => {
        onKey?.(e)
        // Esc closes the window with focus, as its X does; an editor popup that took the Esc (the [[ or / list) stays first.
        // Held down it does one thing only. While the DM places something, the Esc goes on to the Map and ends that; the window stays (#343).
        if (e.key !== 'Escape' || e.defaultPrevented || e.repeat || state.mapTakesEsc()) return
        e.stopPropagation()
        if (!onEsc(e.currentTarget)) state.closeByEsc(id)
      }}
      onContextMenu={onContextMenu}
      {...historyInput}
      barTitle={full ? 'Double-click to leave full screen' : board ? 'Drag to move, double-click for full screen' : kept ? 'Drag to move' : 'Drag to move, double-click to keep open'}
      onBarDoubleClick={() => (board ? state.fullScreen(id) : setWindows((ws) => keepItemWindow(ws, id)))}
      bar={
        <>
          {!plain && <DotsSixIcon size={16} className="muted" />}
          {before}
          <span className="item-window-name">
            {inFolder && <span>{inFolder} /</span>}
            <strong className="item-window-title" title={title}>
              {name}
              {dirty && ' •'}
            </strong>
          </span>
          {actions}
          {!board && (
            <button
              className="toggle icon"
              aria-label="Keep open"
              aria-pressed={kept}
              title={kept ? 'Kept open: click to let the next item replace it' : 'Keep open: the next item opens beside it, instead of in its place'}
              onClick={() => setWindows((ws) => toggleKept(ws, id))}
            >
              <PushPinIcon size={16} weight={kept ? 'fill' : 'regular'} />
            </button>
          )}
          <button className="icon" aria-label="Close" title="Close" onClick={() => void state.close(id)}>
            <XIcon size={16} />
          </button>
        </>
      }
    >
      {children}
    </FloatingBox>
  )
}

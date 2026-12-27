// Where the windows floating over the Map may lie, so that the DM can always reach their title bar and its ✕: whole inside
// the DM View's window and below the Dock, which lies over them.
import { useLayoutEffect, useState } from 'react'
import type { Rect } from '../../../core/types'

/** The gap they keep to the Dock and to what is open under it (px). */
const GAP = 8

/** The room in a `window` below the Dock's box, and with `under`, the box of what is open under the Dock, left of that too. */
export function floatingRoom(window: { width: number; height: number }, dock: Rect | null, under: Rect | null): Rect {
  const y = dock ? Math.ceil(dock.y + dock.height) + GAP : 0
  const right = under?.width ? Math.floor(under.x) - GAP : window.width
  return { x: 0, y, width: right, height: window.height - y }
}

const DOCK = '.dock'
const UNDER_DOCK = '.under-dock'

function roomNow(besideDrawer: boolean): Rect {
  const boxOf = (at: string) => document.querySelector(at)?.getBoundingClientRect() ?? null
  return floatingRoom({ width: window.innerWidth, height: window.innerHeight }, boxOf(DOCK), besideDrawer ? boxOf(UNDER_DOCK) : null)
}

/** The room as it is drawn now, followed; `besideDrawer`: clear of what is open under the Dock, such as the Library drawer. */
export function useFloatingRoom(besideDrawer: boolean): Rect {
  const [room, setRoom] = useState(() => roomNow(besideDrawer))
  useLayoutEffect(() => {
    const follow = () =>
      setRoom((now) => {
        const next = roomNow(besideDrawer)
        return next.y === now.y && next.width === now.width && next.height === now.height ? now : next
      })
    // Both stand at the right edge, so they only move when their size or the window's changes.
    const observer = new ResizeObserver(follow)
    for (const at of [DOCK, UNDER_DOCK]) {
      const el = document.querySelector(at)
      if (el) observer.observe(el)
    }
    window.addEventListener('resize', follow)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', follow)
    }
  }, [besideDrawer])
  return room
}

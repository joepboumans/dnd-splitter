/** PROTOTYPE (#355), D: where a new window opens, so that it covers nothing that is open. Reads the page as it is drawn. */
import type { NoteWindow } from '../noteWindowList'

interface Box { x: number; y: number; w: number; h: number }
const GAP = 10
/** From the size a window likes to the smallest it can be read at. */
const SIZES = [[400, 560], [440, 420], [440, 360], [420, 300], [360, 300], [300, 260], [280, 200]] as const
const IN_THE_WAY = '.combat-column, .rail, .dock, .map-tabs, .send-box, .vault, .float-frame, .sidebar'

const boxOf = (el: Element): Box => {
  const r = el.getBoundingClientRect()
  return { x: r.left, y: r.top, w: r.width, h: r.height }
}
const apart = (a: Box, b: Box) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y

export const windowBox = (id: number): Box | null => {
  const el = document.querySelector(`.note-window[data-win="${id}"]`)
  return el && boxOf(el)
}

/** The roomiest free spot, nearest the Vault; null when nothing fits. */
export function freeSpot(open: NoteWindow[]): Box | null {
  const taken = [
    ...[...document.querySelectorAll(IN_THE_WAY)].filter((e) => (e as HTMLElement).offsetParent).map(boxOf),
    ...open.map((w) => windowBox(w.id) ?? { ...w.at, w: w.size?.w ?? 440, h: w.size?.h ?? 360 }),
  ].filter((b) => b.w && b.h).map((b) => ({ ...b, x: Math.round(b.x), y: Math.round(b.y) }))
  const vault = document.querySelector('.vault')
  // PROTOTYPE (#356): folded, its place is free, so the window opens right under its bar.
  const folded = vault?.classList.contains('folded') ? boxOf(vault) : null
  const near = folded ? { x: folded.x + folded.w, w: 0, y: folded.y + folded.h + GAP, h: 0 } : vault ? boxOf(vault) : { x: innerWidth, y: 62, w: 0, h: 0 }
  for (const [w, h] of SIZES) {
    const xs = [GAP, innerWidth - w - GAP, ...taken.flatMap((b) => [Math.ceil(b.x + b.w) + GAP, b.x - w - GAP])]
    const ys = [62, ...taken.flatMap((b) => [Math.ceil(b.y + b.h) + GAP, b.y - h - GAP])]
    const spots = xs.flatMap((x) => ys.map((y) => ({ x, y, w, h })))
      .filter((s) => s.x >= GAP && s.y >= GAP && s.x + w <= innerWidth - GAP && s.y + h <= innerHeight - GAP && taken.every((b) => apart(s, b)))
    const far = (s: Box) => Math.min(Math.abs(s.x + w - near.x), Math.abs(s.x - near.x - near.w)) + 2 * Math.abs(s.y - near.y)
    if (spots.length) return spots.sort((a, b) => far(a) - far(b))[0]
  }
  return null
}

/** Moves every window `after` has and `before` had not to a free spot; without one it stays where it was put. */
export function arrange(before: NoteWindow[], after: NoteWindow[]): NoteWindow[] {
  return after.map((w) => {
    if (before.some((b) => b.id === w.id) || w.size) return w
    const s = freeSpot(after.filter((o) => o.id !== w.id))
    // Opened by a link, a pin or the search, it is kept open, as with Ctrl+click.
    w = { ...w, reader: w.reader ?? false }
    return s ? { ...w, at: { x: s.x, y: s.y }, size: { w: s.w, h: s.h } } : w
  })
}

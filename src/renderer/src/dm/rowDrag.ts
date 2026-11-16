// Dragging rows and whole Groups by their Grip (ADR-0018), shared by the Start combat screen and the Combat Tracker.
// The real row lifts and follows the pointer up and down; the other lines slide aside to open a gap where it will land.
// Which gaps exist and what a drop does is core/dragOrder.ts; this only measures the lines, moves them and tells the
// screen what was dropped where. Each line on screen carries `data-drag-line` with its `lineKey`.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { draggedKeys, dropAt, lineKey, nearestGap, planDrag, sameGap, type Dragged, type DragPlan, type Drop, type DragRow, type Gap } from '../../../core/dragOrder'

/** Within this many pixels of the list's top or bottom edge, the list scrolls by itself. */
const EDGE = 40
/** The fastest it scrolls, in pixels a frame, right at the edge. */
const MAX_SCROLL = 18
/** How long the lines take to slide (matches the CSS). */
const SLIDE_MS = 150
/** How long a drop may take to come back as a new order before the lines slide back (a refused drop). */
const DROP_WAIT_MS = 600

/** A line's drag props: its key as `data-drag-line`, and while dragging how far it is moved. */
export type LineProps = { 'data-drag-line': string; style?: CSSProperties }

/** The order as text, to see when a drop has come back as a new order. */
function signatureOf(order: DragRow[]): string {
  return order.map((r) => `${r.id}:${r.groupId ?? ''}`).join('|')
}

/** How many lists have a drag going on: Escape then cancels the drag, not whatever else it does (closing a dialog). */
let dragsOn = 0

/** Whether a row is being dragged; Escape belongs to the drag then. */
export function rowDragOn(): boolean {
  return dragsOn > 0
}

interface Measured {
  plan: DragPlan
  moving: Set<string>
  /** Each of `plan.lines`' index by its key. */
  index: Map<string, number>
  heights: number[]
  /** The height the dragged row (or collapsed Group) takes, with the space below it. */
  height: number
  /** The dragged row's middle at the start, from the top of the first line. */
  startCentre: number
  startY: number
  startScroll: number
  scroller: HTMLElement
}

type Phase =
  | { kind: 'pressed'; dragged: Dragged; startY: number }
  | { kind: 'dragging' | 'dropping'; dragged: Dragged; m: Measured; y: number; scroll: number; gap: Gap }
  | { kind: 'returning' }

export interface RowDrag {
  /** The Grip's pointerdown: starts dragging `dragged`. */
  start: (e: ReactPointerEvent, dragged: Dragged) => void
  /** What is being dragged, while it is. */
  dragged: Dragged | null
  /** The Group the gap is inside, which the dragged row joins on drop; null outside every Group. */
  gapGroup: string | null
  /** Props for a line: its key as `data-drag-line`, and while dragging how far it is moved. */
  lineProps: (key: string) => LineProps
  /** Whether a line moves with the pointer. */
  isLifted: (key: string) => boolean
  /** Class for the list: lines slide while a drag goes on. */
  listClass: string
}

/**
 * Pointer dragging over the list in `listRef`, whose rows are `order` (top to bottom). `onDrop` gets what was dragged
 * and what its drop does; Escape, or letting go outside the list, cancels with no call. While a drop is on its way
 * the lines stay where they were dropped until `order` changes (or briefly, when the drop is refused).
 */
export function useRowDrag(listRef: RefObject<HTMLElement>, order: DragRow[], onDrop: (dragged: Dragged, drop: Drop) => void): RowDrag {
  const [phase, setPhase] = useState<Phase | null>(null)
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const onDropRef = useRef(onDrop)
  onDropRef.current = onDrop
  const orderRef = useRef(order)
  orderRef.current = order
  const signature = signatureOf(order)

  // Once pressed (and a dragged Group has collapsed to its header), measure the lines and start following the pointer.
  useLayoutEffect(() => {
    if (phase?.kind !== 'pressed' || !listRef.current) return
    const m = measure(listRef.current, orderRef.current, phase.dragged, phase.startY)
    setPhase(m ? { kind: 'dragging', dragged: phase.dragged, m, y: phase.startY, scroll: m.startScroll, gap: m.plan.start } : null)
  }, [phase, listRef])

  // A drop lands: the new order is drawn in place of the moved lines, with nothing sliding.
  const dropSignature = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (phase?.kind === 'dropping' && dropSignature.current !== signature) setPhase(null)
  }, [signature, phase])
  useEffect(() => {
    if (phase?.kind !== 'dropping' && phase?.kind !== 'returning') return
    const timer = setTimeout(() => setPhase(phase.kind === 'dropping' ? { kind: 'returning' } : null), phase.kind === 'dropping' ? DROP_WAIT_MS : SLIDE_MS + 30)
    return () => clearTimeout(timer)
  }, [phase])

  const following = phase?.kind === 'dragging'
  useEffect(() => {
    if (!following) return
    const move = (y: number, scroll: number) =>
      setPhase((p) => {
        if (p?.kind !== 'dragging') return p
        const centre = p.m.startCentre + (y - p.m.startY) + (scroll - p.m.startScroll)
        const gap = nearestGap(p.m.plan, p.m.heights, p.m.height, centre)
        return { ...p, y, scroll, gap: sameGap(gap, p.gap) ? p.gap : gap }
      })
    const current = () => phaseRef.current
    let lastY = 0
    const onMove = (e: PointerEvent) => {
      const p = current()
      if (p?.kind !== 'dragging') return
      lastY = e.clientY
      move(e.clientY, p.m.scroller.scrollTop)
      if (!frame) frame = requestAnimationFrame(tick)
    }
    const end = (e: PointerEvent | null) => {
      const p = current()
      if (p?.kind !== 'dragging') return
      const inside = e && listRef.current && within(e, listRef.current, p.m.scroller)
      const drop = inside ? dropAt(p.m.plan, p.gap) : null
      if (!drop) return setPhase({ kind: 'returning' })
      dropSignature.current = signatureOf(orderRef.current)
      setPhase({ ...p, kind: 'dropping' })
      onDropRef.current(p.dragged, drop)
    }
    const onUp = (e: PointerEvent) => end(e)
    const onCancel = () => end(null)
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopImmediatePropagation()
      end(null)
    }
    // Near the top or bottom edge the list scrolls, faster closer to the edge. Frames run only while it does.
    let frame = 0
    const tick = () => {
      frame = 0
      const p = current()
      if (p?.kind !== 'dragging') return
      const { scroller } = p.m
      const box = scroller.getBoundingClientRect()
      const up = box.top + EDGE - lastY
      const down = lastY - (box.bottom - EDGE)
      const step = up > 0 ? -Math.ceil((Math.min(up, EDGE) / EDGE) * MAX_SCROLL) : down > 0 ? Math.ceil((Math.min(down, EDGE) / EDGE) * MAX_SCROLL) : 0
      if (!step) return
      const before = scroller.scrollTop
      scroller.scrollTop = before + step
      if (scroller.scrollTop === before) return
      move(lastY, scroller.scrollTop)
      frame = requestAnimationFrame(tick)
    }
    dragsOn++
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    window.addEventListener('keydown', onKey, true)
    return () => {
      dragsOn--
      if (frame) cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [following, listRef])

  const start = (e: ReactPointerEvent, dragged: Dragged) => {
    if (e.button !== 0 || phaseRef.current) return
    e.preventDefault()
    e.stopPropagation()
    setPhase({ kind: 'pressed', dragged, startY: e.clientY })
  }

  const live = phase?.kind === 'dragging' || phase?.kind === 'dropping' ? phase : null
  const lineProps = (key: string): LineProps => {
    if (!live) return { 'data-drag-line': key }
    const { m, gap } = live
    if (m.moving.has(key)) return { 'data-drag-line': key, style: { transform: `translateY(${live.y - m.startY + live.scroll - m.startScroll}px)` } }
    const k = m.index.get(key)
    if (k === undefined) return { 'data-drag-line': key }
    const shift = (k >= gap.at ? m.height : 0) - (k >= m.plan.start.at ? m.height : 0)
    return { 'data-drag-line': key, style: shift ? { transform: `translateY(${shift}px)` } : undefined }
  }
  const dragged = phase && phase.kind !== 'returning' ? phase.dragged : null
  return {
    start,
    dragged,
    gapGroup: live?.gap.groupId ?? null,
    lineProps,
    isLifted: (key) => !!live?.m.moving.has(key),
    listClass: phase?.kind === 'dragging' || phase?.kind === 'returning' ? 'drag-sliding' : phase?.kind === 'dropping' ? 'drag-dropped' : '',
  }
}

/** Measures the lines on screen for a drag of `dragged`; null when it is not in the list. */
function measure(list: HTMLElement, order: DragRow[], dragged: Dragged, startY: number): Measured | null {
  const plan = planDrag(order, dragged)
  if (!plan) return null
  const moving = new Set(draggedKeys(order, dragged))
  const shown = [...list.querySelectorAll<HTMLElement>('[data-drag-line]')].filter((el) => el.getClientRects().length > 0)
  const tops = shown.map((el) => el.getBoundingClientRect().top)
  const space = shown.length > 1 ? Math.max(0, tops[1] - shown[0].getBoundingClientRect().bottom) : 0
  const pitch = new Map<string, number>()
  shown.forEach((el, i) => pitch.set(el.dataset.dragLine!, i + 1 < shown.length ? tops[i + 1] - tops[i] : el.getBoundingClientRect().height + space))
  const keys = plan.lines.map(lineKey)
  const height = [...moving].reduce((sum, key) => sum + (pitch.get(key) ?? 0), 0)
  const firstMoving = shown.findIndex((el) => moving.has(el.dataset.dragLine!))
  if (firstMoving < 0) return null
  const scroller = scrollParent(list)
  return {
    plan,
    moving,
    index: new Map(keys.map((k, i) => [k, i])),
    heights: keys.map((k) => pitch.get(k) ?? 0),
    height,
    startCentre: tops[firstMoving] - tops[0] + height / 2,
    startY,
    startScroll: scroller.scrollTop,
    scroller,
  }
}

/** The element the list scrolls in: itself or its nearest scrolling ancestor. */
function scrollParent(el: HTMLElement): HTMLElement {
  for (let at: HTMLElement | null = el; at; at = at.parentElement) {
    const { overflowY } = getComputedStyle(at)
    if (overflowY === 'auto' || overflowY === 'scroll') return at
  }
  return (document.scrollingElement as HTMLElement | null) ?? document.body
}

/** Whether the pointer let go over the list, where it shows in its scroller. */
function within(e: PointerEvent, list: HTMLElement, scroller: HTMLElement): boolean {
  const a = list.getBoundingClientRect()
  const b = scroller.getBoundingClientRect()
  const top = Math.max(a.top, b.top)
  const bottom = Math.min(a.bottom, b.bottom)
  return e.clientX >= a.left && e.clientX <= a.right && e.clientY >= top && e.clientY <= bottom
}

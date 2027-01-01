/** PROTOTYPE (#297): what the two free boards (A, B) share: lines with text, Frames that take their cards along, the keys. */
import { BaseEdge, EdgeLabelRenderer, MarkerType, getBezierPath, getStraightPath, useInternalNode, type Edge, type EdgeProps, type InternalNode, type Node, type NodeProps } from '@xyflow/react'
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { FRAMES, LINE, LINES, hexOf, type Card, type Colour, type Line } from './demo'

export type CardNode = Node<{ card: Card } & Record<string, unknown>, 'card'>
export type FrameNode = Node<{ title: string; colour?: Colour } & Record<string, unknown>, 'frame'>
export type BoardNode = CardNode | FrameNode
export type BoardLine = Edge<{ text: string; arrow: boolean; colour?: Colour } & Record<string, unknown>, 'line'>
export interface Board { nodes: BoardNode[]; lines: BoardLine[] }

/** What a card or line needs of its board. */
export interface BoardActs {
  typing: string | null
  setTyping: (id: string | null) => void
  setCard: (id: string, card: Card) => void
  setFrame: (id: string, title: string) => void
  /** And at least so wide. */
  setHeight: (id: string, height: number, width?: number) => void
  setLine: (id: string, text: string) => void
  mark: () => void
  /** Half size or less: names only. */
  far: boolean
}
export const ActsContext = createContext<BoardActs>(null!)
export const useActs = () => useContext(ActsContext)

export const lineOf = (l: Line, sides?: [string, string]): BoardLine => ({ id: l.id, type: 'line', source: l.from, target: l.to, sourceHandle: sides?.[0], targetHandle: sides?.[1], data: { text: l.text, arrow: l.arrow, colour: l.colour } })
export const demoLines = (sides?: Record<string, [string, string]>) => LINES.map((l) => lineOf(l, sides?.[l.id]))
export const frameOf = (id: string, [x, y, w, h]: number[]): FrameNode => {
  const f = FRAMES.find((f) => f.id === id)!
  return { id, type: 'frame', position: { x, y }, width: w, height: h, zIndex: -1, dragHandle: '.sb-frame-title', data: { title: f.title, colour: f.colour } }
}
/** A Note's or image's card this small shows only its name; the height is all that is kept of it. */
export const NAME_HEIGHT = 48
export const isSmall = ({ data, height }: { data: CardNode['data']; height?: number }) => ['note', 'image'].includes(data.card.kind) && (height ?? 200) < 72
export const sizeOf = (n: BoardNode) => ({ w: n.width ?? n.measured?.width ?? 200, h: n.height ?? n.measured?.height ?? 44 })
const inside = (n: BoardNode, f: BoardNode) => {
  const [a, b] = [sizeOf(n), sizeOf(f)]
  return n.position.x >= f.position.x && n.position.y >= f.position.y && n.position.x + a.w <= f.position.x + b.w && n.position.y + a.h <= f.position.y + b.h
}
/** What a Frame takes along: every card completely inside it, unless that moves by itself already. */
export const cardsIn = (nodes: BoardNode[], f: BoardNode) => nodes.filter((n) => n.id !== f.id && !n.selected && inside(n, f))
/** The place and size of a Frame around `nodes`. */
export function around(nodes: BoardNode[]) {
  const x = Math.min(...nodes.map((n) => n.position.x)) - 24
  const y = Math.min(...nodes.map((n) => n.position.y)) - 24
  return [x, y, Math.max(...nodes.map((n) => n.position.x + sizeOf(n).w)) + 24 - x, Math.max(...nodes.map((n) => n.position.y + sizeOf(n).h)) + 24 - y]
}
let made = 0
export const newId = () => `new-${++made}`

/** Where the line between two boxes' middles leaves `from`. */
function border(from: InternalNode, to: InternalNode) {
  const box = (n: InternalNode) => ({ x: n.internals.positionAbsolute.x, y: n.internals.positionAbsolute.y, w: n.measured.width ?? 1, h: n.measured.height ?? 1 })
  const [a, b] = [box(from), box(to)]
  const [cx, cy] = [a.x + a.w / 2, a.y + a.h / 2]
  const [dx, dy] = [b.x + b.w / 2 - cx, b.y + b.h / 2 - cy]
  const scale = Math.min(Math.abs(dx) > 0.01 ? (a.w / 2 + 4) / Math.abs(dx) : Infinity, Math.abs(dy) > 0.01 ? (a.h / 2 + 4) / Math.abs(dy) : Infinity)
  return { x: cx + dx * scale, y: cy + dy * scale }
}

function LineText({ id, text, x, y, colour, selected }: { id: string; text: string; x: number; y: number; colour?: string; selected?: boolean }) {
  const { typing, setTyping, setLine } = useActs()
  const on = typing === id
  if (!text && !on && !selected) return null
  return (
    <EdgeLabelRenderer>
      <div className={`sb-line-text nodrag nopan${selected ? ' picked' : ''}`} style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px)`, color: colour }} onDoubleClick={(e) => (e.stopPropagation(), setTyping(id))}>
        {on ? <LineInput text={text} onDone={(t) => (setLine(id, t), setTyping(null))} /> : text || <span className="muted">Double-click for text</span>}
      </div>
    </EdgeLabelRenderer>
  )
}
export function LineInput({ text, onDone }: { text: string; onDone: (text: string) => void }) {
  const [now, setNow] = useState(text)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => input.current?.select(), [])
  return <input ref={input} autoFocus aria-label="Text on the line" value={now} style={{ width: `${Math.max(9, now.length + 2)}ch` }} onChange={(e) => setNow(e.target.value)} onBlur={() => onDone(now)} onKeyDown={(e) => (e.stopPropagation(), (e.key === 'Enter' || e.key === 'Escape') && onDone(e.key === 'Enter' ? now : text))} />
}

const styled = (data: BoardLine['data'], selected?: boolean) => ({ stroke: hexOf(data?.colour) ?? LINE, strokeWidth: selected ? 3.5 : 2.25 })
/** A curve from side to side. */
export function CurvedLine({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, selected, markerEnd, away = false }: EdgeProps<BoardLine> & { away?: boolean }) {
  // From the card's edge, not from the edge of its dot.
  const [inX, inY] = { left: [7, 0], right: [-7, 0], top: [0, 7], bottom: [0, -7] }[sourcePosition]
  const [path, x, y] = getBezierPath({ sourceX: sourceX + inX, sourceY: sourceY + inY, targetX, targetY, sourcePosition, targetPosition, curvature: 0.3 })
  if (away) return <BaseEdge id={id} path={path} markerEnd={markerEnd} style={{ ...styled(data, selected), opacity: 0.25 }} interactionWidth={18} />
  return <><BaseEdge id={id} path={path} markerEnd={markerEnd} style={styled(data, selected)} interactionWidth={18} /><LineText id={id} text={data?.text ?? ''} x={x} y={y} colour={hexOf(data?.colour)} selected={selected} /></>
}
/** The shortest way between two cards, whatever their sides. */
export function StraightLine({ id, source, target, data, selected, markerEnd, away = false }: EdgeProps<BoardLine> & { away?: boolean }) {
  const [from, to] = [useInternalNode(source), useInternalNode(target)]
  if (!from || !to) return null
  const [a, b] = [border(from, to), border(to, from)]
  const [path, x, y] = getStraightPath({ sourceX: a.x, sourceY: a.y, targetX: b.x, targetY: b.y })
  if (away) return <BaseEdge id={id} path={path} markerEnd={markerEnd} style={{ ...styled(data, selected), opacity: 0.25 }} interactionWidth={18} />
  return <><BaseEdge id={id} path={path} markerEnd={markerEnd} style={styled(data, selected)} interactionWidth={18} /><LineText id={id} text={data?.text ?? ''} x={x} y={y} colour={hexOf(data?.colour)} selected={selected} /></>
}
/** The lines with their arrows, which follow their colour. */
export const withArrows = (lines: BoardLine[]) => lines.map((l) => ({ ...l, markerEnd: l.data!.arrow ? { type: MarkerType.ArrowClosed, color: hexOf(l.data!.colour) ?? LINE, width: 16, height: 16 } : undefined }))

/** A Frame's title, typed in place. */
export function FrameTitle({ id, data }: Pick<NodeProps<FrameNode>, 'id' | 'data'>) {
  const { typing, setTyping, setFrame } = useActs()
  return (
    <div className="sb-frame-title" style={{ background: hexOf(data.colour) ?? LINE }} title="Drag to move the Frame with its cards, double-click to rename it" onDoubleClick={(e) => (e.stopPropagation(), setTyping(id))}>
      {typing === id ? <LineInput text={data.title} onDone={(t) => (setFrame(id, t || data.title), setTyping(null))} /> : data.title}
    </div>
  )
}

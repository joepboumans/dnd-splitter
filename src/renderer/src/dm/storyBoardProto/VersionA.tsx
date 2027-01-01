/** PROTOTYPE (#297), A "Open Notes": whole Notes on a free board, to read, scroll and type in where they lie. What the questions so far decided. */
import { Handle, NodeResizer, Position, type NodeProps } from '@xyflow/react'
import { useContext, type CSSProperties, type MutableRefObject } from 'react'
import { CARDS, FRAMES, hexOf, PLACES_A, SIDES_A, type Card } from './demo'
import { FreeBoard, type BoardKit } from './FreeBoard'
import { CurvedLine, demoLines, frameOf, FrameTitle, useActs, type CardNode, type FrameNode } from './flow'
import { CardBody, CardIcon, nameOfCard, TypeText, useHost } from './shared'
import { NearContext } from './VersionB'

const SIDES = [['t', Position.Top], ['r', Position.Right], ['b', Position.Bottom], ['l', Position.Left]] as const
/** `small`, and what fades, are D's. */
export function CardA({ id, data: { card }, selected, small = false }: NodeProps<CardNode> & { small?: boolean }) {
  const near = useContext(NearContext)
  const acts = useActs()
  const { openNote } = useHost()
  const typing = acts.typing === id && (card.kind === 'note' || card.kind === 'text')
  return (
    <>
      <NodeResizer isVisible={selected && !acts.far} minWidth={120} minHeight={44} onResizeStart={acts.mark} />
      {SIDES.map(([side, position]) => <Handle key={side} id={side} type="source" position={position} className="sb-dot" />)}
      <div className={`sb-card ${card.kind}${selected ? ' picked' : ''}${small ? ' small' : ''}${near && !near.has(id) ? ' away' : ''}`} style={{ '--c': hexOf(card.colour) } as CSSProperties}>
        {small && !acts.far && <CardIcon kind={card.kind} size={17} />}
        {(card.kind === 'note' || small || acts.far) && (
          <button className="sb-name" title={card.path ? 'Open it in its own window' : undefined} tabIndex={-1} onClick={() => card.path && openNote(card.path)}>
            <span>{nameOfCard(card)}</span>
          </button>
        )}
        {!acts.far && !small && (typing ? <TypeText card={card} onText={(text) => acts.setCard(id, { ...card, text })} done={() => acts.setTyping(null)} /> : <div className={`sb-body${selected ? ' nowheel' : ''}`}><CardBody card={card} /></div>)}
        {acts.far && !small && card.kind === 'image' && <div className="sb-body"><CardBody card={card} /></div>}
      </div>
    </>
  )
}
export function FrameA({ id, data, selected }: NodeProps<FrameNode>) {
  const acts = useActs()
  return (
    <>
      <NodeResizer isVisible={selected} minWidth={120} minHeight={80} onResizeStart={acts.mark} />
      <FrameTitle id={id} data={data} />
      <div className={`sb-frame${selected ? ' picked' : ''}`} style={{ '--c': hexOf(data.colour) } as CSSProperties} />
    </>
  )
}
const nodeTypes = { card: CardA, frame: FrameA }
const edgeTypes = { line: CurvedLine }
const first = () => ({
  nodes: [
    ...FRAMES.map((f) => frameOf(f.id, PLACES_A[f.id])),
    ...Object.entries(CARDS).map(([id, card]): CardNode => ({ id, type: 'card', position: { x: PLACES_A[id][0], y: PLACES_A[id][1] }, width: PLACES_A[id][2], height: PLACES_A[id][3], data: { card } })),
  ],
  lines: demoLines(SIDES_A),
})
export const sizeFor = (c: Card) => (c.kind === 'note' ? { width: 260, height: 220 } : c.kind === 'image' ? { width: 260, height: 180 } : { width: 220, height: 64 })

/** As tall as its text; `now` is its height, where the board does not know it yet. */
export function whole(id: string, { board, acts }: BoardKit, now?: number) {
  const body = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"] .sb-body`)
  const node = board.nodes.find((n) => n.id === id)
  if (body && node) acts.setHeight(id, Math.ceil((now ?? node.height ?? 200) + body.scrollHeight - body.clientHeight + 2))
}
export function VersionA({ fit }: { fit: MutableRefObject<() => void> }) {
  const { openNote } = useHost()
  return (
    <FreeBoard
      name="A"
      first={first}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      sizeFor={sizeFor}
      fit={fit}
      onWhole={whole}
      onDoubleClickCard={(n, { acts }) => (n.data.card.kind === 'image' ? openNote(n.data.card.path!) : n.data.card.kind !== 'web' && acts.setTyping(n.id))}
    />
  )
}

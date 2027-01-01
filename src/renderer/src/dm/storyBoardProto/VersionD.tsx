/**
 * PROTOTYPE (#297), D "Chosen": what the owner picked after A, B and C. A's board, on which a small card shows only its name,
 * with two things from B: a picked card fades the cards it is not joined to, and a tool column.
 */
import { Position, useInternalNode, type EdgeProps, type InternalNode, type NodeProps } from '@xyflow/react'
import { useContext, useState, type MutableRefObject } from 'react'
import { CARDS, FRAMES, PLACES_D } from './demo'
import { FreeBoard, type BoardKit, type Tool } from './FreeBoard'
import { CurvedLine, demoLines, frameOf, isSmall, NAME_HEIGHT, type BoardLine, type CardNode } from './flow'
import { useHost } from './shared'
import { CardA, FrameA, sizeFor, whole } from './VersionA'
import { Follow, NearContext, PickedContext, Tools } from './VersionB'

const CardD = (card: NodeProps<CardNode>) => <CardA {...card} small={isSmall({ data: card.data, height: card.height })} />

const box = (n: InternalNode) => ({ x: n.internals.positionAbsolute.x, y: n.internals.positionAbsolute.y, w: n.measured.width ?? 1, h: n.measured.height ?? 1 })
type Box = ReturnType<typeof box>
/** The side of `a` that looks at `b`: along the way with the most room between them. */
function sideTo(a: Box, b: Box) {
  const [dx, dy] = [b.x + b.w / 2 - a.x - a.w / 2, b.y + b.h / 2 - a.y - a.h / 2]
  if (Math.abs(dx) - (a.w + b.w) / 2 > Math.abs(dy) - (a.h + b.h) / 2) return dx > 0 ? Position.Right : Position.Left
  return dy > 0 ? Position.Bottom : Position.Top
}
/** The middle of a side, as far out as a dot there reaches. */
const middleOf = (a: Box, side: Position) => ({
  x: side === Position.Left ? a.x - 7 : side === Position.Right ? a.x + a.w + 7 : a.x + a.w / 2,
  y: side === Position.Top ? a.y - 7 : side === Position.Bottom ? a.y + a.h + 7 : a.y + a.h / 2,
})
/** A line without a side of its own takes the nearest; another card's line steps back. */
function LineD(line: EdgeProps<BoardLine>) {
  const picked = useContext(PickedContext)
  const [from, to] = [useInternalNode(line.source), useInternalNode(line.target)]
  if (!from || !to) return null
  const [a, b] = [box(from), box(to)]
  const own = { ...line }
  if (!line.sourceHandleId) {
    own.sourcePosition = sideTo(a, b)
    ;({ x: own.sourceX, y: own.sourceY } = middleOf(a, own.sourcePosition))
  }
  if (!line.targetHandleId) {
    own.targetPosition = sideTo(b, a)
    ;({ x: own.targetX, y: own.targetY } = middleOf(b, own.targetPosition))
  }
  return <CurvedLine {...own} away={!!picked && line.source !== picked && line.target !== picked} />
}

const nodeTypes = { card: CardD, frame: FrameA }
const edgeTypes = { line: LineD }
const first = () => ({
  nodes: [
    ...FRAMES.map((f) => frameOf(f.id, PLACES_D[f.id])),
    ...Object.entries(CARDS).map(([id, card]): CardNode => ({ id, type: 'card', position: { x: PLACES_D[id][0], y: PLACES_D[id][1] }, width: PLACES_D[id][2], height: PLACES_D[id][3], data: { card } })),
  ],
  lines: demoLines(),
})
/** A small card opens first: only then it has a text to measure. */
function open(id: string, kit: BoardKit) {
  const node = kit.board.nodes.find((n) => n.id === id) as CardNode
  if (!isSmall(node)) return whole(id, kit)
  const { width, height } = sizeFor(node.data.card)
  kit.acts.setHeight(id, height, width)
  if (node.data.card.kind === 'note') setTimeout(() => whole(id, kit, height), 60)
}
export function VersionD({ fit }: { fit: MutableRefObject<() => void> }) {
  const { openNote } = useHost()
  const [tool, setTool] = useState<Tool>('select')
  const [picked, setPicked] = useState<string | null>(null)
  const [near, setNear] = useState<Set<string> | null>(null)
  return (
    <PickedContext.Provider value={picked}><NearContext.Provider value={near}>
      <FreeBoard
        name="D"
        first={first}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        sizeFor={sizeFor}
        fit={fit}
        tool={tool}
        onToolDone={() => setTool('select')}
        onWhole={open}
        onName={(id, { acts }) => acts.setHeight(id, NAME_HEIGHT)}
        onDoubleClickCard={(n, { acts }) => {
          const { kind, path } = n.data.card
          if (kind === 'image') openNote(path!)
          if (kind === 'image' || kind === 'web') return
          acts.setTyping(n.id)
          if (isSmall(n)) acts.setHeight(n.id, sizeFor(n.data.card).height, sizeFor(n.data.card).width)
        }}
      >
        {(kit) => (
          <>
            <Follow kit={kit} picked={picked} onPicked={(id, near) => (setPicked(id), setNear(near))} />
            <Tools tool={tool} onTool={setTool} />
          </>
        )}
      </FreeBoard>
    </NearContext.Provider></PickedContext.Provider>
  )
}

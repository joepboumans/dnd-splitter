import { Background, ConnectionMode, MarkerType, ReactFlow, ReactFlowProvider, useReactFlow, useReactFlowStoreApi, useViewportStore, type Position } from '@xyflow/react'
import '@xyflow/react/base.css'
import { useCallback, useLayoutEffect, useMemo, useRef, type MutableRefObject } from 'react'
import { BOARD_SIDES, lineSides, sideMiddle, type BoardBox, type BoardCard, type BoardFrame, type BoardLine, type StoryBoard } from '../../../../core/storyBoard'
import { boardColour, isFar } from './boardLooks'
import { Card, type CardNode } from './Card'
import { Frame, type FrameNode } from './Frame'
import { Line, type LineEdge } from './Line'

// The one file that React Flow is loaded with, and only when a board opens (StoryBoardWindow.tsx): import it nowhere else but in what this draws.

const nodeTypes = { card: Card, frame: Frame }
const edgeTypes = { line: Line }
/** The whole board with room for the Frames' titles above it, never larger than it is. */
const SHOW_ALL = { padding: { top: '52px', right: '24px', bottom: '44px', left: '24px' }, maxZoom: 1 } as const

/** A Story Board, drawn: it can be moved and zoomed. `showAll` is given what shows the whole board. */
export default function Board(props: { id: string; board: StoryBoard; showAll: MutableRefObject<() => void> }) {
  return (
    <ReactFlowProvider>
      <Canvas {...props} />
    </ReactFlowProvider>
  )
}

function Canvas({ id, board, showAll }: { id: string; board: StoryBoard; showAll: MutableRefObject<() => void> }) {
  const { fitView } = useReactFlow()
  const far = useViewportStore(isFar)
  const host = useRef<HTMLDivElement>(null)
  const nodes = useMemo(() => [...board.frames.map(frameNode), ...board.cards.map(cardNode)], [board])
  const edges = useMemo(() => {
    const boxes = new Map([...board.frames, ...board.cards].map((b) => [b.id, b]))
    return board.lines.map((line) => lineEdge(line, boxes))
  }, [board])
  useLayoutEffect(() => {
    showAll.current = () => void fitView(SHOW_ALL)
  }, [showAll, fitView])
  // Names keep their size on the screen from afar: only then, as each change of `--k` has every card styled and drawn again.
  const { viewportStore } = useReactFlowStoreApi()
  const k = useRef(0)
  const sizeNames = useCallback(() => {
    const view = viewportStore.getState()
    const next = isFar(view) ? 1 / view.transform[2] : 1
    const off = next / k.current
    // So in a move they may be a quarter off, or zooming isn't smooth (storyBoardSpeed.spec.ts). Its end puts them right.
    if (off === 1 || (host.current!.hasAttribute('data-moving') && off > 0.8 && off < 1.25)) return
    host.current!.style.setProperty('--k', String((k.current = next)))
  }, [viewportStore])
  useLayoutEffect(() => {
    sizeNames()
    return viewportStore.subscribe(sizeNames)
  }, [viewportStore, sizeNames])
  const setMoving = (moving: boolean) => {
    host.current!.toggleAttribute('data-moving', moving)
    sizeNames()
  }
  return (
    <div ref={host} className={far ? 'board-canvas far' : 'board-canvas'}>
      <ReactFlow
        id={id}
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        // What is out of view isn't drawn. Each card and Frame says where its lines leave it (`node`), for the lines to one that isn't.
        onlyRenderVisibleElements
        // A side is where a line starts as well as where one ends.
        connectionMode={ConnectionMode.Loose}
        zIndexMode="manual"
        fitView
        fitViewOptions={SHOW_ALL}
        minZoom={0.1}
        maxZoom={2}
        zoomOnDoubleClick={false}
        onMoveStart={() => setMoving(true)}
        onMoveEnd={() => setMoving(false)}
        nodesDraggable={false}
        nodesConnectable={false}
        nodesFocusable={false}
        edgesFocusable={false}
        elementsSelectable={false}
        disableKeyboardA11y
        // These would listen in the whole app.
        deleteKeyCode={null}
        selectionKeyCode={null}
        multiSelectionKeyCode={null}
        panActivationKeyCode={null}
        zoomActivationKeyCode={null}
        proOptions={{ hideAttribution: true }}
      >
        <Background gap={24} size={1.4} color="var(--line)" />
      </ReactFlow>
    </div>
  )
}

/** Where a card or Frame is, how large, and where its lines leave it, all in whole pixels: React Flow compares it with what it measures. */
function node(box: BoardBox) {
  const size = { width: Math.max(1, Math.round(box.width)), height: Math.max(1, Math.round(box.height)) }
  const handles = BOARD_SIDES.map((side) => ({ id: side, type: 'source' as const, position: side as Position, ...sideMiddle({ ...box, ...size, x: 0, y: 0 }, side), width: 0, height: 0 }))
  return { id: box.id, position: { x: box.x, y: box.y }, ...size, measured: size, handles }
}
const cardNode = (card: BoardCard): CardNode => ({ ...node(card), type: 'card', data: { card } })
/** Under all cards and lines. */
const frameNode = (frame: BoardFrame): FrameNode => ({ ...node(frame), type: 'frame', zIndex: -1, data: { frame } })

function lineEdge(line: BoardLine, boxes: ReadonlyMap<string, BoardBox>): LineEdge {
  const { from, to, colour } = line
  const [sourceHandle, targetHandle] = lineSides(line, boxes.get(from.id)!, boxes.get(to.id)!)
  const arrow = { type: MarkerType.ArrowClosed, color: boardColour(colour) ?? 'var(--board-line)', width: 16, height: 16 }
  return { id: line.id, type: 'line', source: from.id, target: to.id, sourceHandle, targetHandle, markerStart: from.arrow ? arrow : undefined, markerEnd: to.arrow ? arrow : undefined, data: { line } }
}

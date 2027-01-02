import { MarkerType, type NodeChangeset, type Position } from '@xyflow/react'
import { useCallback, useState } from 'react'
import { BOARD_SIDES, lineSides, sideMiddle, type BoardBox, type BoardLine, type StoryBoard } from '../../../../core/storyBoard'
import { boardColour } from './boardLooks'
import type { CardNode } from './Card'
import type { FrameNode } from './Frame'
import type { LineEdge } from './Line'

// What is on a board as React Flow draws it. Cards and Frames are its nodes, lines its edges.

export type BoardNode = CardNode | FrameNode

/**
 * The cards and Frames of `board` as the DM has them now: also which are picked, and where one is while it is dragged or resized. That is
 * only drawn; what is let go of there goes in the file (`BoardChanges`), and comes back from it as the next `board`.
 */
export function useBoardNodes(board: StoryBoard) {
  const [held, setHeld] = useState(() => ({ board, nodes: nodesOf(board, []) }))
  // In the same draw as the change itself, or a card that was let go of would be back at its old place for a moment.
  if (held.board !== board) setHeld({ board, nodes: nodesOf(board, held.nodes) })
  const setNodes = useCallback((change: (nodes: BoardNode[]) => BoardNode[]) => setHeld((now) => ({ ...now, nodes: change(now.nodes) })), [])
  const onNodesChange = useCallback(
    (changes: NodeChangeset<BoardNode>) =>
      setNodes((nodes) => {
        const sizes = new Map(nodes.map((n) => [n.id, n]))
        return changes.applyTo(nodes).map((n) => {
          const was = sizes.get(n.id)!
          return n.width === was.width && n.height === was.height ? n : { ...n, handles: handlesOf(n.width!, n.height!) }
        })
      }),
    [setNodes],
  )
  return { nodes: held.nodes, setNodes, onNodesChange }
}

/** Those of `board`, taking from `before` what is picked and what the DM has hold of. What didn't change is the same object, which draws nothing. */
function nodesOf(board: StoryBoard, before: BoardNode[]): BoardNode[] {
  const old = new Map(before.map((n) => [n.id, n]))
  const nodes: BoardNode[] = [
    // Under all cards and lines. The board is moved and picked from in a Frame as beside it.
    ...board.frames.map((frame): FrameNode => ({ ...node(frame), type: 'frame', zIndex: -1, selectable: false, draggable: false, data: { frame } })),
    ...board.cards.map((card): CardNode => ({ ...node(card), type: 'card', data: { card } })),
  ]
  return nodes.map((next) => {
    const was = old.get(next.id)
    if (was?.type !== next.type) return next
    if (JSON.stringify(was.data) === JSON.stringify(next.data)) return was
    if (!was.dragging && !was.resizing) return { ...next, selected: was.selected } as BoardNode
    return { ...was, data: next.data } as BoardNode
  })
}

/** Where a card or Frame is, how large, and where its lines leave it, all in whole pixels: React Flow compares it with what it measures. */
function node(box: BoardBox) {
  const size = { width: Math.max(1, Math.round(box.width)), height: Math.max(1, Math.round(box.height)) }
  return { id: box.id, position: { x: box.x, y: box.y }, ...size, measured: size, handles: handlesOf(size.width, size.height) }
}
const handlesOf = (width: number, height: number) => BOARD_SIDES.map((side) => ({ id: side, type: 'source' as const, position: side as Position, ...sideMiddle({ id: '', x: 0, y: 0, width, height }, side), width: 0, height: 0 }))

/** The lines of `board`. */
export function edgesOf(board: StoryBoard): LineEdge[] {
  const boxes = new Map([...board.frames, ...board.cards].map((b) => [b.id, b]))
  return board.lines.map((line) => lineEdge(line, boxes))
}

function lineEdge(line: BoardLine, boxes: ReadonlyMap<string, BoardBox>): LineEdge {
  const { from, to, colour } = line
  const [sourceHandle, targetHandle] = lineSides(line, boxes.get(from.id)!, boxes.get(to.id)!)
  const arrow = { type: MarkerType.ArrowClosed, color: boardColour(colour) ?? 'var(--board-line)', width: 16, height: 16 }
  return {
    id: line.id, type: 'line', source: from.id, target: to.id, sourceHandle, targetHandle, markerStart: from.arrow ? arrow : undefined, markerEnd: to.arrow ? arrow : undefined, data: { line },
    // Or a box drawn around cards would pick their lines too.
    selectable: false,
  }
}

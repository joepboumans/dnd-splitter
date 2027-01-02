import { BaseEdge, EdgeLabelRenderer, getBezierPath, useInternalNode, type Edge, type EdgeProps, type InternalNode, type Position } from '@xyflow/react'
import { memo } from 'react'
import { lineSides, sideMiddle, type BoardBox, type BoardLine } from '../../../../core/storyBoard'
import { inColour } from './boardLooks'

/** `joined`: to the one card that is picked. */
export type LineEdge = Edge<{ line: BoardLine; joined?: boolean }, 'line'>

/** An arrow stops this far from its card, so that its point shows. */
const ARROW_GAP = 7
const OUT: Record<Position, [x: number, y: number]> = { left: [-ARROW_GAP, 0], right: [ARROW_GAP, 0], top: [0, -ARROW_GAP], bottom: [0, ARROW_GAP] } as Record<Position, [number, number]>

/** Where a line that lacks a side in the file leaves and ends: at the nearest sides, also while one of its cards is dragged. Nothing for any other. */
function useNearest({ line }: { line: BoardLine }, source: string, target: string) {
  const loose = !line.from.side || !line.to.side
  const [from, to] = [useInternalNode(loose ? source : ''), useInternalNode(loose ? target : '')]
  if (!from || !to) return {}
  const [a, b] = [boxOf(from), boxOf(to)]
  const [start, end] = lineSides(line, a, b)
  const [{ x: sourceX, y: sourceY }, { x: targetX, y: targetY }] = [sideMiddle(a, start), sideMiddle(b, end)]
  return { sourceX, sourceY, targetX, targetY, sourcePosition: start as Position, targetPosition: end as Position }
}
const boxOf = ({ id, internals, measured }: InternalNode): BoardBox => ({ id, ...internals.positionAbsolute, width: measured.width!, height: measured.height! })

export const Line = memo(function Line({ id, source, target, data, markerStart, markerEnd, ...ends }: EdgeProps<LineEdge>) {
  const { text, colour } = data!.line
  const { sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition } = { ...ends, ...useNearest(data!, source, target) }
  const [startX, startY] = markerStart ? OUT[sourcePosition] : [0, 0]
  const [endX, endY] = markerEnd ? OUT[targetPosition] : [0, 0]
  const [path, x, y] = getBezierPath({ sourceX: sourceX + startX, sourceY: sourceY + startY, targetX: targetX + endX, targetY: targetY + endY, sourcePosition, targetPosition, curvature: 0.3 })
  return (
    <>
      <BaseEdge id={id} className="board-line" path={path} markerStart={markerStart} markerEnd={markerEnd} style={inColour(colour)} interactionWidth={0} />
      {text && (
        <EdgeLabelRenderer>
          <div className={data!.joined ? 'board-line-text joined' : 'board-line-text'} style={{ ...inColour(colour), transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` }}>
            {text}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
})

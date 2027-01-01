import { BaseEdge, EdgeLabelRenderer, getBezierPath, type Edge, type EdgeProps, type Position } from '@xyflow/react'
import { memo } from 'react'
import type { BoardLine } from '../../../../core/storyBoard'
import { inColour } from './boardLooks'

export type LineEdge = Edge<{ line: BoardLine }, 'line'>

/** An arrow stops this far from its card, so that its point shows. */
const ARROW_GAP = 7
const OUT: Record<Position, [x: number, y: number]> = { left: [-ARROW_GAP, 0], right: [ARROW_GAP, 0], top: [0, -ARROW_GAP], bottom: [0, ARROW_GAP] } as Record<Position, [number, number]>

export const Line = memo(function Line({ id, data, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, markerStart, markerEnd }: EdgeProps<LineEdge>) {
  const { text, colour } = data!.line
  const [startX, startY] = markerStart ? OUT[sourcePosition] : [0, 0]
  const [endX, endY] = markerEnd ? OUT[targetPosition] : [0, 0]
  const [path, x, y] = getBezierPath({ sourceX: sourceX + startX, sourceY: sourceY + startY, targetX: targetX + endX, targetY: targetY + endY, sourcePosition, targetPosition, curvature: 0.3 })
  return (
    <>
      <BaseEdge id={id} className="board-line" path={path} markerStart={markerStart} markerEnd={markerEnd} style={inColour(colour)} interactionWidth={0} />
      {text && (
        <EdgeLabelRenderer>
          <div className="board-line-text" style={{ ...inColour(colour), transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` }}>
            {text}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
})

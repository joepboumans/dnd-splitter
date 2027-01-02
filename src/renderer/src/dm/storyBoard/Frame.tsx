import type { Node, NodeProps } from '@xyflow/react'
import { memo } from 'react'
import type { BoardFrame } from '../../../../core/storyBoard'
import { inColour } from './boardLooks'
import { Sides } from './Sides'

export type FrameNode = Node<{ frame: BoardFrame }, 'frame'>

export const Frame = memo(function Frame({ data: { frame } }: NodeProps<FrameNode>) {
  return (
    <section className="board-frame" aria-label={`Frame ${frame.title}`} style={inColour(frame.colour)}>
      {frame.title && <h4 className="board-frame-title">{frame.title}</h4>}
      <Sides />
    </section>
  )
})

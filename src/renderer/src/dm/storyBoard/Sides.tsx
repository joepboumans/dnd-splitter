import { Handle, type Position } from '@xyflow/react'
import { BOARD_SIDES } from '../../../../core/storyBoard'

/** Where lines leave a card or Frame, unseen. React Flow looks for these once it is drawn, also after it was told where they are (`node` in Board.tsx). */
export function Sides() {
  return (
    <>
      {BOARD_SIDES.map((side) => (
        <Handle key={side} id={side} type="source" position={side as Position} isConnectable={false} />
      ))}
    </>
  )
}

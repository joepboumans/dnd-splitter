import { useEffect, useReducer, useRef } from 'react'
import { createPortal } from 'react-dom'
import type { BoardCard } from '../../../../core/storyBoard'
import { useBoard } from './boardHost'
import { Face } from './Card'

/** Draws a Note's card out of sight, at its width and as tall as all of its text, and says how tall that is. Also for one that shows only its name, or is seen from afar. */
export function WholeCard({ card, onHeight }: { card: BoardCard; onHeight: (height: number) => void }) {
  const { files } = useBoard()
  const box = useRef<HTMLElement>(null)
  // Drawn again with each file that comes in, as what is in the card is: one of those can ask for more.
  const [, draw] = useReducer((n: number) => n + 1, 0)
  useEffect(() => files.onChange(draw), [files])
  useEffect(() => {
    if (files.reading) return
    let over = false
    // An image that can't be drawn takes no more room later either.
    const images = [...box.current!.querySelectorAll('img')].map((img) => img.decode().catch(() => {}))
    void Promise.all(images).then(() => over || onHeight(Math.ceil(box.current!.getBoundingClientRect().height)))
    return () => void (over = true)
  })
  return createPortal(
    <div className="board-measure" style={{ width: card.width }}>
      <Face card={card} far={false} low={false} box={box} />
    </div>,
    document.body,
  )
}

import { CaretLeftIcon, CaretRightIcon, SwordIcon } from '@phosphor-icons/react'
import type { TurnBox } from '../../../core/turnBox'
import { HpReadout } from './combatControls'

/**
 * What is left of the Combat column during Combat while the Combat Tracker is closed (#390): whose turn it is, Previous and
 * Next turn, and a way back to the tracker. The Details of what is selected go under it.
 */
export function TurnBar({ turn, onTurn, onOpenTracker }: { turn: TurnBox; onTurn: (step: 1 | -1) => void; onOpenTracker: () => void }) {
  const { name, hp } = turn.active
  return (
    <section className="turn-bar" aria-label="Turn bar">
      <button className="icon" onClick={() => onTurn(-1)} title="Previous turn (Shift+N)" aria-label="Previous turn">
        <CaretLeftIcon size={16} />
      </button>
      <div className="turn-bar-who">
        <div className="turn-bar-name" title={name}>
          {name}
        </div>
        <div className="muted small">
          Round {turn.round}
          {hp && (
            <>
              {' · '}
              <HpReadout hp={hp} /> HP
            </>
          )}
        </div>
      </div>
      <button className="primary" onClick={() => onTurn(1)} title="Next turn (N)" aria-label="Next turn">
        Next <CaretRightIcon size={14} />
      </button>
      <button className="icon" onClick={onOpenTracker} title="Open the Combat Tracker (T)" aria-label="Open the Combat Tracker">
        <SwordIcon size={16} />
      </button>
    </section>
  )
}

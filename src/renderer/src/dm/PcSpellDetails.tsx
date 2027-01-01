// What the DM reads of a spell on a PC's Character Sheet, as that PC casts it (#488, ADR-0041): in its Combat options and its Turn
// box, and in the Character Sheet, in the Details and in its window.
import { useContext, useEffect, useRef, type ReactNode } from 'react'
import type { PcSpell } from '../../../core/pcSpells'
import { TEXT_DETAILS } from '../../../core/spellWording'
import { BLANK, levelName } from './characterSheetParts'
import { usePopoverEscape } from './dialogs'
import { PlaceSheetSpellContext } from './placeEffect'
import { SpellLines } from './SpellCard'
import { spellLine } from './spellSearch'

/** Why a detail is this PC's, beside it: " · Spell Sniper". */
const Why = ({ by }: { by?: string }) => (by ? <span className="co-why"> · {by}</span> : null)

/**
 * A line for each detail, then the sheet's own line and the Library's text, each with the features that changed it; `action` is beside the name. Under
 * the button that has `id` as its `aria-controls`. `onEsc` closes it, for one in a panel: a window takes the Esc itself.
 */
export function PcSpellDetails({ spell, id, action, onEsc }: { spell: PcSpell; id: string; action?: ReactNode; onEsc?: () => void }) {
  const { name, details, changed, summary, summaryChangedBy, text } = spell
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    box.current?.scrollIntoView({ block: 'nearest' })
    // One with a long text is cut off at its end and not at its start: what the DM clicked stays in view.
    document.querySelector(`[aria-controls="${id}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [name, id])
  const placing = useContext(PlaceSheetSpellContext)?.placing ?? false
  // While placing, Esc cancels that first and leaves the spell's details to read.
  usePopoverEscape(() => onEsc?.(), !!onEsc && !placing)
  const lines = TEXT_DETAILS.map(({ detail, name }) => [name, <>{spellLine(details, detail) || BLANK}<Why by={changed[detail]} /></>] as const)
  // It stands under its level, so that is a line only when the PC has it at another.
  const level = changed.level && details.level !== undefined ? [['Level', <>{levelName(details.level)}<Why by={changed.level} /></>] as const] : []
  return (
    <div ref={box} id={id} className="co-spell-details" role="group" aria-label={name}>
      <div className="co-spell-head">
        <strong>{name}</strong>
        {action}
      </div>
      <SpellLines lines={[...level, ...lines]} />
      {(summary || summaryChangedBy.length > 0) && (
        <p className="sb-notes">
          {summary || BLANK}
          <Why by={summaryChangedBy.join(', ')} />
        </p>
      )}
      {text && <p className="sb-notes co-spell-text">{text}</p>}
    </div>
  )
}

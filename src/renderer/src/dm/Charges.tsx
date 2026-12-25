// The Charges in a PC's Combat options (#438), which the DM spends and restores: pips for a few, a number for more.
import { MinusIcon, PlusIcon } from '@phosphor-icons/react'
import { chargesLine, recoveryText, type OptionCharges } from '../../../core/combatOptions'
import type { ChargeCount, ChargesFor } from '../../../core/sheetTracking'
import { TextField } from './fields'
import { Pips } from './Pips'

/** Sets how many Charges of one slot level or feature are spent. */
export type OnSpend = (of: ChargesFor, spent: number) => void

const MOST_PIPS = 6

/** `what` names them: "Charges of Rally", "1st level spell slots". */
export function ChargeCounter({ what, count: { spent, max }, onChange }: { what: string; count: ChargeCount; onChange: (spent: number) => void }) {
  if (max <= MOST_PIPS) {
    return (
      <span className="charge-pips" role="group" aria-label={`Spent ${what}: ${spent} of ${max}`} title="Filled is spent: click to spend, click the last filled one to restore it">
        <Pips used={spent} max={max} label="Charge" onChange={onChange} />
      </span>
    )
  }
  const left = max - spent
  return (
    <span className="charge-number" role="group" aria-label={`${what} left: ${left} of ${max}`}>
      <button className="small" aria-label="Spend a Charge" title="Spend one" disabled={left === 0} onClick={() => onChange(spent + 1)}>
        <MinusIcon size={10} />
      </button>
      <TextField
        value={String(left)}
        aria-label="Charges left"
        onCommit={(text) => {
          const typed = /^\s*\d+\s*$/.test(text) ? Number(text) : NaN
          // Anything else, or the number it was, puts the number back.
          if (!(typed <= max) || typed === left) return false
          onChange(max - typed)
        }}
      />
      <span>/ {max} left</span>
      <button className="small" aria-label="Restore a Charge" title="Restore one" disabled={spent === 0} onClick={() => onChange(spent - 1)}>
        <PlusIcon size={10} />
      </button>
    </span>
  )
}

/** The Charges of each limited-use feature an option has, after its name; a line of text when there is no number to count. */
export function OptionChargesList({ charges, onSpend }: { charges: OptionCharges[]; onSpend: OnSpend }) {
  return charges.map((charge, i) =>
    charge.count ? (
      <span key={i} className="co-charges">
        {!charge.sameName && <span className="muted">{charge.feature}:</span>}
        <ChargeCounter what={`Charges of ${charge.feature}`} count={charge.count} onChange={(spent) => onSpend({ feature: charge.feature }, spent)} />
        <span className="muted">{recoveryText(charge.recovery)}</span>
      </span>
    ) : (
      <span key={i} className="muted">
        {chargesLine(charge)}
      </span>
    ),
  )
}

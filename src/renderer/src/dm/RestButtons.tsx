// Short rest and Long rest (#439): for one PC in its Detail window, or for all in the Combat Tracker outside Combat.
import { CoffeeIcon, MoonIcon } from '@phosphor-icons/react'
import { restRestores, type Rest } from '../../../core/sheetTracking'
import type { PcView } from '../../../core/types'

const RESTS = [
  { rest: 'short', name: 'Short rest', Icon: CoffeeIcon, title: 'Restore the Charges the Character Sheet says come back after a short rest; spell slots too when they are all from warlock' },
  { rest: 'long', name: 'Long rest', Icon: MoonIcon, title: 'Restore every spell slot and the Charges the Character Sheet says come back after a short or long rest' },
] as const

/** A rest none of `pcs` gets anything back from is disabled, so a click always changes something. */
export function RestButtons({ pcs, onRest }: { pcs: PcView[]; onRest: (rest: Rest) => void }) {
  return (
    <div className="row wrap rest-buttons">
      {RESTS.map(({ rest, name, Icon, title }) => {
        const restores = pcs.some(({ sheet, tracking }) => sheet && restRestores(sheet.data, tracking, rest))
        return (
          <button key={rest} disabled={!restores} onClick={() => onRest(rest)} title={restores ? title : `Nothing spent comes back on a ${rest} rest`}>
            <Icon size={14} /> {name}
          </button>
        )
      })}
    </div>
  )
}

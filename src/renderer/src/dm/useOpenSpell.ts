import { useState } from 'react'
import type { PcView } from '../../../core/types'
import type { OpenSpell } from './SpellNames'

/** Which spell of a PC's Character Sheet is open in one place that shows it: none at first, for another PC, and after a Re-import. */
export function useOpenSpell(pc: PcView | undefined): OpenSpell & { close: () => void } {
  const sheet = pc && `${pc.id} ${pc.sheet?.importedAt}`
  const [open, setOpen] = useState<{ sheet: string | undefined; place: string } | null>(null)
  const place = open?.sheet === sheet ? (open?.place ?? null) : null
  return { place, toggle: (to) => setOpen(to === place ? null : { sheet, place: to }), close: () => setOpen(null) }
}

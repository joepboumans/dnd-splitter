// The icon tick on a `toggle icon` button that picks an item from a list (AGENTS.md "UI controls"; #229).
import { Check, Square } from 'lucide-react'

/** Check when ticked, an empty Square when not. The button around it carries aria-pressed. */
export function IconTick({ ticked }: { ticked: boolean }) {
  return ticked ? <Check size={14} /> : <Square size={14} />
}

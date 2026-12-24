// The icon tick on a `toggle icon` button that picks an item from a list (AGENTS.md "UI controls"; #229).
import { CheckIcon, SquareIcon } from '@phosphor-icons/react'

/** Check when ticked, an empty Square when not. The button around it carries aria-pressed. */
export function IconTick({ ticked }: { ticked: boolean }) {
  return ticked ? <CheckIcon size={14} /> : <SquareIcon size={14} />
}

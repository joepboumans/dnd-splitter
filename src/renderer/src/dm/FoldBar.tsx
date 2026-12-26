import { CaretDownIcon, CaretUpIcon } from '@phosphor-icons/react'
import type { InterfaceIcon } from './keptLucideIcons'

/**
 * The heading of a section that folds, whole, in its `h4`: the title left, how many there are in it and an arrow right.
 * Shared by the Turn box (#390) and a PC's Character Sheet (#393).
 */
export function FoldBar({ title, count, open, onFold, Icon }: { title: string; /** Left out where there is nothing to count. */ count?: number; open: boolean; onFold: () => void; Icon?: InterfaceIcon }) {
  return (
    <button type="button" className="fold-bar" aria-expanded={open} title={open ? `Fold ${title}` : `Open ${title}`} onClick={onFold}>
      <span className="fold-title">
        {Icon && <Icon size={13} />}
        {title}
      </span>{' '}
      <span className="fold-count">
        {count}
        {open ? <CaretUpIcon size={10} weight="bold" /> : <CaretDownIcon size={10} weight="bold" />}
      </span>
    </button>
  )
}

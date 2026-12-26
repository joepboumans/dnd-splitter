import { useLayoutEffect, useRef } from 'react'
import { CaretDownIcon, CaretUpIcon } from '@phosphor-icons/react'
import type { InterfaceIcon } from './keptLucideIcons'

/** The arrow of what folds: down on what a click opens, up on what it folds. */
export function FoldCaret({ open }: { open: boolean }) {
  const Caret = open ? CaretUpIcon : CaretDownIcon
  return <Caret size={10} weight="bold" />
}

/**
 * The heading of a section that folds, whole, in its `h4`: the title left, how many there are in it and an arrow right.
 * The section the DM opens scrolls into view: at the lower edge of what scrolls it, its lines would open out of sight.
 * Shared by the Turn box (#390) and a PC's Character Sheet (#393).
 */
export function FoldBar({ title, count, open, onFold, Icon }: { title: string; /** Left out where there is nothing to count. */ count?: number; open: boolean; onFold: () => void; Icon?: InterfaceIcon }) {
  const bar = useRef<HTMLButtonElement>(null)
  const clicked = useRef(false)
  useLayoutEffect(() => {
    if (open && clicked.current) bar.current?.closest('section')?.scrollIntoView({ block: 'nearest' })
    clicked.current = false
  }, [open])
  const fold = () => {
    clicked.current = true
    onFold()
  }
  return (
    <button ref={bar} type="button" className="fold-bar" aria-expanded={open} title={open ? `Fold ${title}` : `Open ${title}`} onClick={fold}>
      <span className="fold-title">
        {Icon && <Icon size={13} />}
        {title}
      </span>{' '}
      <span className="fold-count">
        {count}
        <FoldCaret open={open} />
      </span>
    </button>
  )
}

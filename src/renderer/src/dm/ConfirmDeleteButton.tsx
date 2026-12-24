import { TrashIcon } from '@phosphor-icons/react'
import { useState } from 'react'

/**
 * The Library's two-step delete: a bin button, then "Delete <name>" or Keep. Give it a `key` per entry, so another
 * entry starts with the bin again.
 */
export function ConfirmDeleteButton({
  name,
  label = `Delete ${name}`,
  title,
  small = false,
  onDelete,
}: {
  name: string
  /** The bin button's accessible name. */
  label?: string
  title: string
  small?: boolean
  onDelete: () => void
}) {
  const [asking, setAsking] = useState(false)
  const size = small ? ' small' : ''
  return asking ? (
    <>
      <button className={`danger${size}`} onClick={onDelete}>
        Delete {name}
      </button>
      <button className={small ? 'small' : undefined} onClick={() => setAsking(false)}>
        Keep
      </button>
    </>
  ) : (
    <button className={`danger icon${size}`} onClick={() => setAsking(true)} aria-label={label} title={title}>
      <TrashIcon size={14} />
    </button>
  )
}

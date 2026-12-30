import { CopyIcon, PencilSimpleIcon } from '@phosphor-icons/react'
import type { LibraryStatBlockView } from '../../../shared/api'
import { ConfirmDeleteButton } from './ConfirmDeleteButton'
import { StatBlockView } from './StatBlockView'
import { useLibraryImageUrl } from './useTokenImageUrl'

/** Why a Stat Block's Token Image does not show, if so; `failure` is what went wrong when it was last prepared. */
export function imageWarning(statBlock: LibraryStatBlockView, failure: string | undefined): string | null {
  if (failure) return `Token Image not ready: ${failure}. Reload tries again.`
  if (statBlock.imageState === 'missing') return `Token Image ${statBlock.image} is not in the Library folder`
  return null
}

/** A Stat Block's card in its Item window (#337), with Edit, Duplicate and Delete. */
export function StatBlockDetails({
  statBlock,
  warning,
  onEdit,
  onDuplicate,
  onDelete,
}: {
  statBlock: LibraryStatBlockView
  warning: string | null
  onEdit: () => void
  onDuplicate: () => void
  onDelete: () => void
}) {
  const imageUrl = useLibraryImageUrl(statBlock)
  return (
    <div className="library-details">
      <div className="row wrap">
        <button onClick={onEdit} aria-label={`Edit ${statBlock.name}`} title="Edit this Stat Block">
          <PencilSimpleIcon size={14} /> Edit
        </button>
        <button onClick={onDuplicate} aria-label={`Duplicate ${statBlock.name}`} title="Add a copy to make a variant">
          <CopyIcon size={14} /> Duplicate
        </button>
        <ConfirmDeleteButton name={statBlock.name} title="Remove it from the Library; Tokens already placed keep their own copy" onDelete={onDelete} />
      </div>
      <StatBlockView statBlock={statBlock} imageUrl={imageUrl} />
      {warning && <p className="small error">{warning}</p>}
    </div>
  )
}

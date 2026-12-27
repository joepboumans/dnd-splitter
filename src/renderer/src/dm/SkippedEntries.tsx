import type { LibraryEntryError } from '../../../core/library'

/** Entries of library.json that could not be read, and why: one line that opens to list them. Nothing when there are none. */
export function SkippedEntries({ errors, one, many = `${one}s` }: { errors: readonly LibraryEntryError[]; one: string; many?: string }) {
  if (errors.length === 0) return null
  return (
    <details className="small">
      <summary className="error">{`${errors.length} ${errors.length === 1 ? one : many} skipped`}</summary>
      <ul className="list compact">
        {errors.map((e) => (
          <li key={e.index}>
            <span>{e.label}</span>
            <span className="muted">{e.message}</span>
          </li>
        ))}
      </ul>
    </details>
  )
}

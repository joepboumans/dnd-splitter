// What a search of the Vault (#397) says around its rows, in the Library's sections (Vault.tsx) and the Notes (NotesSection.tsx).

/** That nothing matches, and why; with filters on, the way to clear them. */
export function NoMatch({ what, query, onClear }: { what: string; query: string; onClear?: () => void }) {
  const quoted = query.trim() && `“${query.trim()}”`
  const why = !onClear ? quoted : quoted ? `${quoted} with the filters that are on` : 'the filters that are on'
  return (
    <div className="vault-no-match">
      <p className="muted small">{`${what} ${why}.`}</p>
      {onClear && (
        <button className="small" onClick={onClear} title="Turn every filter of this section off">
          Clear filters
        </button>
      )}
    </div>
  )
}

/** The button for the `rest` of a kind's rows, below its first few; none when that is all of them. */
export function ShowMore({ open, rest, onChange }: { open: boolean; rest: number; onChange: (open: boolean) => void }) {
  if (rest <= 0) return null
  return (
    <button className="small vault-more" aria-expanded={open} onClick={() => onChange(!open)}>
      {open ? 'Show fewer' : `Show ${rest} more`}
    </button>
  )
}

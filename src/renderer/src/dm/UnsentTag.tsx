

/** Marks an item whose changes players will only see after the next Send. */
export function UnsentTag() {
  return (
    <span className="unsent-tag" title="Players see this after your next Send">
      unsent
    </span>
  )
}

import { useState } from 'react'

/** `value`, the same object as long as what is in it stays the same: every change of the Project makes a new one, and must not draw what is made from it again. */
export function useKept<T>(value: T): T {
  const [kept, setKept] = useState(value)
  if (kept === value || JSON.stringify(kept) === JSON.stringify(value)) return kept
  setKept(value)
  return value
}

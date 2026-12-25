/** One round button per use, filled when used, as legendary actions and Charges have. Clicking the last used one gives it back. */
export function Pips({ used, max, label, onChange }: { used: number; max: number; label: string; onChange: (used: number) => void }) {
  return Array.from({ length: max }, (_, i) => (
    <button key={i} className={`pip${i < used ? ' used' : ''}`} aria-label={`${label} ${i + 1}`} aria-pressed={i < used} onClick={() => onChange(i + 1 === used ? i : i + 1)} />
  ))
}

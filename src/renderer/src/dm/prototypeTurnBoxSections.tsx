// PROTOTYPE (issue #227): throwaway variants of how the Turn box tells its parts apart. Never merge.
import { useEffect, useState } from 'react'

export type SectionsVariant = 'A' | 'B' | 'C'
const VARIANTS: SectionsVariant[] = ['A', 'B', 'C']
const NAMES: Record<SectionsVariant, string> = {
  A: 'A · stripes + icons',
  B: 'B · stripes + tinted bands',
  C: 'C · coloured heading bars',
}
const KEY = 'proto-turn-box-sections'

function initial(): SectionsVariant {
  const v = new URLSearchParams(location.search).get('turnbox') ?? localStorage.getItem(KEY)
  return VARIANTS.includes(v as SectionsVariant) ? (v as SectionsVariant) : 'A'
}

const listeners = new Set<(v: SectionsVariant) => void>()
let current = initial()
function set(v: SectionsVariant) {
  current = v
  localStorage.setItem(KEY, v)
  listeners.forEach((l) => l(v))
}

export function useSectionsVariant(): SectionsVariant {
  const [v, setV] = useState(current)
  useEffect(() => {
    listeners.add(setV)
    return () => void listeners.delete(setV)
  }, [])
  return v
}

/** The pink bar: Alt+← / Alt+→ switch variants (plain arrows belong to the Map). */
export function SectionsSwitcher() {
  const v = useSectionsVariant()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
      e.preventDefault()
      const i = VARIANTS.indexOf(current) + (e.key === 'ArrowRight' ? 1 : -1)
      set(VARIANTS[(i + VARIANTS.length) % VARIANTS.length])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <div className="proto-switcher">
      <b>PROTOTYPE Turn box</b>
      {VARIANTS.map((x) => (
        <button key={x} className={x === v ? 'active' : ''} onClick={() => set(x)}>
          {NAMES[x]}
        </button>
      ))}
      <span>Alt+← / Alt+→</span>
    </div>
  )
}

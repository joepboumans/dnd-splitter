/*
 * PROTOTYPE — throwaway, lives only on branch prototype/tracker-header. Never merge.
 * Question (wayfinder ticket "How does the Combat Tracker header fit in one row?"): during Combat the header wraps onto
 * four rows. Three variants, switched with ?header=A..C or the pink bar (Alt+← / Alt+→). The variants themselves are
 * in CombatTracker.tsx, next to the header they replace.
 */
import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

export type HeaderVariant = 'A' | 'B' | 'C' | 'D'
const VARIANTS: { key: HeaderVariant; name: string }[] = [
  { key: 'A', name: 'Turn row + ⋯ menu' },
  { key: 'B', name: 'One row of icons' },
  { key: 'C', name: 'Next as a footer bar' },
  { key: 'D', name: 'Icons on top, Next turn at the bottom' },
]
const STORE = 'prototype.headerVariant'
const listeners = new Set<(v: HeaderVariant) => void>()

const read = (): HeaderVariant => {
  const v = (new URLSearchParams(location.search).get('header') ?? localStorage.getItem(STORE) ?? 'A').toUpperCase()
  return VARIANTS.some((x) => x.key === v) ? (v as HeaderVariant) : 'A'
}

/** Shared by the switcher (in App) and the tracker, so both follow one choice. */
export function useHeaderVariant(): [HeaderVariant, (v: HeaderVariant) => void] {
  const [variant, setVariant] = useState(read)
  useEffect(() => {
    listeners.add(setVariant)
    return () => void listeners.delete(setVariant)
  }, [])
  const set = (v: HeaderVariant) => {
    localStorage.setItem(STORE, v)
    const url = new URL(location.href)
    url.searchParams.set('header', v)
    history.replaceState(null, '', url)
    listeners.forEach((l) => l(v))
  }
  return [variant, set]
}

export function HeaderSwitcher() {
  const [variant, onChange] = useHeaderVariant()
  const i = VARIANTS.findIndex((v) => v.key === variant)
  const step = (by: number) => onChange(VARIANTS[(i + by + VARIANTS.length) % VARIANTS.length].key)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
      if ((e.target as HTMLElement).closest('input, textarea, [contenteditable]')) return
      e.preventDefault()
      e.stopImmediatePropagation()
      step(e.key === 'ArrowLeft' ? -1 : 1)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })
  return (
    <div className="proto-switcher" aria-label="Prototype variant">
      <button onClick={() => step(-1)} aria-label="Previous variant"><ChevronLeft size={16} /></button>
      <span>PROTOTYPE Header {variant} ({VARIANTS[i].name})</span>
      <button onClick={() => step(1)} aria-label="Next variant"><ChevronRight size={16} /></button>
    </div>
  )
}

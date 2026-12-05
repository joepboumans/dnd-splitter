/*
 * PROTOTYPE — throwaway, lives only on branch prototype/rail-height. Never merge.
 * Question (wayfinder ticket "How does the Tool Rail fit at 800 px tall?"): with the Top bar's buttons moved into it,
 * the rail holds 19 buttons and Help falls off at 1280×800. Three variants, switched with ?rail=A..C or the pink bar
 * (Alt+← / Alt+→).
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

export type RailVariant = 'A' | 'B' | 'C'
const VARIANTS: { key: RailVariant; name: string }[] = [
  { key: 'A', name: 'Smaller buttons, all kept' },
  { key: 'B', name: 'Library, Player Screen, File, Appearance under one menu' },
  { key: 'C', name: 'Effect Markers in one button, Appearance in File' },
]
const STORE = 'prototype.railVariant'
const listeners = new Set<(v: RailVariant) => void>()
const read = (): RailVariant => {
  const v = (new URLSearchParams(location.search).get('rail') ?? localStorage.getItem(STORE) ?? 'A').toUpperCase()
  return VARIANTS.some((x) => x.key === v) ? (v as RailVariant) : 'A'
}

export function useRailVariant(): [RailVariant, (v: RailVariant) => void] {
  const [variant, setVariant] = useState(read)
  useEffect(() => {
    listeners.add(setVariant)
    return () => void listeners.delete(setVariant)
  }, [])
  const set = (v: RailVariant) => {
    localStorage.setItem(STORE, v)
    const url = new URL(location.href)
    url.searchParams.set('rail', v)
    history.replaceState(null, '', url)
    listeners.forEach((l) => l(v))
  }
  return [variant, set]
}

export function RailSwitcher() {
  const [variant, onChange] = useRailVariant()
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
      <span>PROTOTYPE Rail {variant} ({VARIANTS[i].name})</span>
      <button onClick={() => step(1)} aria-label="Next variant"><ChevronRight size={16} /></button>
    </div>
  )
}

/**
 * A rail button that opens a panel to its right. Fixed-positioned, so the rail's own scrolling never clips it; a click
 * outside it, or picking an entry, closes it.
 */
export function RailFlyout({ icon, label, active, children }: { icon: ReactNode; label: string; active?: boolean; children: (close: () => void) => ReactNode }) {
  const [at, setAt] = useState<{ top?: number; bottom?: number; left: number } | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!at) return
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setAt(null)
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [at])
  return (
    <div ref={ref} className="proto-flyout-host">
      <button
        className={`icon${active || at ? ' active' : ''}`}
        aria-label={label}
        aria-expanded={!!at}
        title={label}
        onClick={(e) => {
          if (at) return setAt(null)
          const r = e.currentTarget.getBoundingClientRect()
          // In the lower half it opens upwards, so it never runs off the window.
          setAt(r.top > innerHeight / 2 ? { bottom: innerHeight - r.bottom, left: r.right + 6 } : { top: r.top, left: r.right + 6 })
        }}
      >
        {icon}
        <span className="proto-flyout-corner" />
      </button>
      {at && (
        <div className="proto-flyout" role="menu" aria-label={label} style={at}>
          {children(() => setAt(null))}
        </div>
      )}
    </div>
  )
}

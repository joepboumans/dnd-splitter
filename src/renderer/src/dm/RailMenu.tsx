import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'

/** Where a rail button's menu opens: to its right, downwards, or upwards in the window's lower half so it stays on screen. */
export function menuPlacement(button: { top: number; bottom: number; right: number }, windowHeight: number): CSSProperties {
  const left = button.right + 6
  return button.top > windowHeight / 2 ? { bottom: windowHeight - button.bottom, left } : { top: button.top, left }
}

/**
 * A rail button that opens a menu to its right (ADR-0033). The menu is fixed-positioned, so the rail never clips it;
 * picking an entry, a click outside it or Esc closes it.
 */
export function RailMenu({
  label,
  title,
  active,
  icon,
  children,
}: {
  label: string
  title: string
  active: boolean
  icon: ReactNode
  children: (close: () => void) => ReactNode
}) {
  const [at, setAt] = useState<CSSProperties | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!at) return
    const onPointer = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setAt(null)
    // Capture phase, so Esc closes the menu without also reaching the DM Screen's own shortcuts.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setAt(null)
    }
    document.addEventListener('pointerdown', onPointer)
    window.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [at])
  return (
    <div ref={ref} className="rail-menu-host">
      <button
        className={`icon${active || at ? ' active' : ''}`}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={!!at}
        title={title}
        onClick={(e) => setAt(at ? null : menuPlacement(e.currentTarget.getBoundingClientRect(), innerHeight))}
      >
        {icon}
        <span className="rail-menu-corner" />
      </button>
      {at && (
        <div className="rail-menu" role="menu" aria-label={label} style={at}>
          {children(() => setAt(null))}
        </div>
      )}
    </div>
  )
}

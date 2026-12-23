import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useEscape } from './dialogs'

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
    document.addEventListener('pointerdown', onPointer)
    return () => document.removeEventListener('pointerdown', onPointer)
  }, [at])
  return (
    <div ref={ref} className="rail-menu-host">
      <button
        className={`icon${active || at ? ' active' : ''}`}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={!!at}
        title={title}
        onClick={(e) => {
          // PROTOTYPE (#354): away from the edge the tools sit on.
          const b = e.currentTarget.getBoundingClientRect()
          const layout = document.documentElement.dataset.layout
          setAt(at ? null : layout === 'Hotbar' || layout === 'Mix' ? { bottom: innerHeight - b.top + 10, left: b.left - 4 } : layout === 'Column' ? { top: b.top, right: innerWidth - b.left + 10 } : menuPlacement(b, innerHeight))
        }}
      >
        {icon}
        <span className="rail-menu-corner" />
      </button>
      {at && (
        <Menu label={label} at={at} close={() => setAt(null)}>
          {children}
        </Menu>
      )}
    </div>
  )
}

/** The open menu; Esc closes it without also reaching the DM Screen's own shortcuts. */
function Menu({ label, at, close, children }: { label: string; at: CSSProperties; close: () => void; children: (close: () => void) => ReactNode }) {
  useEscape(close)
  return (
    <div className="rail-menu" role="menu" aria-label={label} style={at}>
      {children(close)}
    </div>
  )
}

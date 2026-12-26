import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useEscape } from './dialogs'

/** Room for the widest menu and a gap beside it (px); styles.css sets its widest on `.hotbar-menu`. */
const MENU_ROOM = 168

/** Where a Hotbar button's menu opens: upwards, ending where the button ends, inside the window. */
export function menuPlacement(button: { top: number; right: number }, window: { width: number; height: number }): CSSProperties {
  return { bottom: window.height - button.top + 6, right: Math.min(window.width - button.right, window.width - MENU_ROOM) }
}

/**
 * A Hotbar button that opens a menu above it (ADR-0038). The menu is fixed-positioned, so nothing clips it; no box
 * around the Hotbar may have a transform, which would move it off its place. Picking an entry, a click outside it or Esc closes it.
 */
export function HotbarMenu({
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
    <div ref={ref} className="hotbar-menu-host">
      <button
        className={`icon${active || at ? ' active' : ''}`}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={!!at}
        title={title}
        onClick={(e) => setAt(at ? null : menuPlacement(e.currentTarget.getBoundingClientRect(), { width: innerWidth, height: innerHeight }))}
      >
        {icon}
        <span className="hotbar-menu-corner" />
      </button>
      {at && (
        <Menu label={label} at={at} close={() => setAt(null)}>
          {children}
        </Menu>
      )}
    </div>
  )
}

/** The open menu; Esc closes it without also reaching the DM View's own shortcuts. */
function Menu({ label, at, close, children }: { label: string; at: CSSProperties; close: () => void; children: (close: () => void) => ReactNode }) {
  useEscape(close)
  return (
    <div className="hotbar-menu" role="menu" aria-label={label} style={at}>
      {children(close)}
    </div>
  )
}

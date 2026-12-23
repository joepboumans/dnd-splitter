/**
 * PROTOTYPE (#355): how the Vault, Notes, Stat Blocks and Settings float on layout D (#354). F8 or the magenta bar.
 * A Browser: a wide Vault with a preview, as the design draws it; it steps aside while you place. Items pop out.
 * B Shelf: a narrow Vault that stays under the dock; everything you open gets a window of its own beside it.
 * C Tabs: one window on the right, never two on top of each other; the Vault, Settings and each open item are tabs.
 * D Both: B's narrow Vault, which moves like A's; items show in one reading window until it is pinned (spot.ts).
 * Never merged.
 */
import { ChevronDown, ChevronUp, GripHorizontal, Settings as Gear, Vault as VaultIcon, X } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { noteName } from '../../../../core/notePins'
import type { LibraryEntry } from '../../../../core/libraryRefs'
import { currentNote } from '../noteHistory'
import { topNoteWindow, type NoteWindow } from '../noteWindowList'
import { CloseButton, iconOf, itemKey, useNoteEntries, useVaultItems, VaultList, VaultNav, VaultPreview, type VaultItem, type VaultProps } from './Vault'
import './windows.css'

export const WINDOWS = ['Today', 'Browser', 'Shelf', 'Tabs', 'Both'] as const
export type Windows = (typeof WINDOWS)[number]
export const SHELF_WIDTH = 330

interface Rect { x: number; y: number; w: number; h: number }
/** Where each window was left; saved.ts keeps it over a restart. */
export const places = new Map<string, Rect>()

/** A window that moves by its header, resizes by its corner, stays on screen, and opens where it was left. */
export function FloatFrame({ id, first, title, className, onClose, folded, onFold, children }: { folded?: boolean; onFold?: () => void; id: string; first: () => Rect; title: ReactNode; className?: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLElement>(null)
  const [rect, setRect] = useState(() => places.get(id) ?? first())
  const put = (r: Rect) => (places.set(id, r), setRect(r))
  useEffect(() => {
    const el = box.current!
    el.focus({ preventScroll: true })
    const seen = new ResizeObserver(() => el.offsetWidth && !el.classList.contains('folded') && setRect((r) => {
      const next = { ...r, w: el.offsetWidth, h: el.offsetHeight }
      places.set(id, next)
      return next.w === r.w && next.h === r.h ? r : next
    }))
    seen.observe(el)
    return () => seen.disconnect()
  }, [id])
  const drag = useRef<{ dx: number; dy: number } | null>(null)
  const header = {
    onPointerDown: (e: PointerEvent) => {
      if (e.button || (e.target as HTMLElement).closest('button, input')) return
      e.currentTarget.setPointerCapture(e.pointerId)
      drag.current = { dx: e.clientX - box.current!.offsetLeft, dy: e.clientY - box.current!.offsetTop }
    },
    onPointerMove: (e: PointerEvent) => {
      const d = drag.current
      if (d) put({ ...rect, x: Math.max(0, Math.min(innerWidth - rect.w, e.clientX - d.dx)), y: Math.max(0, Math.min(innerHeight - 60, e.clientY - d.dy)) })
    },
    onLostPointerCapture: () => void (drag.current = null),
  }
  return (
    <section ref={box} tabIndex={-1} className={`float-frame ${className ?? ''}${folded ? ' folded' : ''}`} role="dialog" aria-label={id} style={{ left: `max(0px, min(${rect.x}px, 100vw - ${rect.w}px))`, top: `max(0px, min(${rect.y}px, 100vh - 60px))`, width: rect.w, height: rect.h }}>
      <header title="Drag to move" {...header}>
        <GripHorizontal size={16} className="muted" />
        <h2>{title}</h2>
        {onFold && <button className="icon" aria-label={folded ? `Unfold ${id}` : `Fold ${id}`} aria-expanded={!folded} title={folded ? 'Unfold' : 'Fold to this bar'} onClick={onFold}>{folded ? <ChevronDown size={14} /> : <ChevronUp size={14} />}</button>}
        <CloseButton what={id} onClose={onClose} />
      </header>
      {children}
    </section>
  )
}

function useVault(p: VaultProps) {
  const { notes, refresh } = useNoteEntries(p.model.notesFolder)
  return { notes, refreshNotes: refresh, ...useVaultItems(p.entries, notes) }
}

/** A */
export function VaultBrowser({ onClose, onPopOut, away, ...p }: VaultProps & { onClose: () => void; onPopOut: (i: VaultItem) => void; away: boolean }) {
  const v = useVault(p)
  const item = v.items.find((i) => itemKey(i) === p.state.selected)
  return (
    <div className={`vault-browser-host${away ? ' away' : ''}`}>
      <FloatFrame id="Vault" className="vault vault-browser" first={() => ({ x: 360, y: 64, w: Math.min(innerWidth - 370, 920), h: Math.min(innerHeight - 64 - 128, 720) })} title={<>Vault</>} onClose={onClose}>
        <div className="vault-columns">
          <VaultNav state={p.state} counts={v.counts} labels />
          <VaultList {...p} {...v} onOpen={(i) => p.state.setSelected(itemKey(i))} />
          <VaultPreview {...p} item={item} onPopOut={onPopOut} paths={v.items.filter((i) => i.kind === 'Note').map((i) => i.id)} />
        </div>
      </FloatFrame>
    </div>
  )
}

/** B */
export function VaultShelf({ onClose, ...p }: VaultProps & { onClose: () => void }) {
  const v = useVault(p)
  return (
    <aside className="vault vault-shelf" aria-label="Vault" tabIndex={-1} style={{ width: SHELF_WIDTH }}>
      <header><h2>Vault</h2><CloseButton what="Vault" onClose={onClose} /></header>
      <VaultNav state={p.state} counts={v.counts} labels={false} />
      <VaultList {...p} {...v} />
    </aside>
  )
}

/** D */
export function VaultList2({ onClose, folded, onFold, ...p }: VaultProps & { onClose: () => void; folded: boolean; onFold?: () => void }) {
  const v = useVault(p)
  return (
    <FloatFrame id="Vault list" className="vault vault-float" first={() => ({ x: innerWidth - SHELF_WIDTH - 10, y: 62, w: SHELF_WIDTH, h: innerHeight - 62 - 122 })} title="Vault" folded={folded} onFold={onFold} onClose={onClose}>
      <VaultNav state={p.state} counts={v.counts} labels={false} />
      <VaultList {...p} {...v} />
    </FloatFrame>
  )
}

export type Tab = 'vault' | 'settings' | 'item'

/** C. The items themselves are the Note windows, which the style sheet fits under this strip; the newest is on top. */
export function TabWindow({ tab, setTab, width, setWidth, windows, entries, settings, onCloseSettings, onShowItem, onCloseItem, onClose, ...p }: VaultProps & {
  tab: Tab
  setTab: (t: Tab) => void
  width: number
  setWidth: (w: number) => void
  windows: NoteWindow[]
  entries: readonly LibraryEntry[]
  /** The Settings page while its tab is open. */
  settings: ReactNode | null
  onCloseSettings: () => void
  onShowItem: (w: NoteWindow) => void
  onCloseItem: (w: NoteWindow) => void
  onClose: () => void
}) {
  const v = useVault({ ...p, entries })
  const top = topNoteWindow(windows)
  const grab = useRef<number | null>(null)
  return (
    <aside className="vault tab-window" aria-label="Vault" tabIndex={-1} style={{ width }}>
      <div
        className="tab-window-edge"
        title="Drag to make the window wider or narrower"
        onPointerDown={(e) => (e.currentTarget.setPointerCapture(e.pointerId), (grab.current = e.clientX + width))}
        onPointerMove={(e) => grab.current !== null && setWidth(Math.max(340, Math.min(innerWidth - 480, grab.current - e.clientX)))}
        onLostPointerCapture={() => void (grab.current = null)}
      />
      <div className="tab-strip" role="tablist" aria-label="Open in the window">
        <button role="tab" aria-selected={tab === 'vault'} onClick={() => setTab('vault')}><VaultIcon size={14} /> Vault</button>
        <div className="tab-items">
          {settings && (
            <span className="tab" data-on={tab === 'settings'}>
              <button role="tab" className="tab-settings" aria-label="Settings" title="Settings" aria-selected={tab === 'settings'} onClick={() => setTab('settings')}><Gear size={14} /></button>
              <button className="tab-x" aria-label="Close Settings" onClick={onCloseSettings}><X size={12} /></button>
            </span>
          )}
          {windows.map((w) => {
            const name = w.item ? (entries.find((e) => e.kind === w.item!.kind && e.id === w.item!.id)?.name ?? w.item.id) : noteName(currentNote(w.history)!)
            const Icon = iconOf(w.item?.kind ?? 'Note')
            const on = tab === 'item' && w === top
            return (
              <span key={w.id} className="tab" data-on={on} onAuxClick={(e) => e.button === 1 && onCloseItem(w)}>
                <button role="tab" aria-selected={on} title={name} onClick={() => onShowItem(w)}><Icon size={14} /> <span>{name}</span></button>
                <button className="tab-x" aria-label={`Close ${name}`} title="Close this tab (middle click)" onClick={() => onCloseItem(w)}><X size={12} /></button>
              </span>
            )
          })}
        </div>
        <CloseButton what="the window; its tabs stay" onClose={onClose} />
      </div>
      {tab === 'vault' && (
        <>
          <VaultNav state={p.state} counts={v.counts} labels={false} />
          <VaultList {...p} entries={entries} {...v} />
        </>
      )}
      {tab === 'settings' && settings}
    </aside>
  )
}

export const cssVars = (vars: Record<string, string>) => vars as CSSProperties

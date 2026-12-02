/*
 * PROTOTYPE — throwaway, lives only on branch prototype/send-placement. Never merge.
 * Question (wayfinder ticket "Where do Send, Revert, Undo and Redo live without the Top bar?"): with the Top bar
 * gone, where do Send, Revert, Undo, Redo and the Player Zoom warning live? Four variants on the real DM Screen,
 * switched with ?variant=A..D or the floating bar at the bottom (Alt+← / Alt+→; plain arrows belong to the Map).
 * Every variant also shows on screen why Send can't be used, not only in a tooltip.
 */
import { useEffect, useState, type ReactNode } from 'react'
import { Check, ChevronLeft, ChevronRight, Monitor, MonitorOff, Redo2, RotateCcw, Send, Undo2 } from 'lucide-react'
import type { DmScreenModel } from '../../../core/types'
import type { AppStatus } from '../../../shared/api'
import { describeUnsent } from './unsentText'
import { sendWarning, switchTo } from './mapTabRules'

export type SendVariant = 'A' | 'B' | 'C' | 'D'
const VARIANTS: { key: SendVariant; name: string }[] = [
  { key: 'A', name: 'Map tabs row' },
  { key: 'B', name: 'Map corner box' },
  { key: 'C', name: 'Right panel section' },
  { key: 'D', name: 'Tool Rail' },
]
const STORE = 'prototype.sendVariant'

/** The variant from ?variant=, else the last one picked (Electron has no address bar), else A. */
export function useSendVariant(): [SendVariant, (v: SendVariant) => void] {
  const read = (): SendVariant => {
    const v = (new URLSearchParams(location.search).get('variant') ?? localStorage.getItem(STORE) ?? 'A').toUpperCase()
    return VARIANTS.some((x) => x.key === v) ? (v as SendVariant) : 'A'
  }
  const [variant, setVariant] = useState(read)
  const set = (v: SendVariant) => {
    localStorage.setItem(STORE, v)
    const url = new URL(location.href)
    url.searchParams.set('variant', v)
    history.replaceState(null, '', url)
    setVariant(v)
  }
  return [variant, set]
}

export function PrototypeSwitcher({ variant, onChange }: { variant: SendVariant; onChange: (v: SendVariant) => void }) {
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
  if (!(import.meta as { env?: { DEV?: boolean } }).env?.DEV && !localStorage.getItem('prototype.switcher')) return null
  return (
    <div className="proto-switcher" aria-label="Prototype variant">
      <button onClick={() => step(-1)} aria-label="Previous variant"><ChevronLeft size={16} /></button>
      <span>PROTOTYPE {variant} ({VARIANTS[i].name})</span>
      <button onClick={() => step(1)} aria-label="Next variant"><ChevronRight size={16} /></button>
    </div>
  )
}

/** Everything a Send home needs, passed down from App. */
export interface SendProps {
  model: DmScreenModel | null
  status: AppStatus | null
  send: () => void
  revert: () => void
  undo: () => void
  redo: () => void
  showPlayerScreen: () => void
  resetZoom: () => void
  zoomWarning: string | null
}

/** Why Send can or can't be used: the one thing every variant must put on screen. */
type SendState =
  | { kind: 'noMap' }
  | { kind: 'hidden'; count: number }
  | { kind: 'nothing' }
  | { kind: 'ready'; count: number; label: string; detail: string }

function sendState(model: DmScreenModel | null, status: AppStatus | null): SendState {
  if (!model?.map) return { kind: 'noMap' }
  const count = model.unsent.count
  if (!status?.playerScreenShown) return { kind: 'hidden', count }
  if (count === 0) return { kind: 'nothing' }
  return {
    kind: 'ready',
    count,
    label: sendWarning(model) ?? `Send ${count} change${count === 1 ? '' : 's'}`,
    detail: describeUnsent(model.unsent, switchTo(model)),
  }
}

const changes = (n: number) => `${n} Unsent Change${n === 1 ? '' : 's'}`

function UndoRedo({ model, undo, redo, size = 18 }: SendProps & { size?: number }) {
  return (
    <>
      <button className="icon" aria-label="Undo" disabled={!model?.canUndo} onClick={undo} title="Undo (Ctrl+Z)"><Undo2 size={size} /></button>
      <button className="icon" aria-label="Redo" disabled={!model?.canRedo} onClick={redo} title="Redo (Ctrl+Shift+Z)"><Redo2 size={size} /></button>
    </>
  )
}

function RevertButton({ model, revert, size = 18, label }: SendProps & { size?: number; label?: boolean }) {
  const off = !model?.map || model.unsent.nothingSent || model.unsent.count === 0
  return (
    <button className={label ? undefined : 'icon'} aria-label="Revert" disabled={off} onClick={revert} title="Revert your Unsent Changes so your screen matches what players see">
      {label ? 'Revert' : <RotateCcw size={size} />}
    </button>
  )
}

function ZoomBadge({ zoomWarning, resetZoom }: SendProps) {
  if (!zoomWarning) return null
  return <button className="zoom-badge" onClick={resetZoom} title="Not at Table Scale: minis won't match the Squares. Click or press 0.">{zoomWarning}</button>
}

/** A: the right end of the Map tabs row, which becomes the window's top row. */
export function SendTabsRow(p: SendProps) {
  const s = sendState(p.model, p.status)
  return (
    <div className="proto-tabs-send">
      <ZoomBadge {...p} />
      <UndoRedo {...p} size={16} />
      <RevertButton {...p} size={16} />
      {s.kind === 'hidden' && (
        <button className="proto-warn" onClick={p.showPlayerScreen} title="Send needs the Player Screen shown">
          <MonitorOff size={14} /> Player Screen hidden: Show it{s.count > 0 ? ` (${changes(s.count)})` : ''}
        </button>
      )}
      {s.kind === 'nothing' && <span className="proto-calm"><Check size={14} /> Players see everything</span>}
      {s.kind === 'ready' && <button className="primary proto-send" onClick={p.send} title={s.detail}><Send size={14} /> {s.label}</button>}
    </div>
  )
}

/** B: a box floating in the Map's bottom-right corner; it shrinks to a pill when players see everything. */
export function SendCornerBox(p: SendProps) {
  const s = sendState(p.model, p.status)
  if (s.kind === 'noMap') return null
  if (s.kind === 'nothing')
    return (
      <div className="proto-corner pill">
        <span className="proto-calm"><Check size={14} /> Players see everything</span>
        <UndoRedo {...p} size={16} />
        <ZoomBadge {...p} />
      </div>
    )
  return (
    <div className="proto-corner">
      {p.zoomWarning && <div className="proto-corner-zoom"><ZoomBadge {...p} /></div>}
      {s.kind === 'hidden' ? (
        <>
          <strong>{s.count > 0 ? changes(s.count) : 'Nothing Sent yet'}</strong>
          <span className="muted small">The Player Screen is hidden, so nothing can be Sent.</span>
          <div className="proto-corner-actions">
            <UndoRedo {...p} size={16} />
            <span className="spacer" />
            <button className="primary" onClick={p.showPlayerScreen}><Monitor size={14} /> Show Player Screen</button>
          </div>
        </>
      ) : (
        <>
          <strong>{changes(s.count)}</strong>
          <span className="muted small">{s.detail}</span>
          <div className="proto-corner-actions">
            <UndoRedo {...p} size={16} />
            <span className="spacer" />
            <RevertButton {...p} label />
            <button className="primary proto-send" onClick={p.send}><Send size={14} /> Send</button>
          </div>
        </>
      )}
    </div>
  )
}

/** C: a "Players" section pinned to the top of the right panel: what players see, and Send under it. */
export function SendPanelSection(p: SendProps) {
  const s = sendState(p.model, p.status)
  const shown = p.model?.maps.find((m) => m.id === p.model?.shownMapId)?.name
  return (
    <section className="proto-panel" aria-label="Players">
      <div className="proto-panel-head">
        <span className={`proto-dot${p.status?.playerScreenShown ? ' on' : ''}`} />
        <strong>Players</strong>
        <span className="muted small">{p.status?.playerScreenShown ? `see ${shown ?? 'nothing yet'}` : 'Player Screen hidden'}</span>
      </div>
      <ZoomBadge {...p} />
      {s.kind === 'hidden' && <button className="primary wide" onClick={p.showPlayerScreen}><Monitor size={14} /> Show Player Screen</button>}
      {s.kind === 'nothing' && <span className="proto-calm"><Check size={14} /> They see everything on your screen</span>}
      {s.kind === 'ready' && (
        <>
          <span className="small">{s.detail}</span>
          <button className="primary wide proto-send" onClick={p.send}><Send size={14} /> {s.label} <kbd>Enter</kbd></button>
        </>
      )}
      <div className="proto-panel-row">
        <UndoRedo {...p} size={16} />
        <span className="spacer" />
        <RevertButton {...p} label />
      </div>
    </section>
  )
}

/** D: Undo and Redo at the top of the Tool Rail ... */
export function SendRailTop(p: SendProps) {
  return (
    <div className="rail-group">
      <UndoRedo {...p} size={20} />
    </div>
  )
}

/** ... and Revert plus a Send button with the count at its bottom. */
export function SendRailBottom(p: SendProps) {
  const s = sendState(p.model, p.status)
  return (
    <div className="rail-group">
      <RevertButton {...p} size={20} />
      {s.kind === 'hidden' ? (
        <button className="icon proto-rail-warn" aria-label="Show Player Screen" onClick={p.showPlayerScreen} title="Player Screen hidden: click to show it, then Send">
          <MonitorOff size={20} />
          {s.count > 0 && <span className="proto-badge">{s.count}</span>}
        </button>
      ) : (
        <button className={`icon${s.kind === 'ready' ? ' primary' : ''}`} aria-label="Send" disabled={s.kind !== 'ready'} onClick={p.send} title={s.kind === 'ready' ? `${s.label} (Enter)\n${s.detail}` : 'Players see everything'}>
          <Send size={20} />
          {s.kind === 'ready' && <span className="proto-badge">{s.count}</span>}
        </button>
      )}
      {p.zoomWarning && <button className="icon proto-rail-zoom" onClick={p.resetZoom} title={`${p.zoomWarning}: not at Table Scale. Click or press 0.`}>{p.zoomWarning.replace(/[^0-9.×x%]/g, '').slice(0, 4) || '!'}</button>}
    </div>
  )
}

/** The decided moves (ticket "Where do the Top bar's controls go, apart from Send?"), the same in every variant. */
export function RailAppButtons({ children }: { children: ReactNode }) {
  return <div className="rail-group">{children}</div>
}

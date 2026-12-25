// The Stack picker (GLOSSARY): which of the Tokens and Effect Markers under a click the DM means. What it lists, and in
// what order, is `pickAt` in tools/stackPick.ts; this only draws the list and takes the choice.
import { EyeSlashIcon } from '@phosphor-icons/react'
import { useLayoutEffect, useRef, useState } from 'react'
import type { DmViewModel, EffectMarkerView, Point, TokenView } from '../../../core/types'
import { markerColour, tokenColour } from './mapColoursContext'
import { matchPicked, stackPickerKey, type Picked } from './tools/stackPick'
import { MARKER_ICONS, MARKER_NAMES } from './tools/rail'
import { useTokenImageUrl } from './useTokenImageUrl'

export interface StackPickerState {
  items: Picked[]
  /** Where it opens: the pointer's page point. */
  at: Point
}

/**
 * A small floating list at the pointer, one row per Token or Effect Marker. A click on a row, or ↑/↓ and Enter, picks
 * it; Esc, or a press or the wheel anywhere else, closes it. While it is open it keeps the arrow keys, Enter and Esc
 * to itself (see `stackPickerKey`).
 */
export function StackPicker({ state, model, onPick, onClose }: { state: StackPickerState; model: DmViewModel; onPick: (item: Picked) => void; onClose: () => void }) {
  const [active, setActive] = useState(0)
  const ref = useRef<HTMLDivElement>(null)
  const rows = state.items.flatMap((item): Row[] => {
    const row = matchPicked<Row | null>(item, {
      token: (id) => {
        const token = model.tokens.find((t) => t.id === id)
        return token ? { item, token } : null
      },
      marker: (id) => {
        const marker = model.effectMarkers.find((m) => m.id === id)
        return marker ? { item, marker } : null
      },
    })
    return row ? [row] : []
  })
  const latest = useRef({ rows, active, onPick, onClose })
  latest.current = { rows, active, onPick, onClose }

  // A layout effect, so the keys are caught from the moment the picker shows, before the first paint.
  useLayoutEffect(() => {
    function onKey(e: KeyboardEvent) {
      const { rows, active, onPick, onClose } = latest.current
      const does = stackPickerKey(e.key, active, rows.length)
      if (!does) return
      // Before the DM View's own shortcuts, so the arrows do not move the selection or the view and Enter does not Send.
      e.preventDefault()
      e.stopPropagation()
      if (does === 'close') onClose()
      else if (does === 'keep') return
      else if ('highlight' in does) setActive(does.highlight)
      else if (rows[does.pick]) onPick(rows[does.pick].item)
      else onClose()
    }
    function onPressElsewhere(e: Event) {
      if (!ref.current?.contains(e.target as Node)) latest.current.onClose()
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerdown', onPressElsewhere, true)
    window.addEventListener('wheel', onPressElsewhere, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('pointerdown', onPressElsewhere, true)
      window.removeEventListener('wheel', onPressElsewhere, true)
    }
  }, [])

  return (
    <div className="stack-picker" ref={ref} role="listbox" aria-label="Stack picker" style={{ left: state.at.x, top: state.at.y }}>
      {rows.map((row, i) => (
        <PickerRow key={`${row.item.kind}:${row.item.id}`} row={row} active={i === active} onHighlight={() => setActive(i)} onPick={() => onPick(row.item)} />
      ))}
    </div>
  )
}

/** One Token or Effect Marker the picker lists. */
type Row = { item: Picked; token: TokenView; marker?: never } | { item: Picked; marker: EffectMarkerView; token?: never }

function PickerRow({ row, active, onHighlight, onPick }: { row: Row; active: boolean; onHighlight: () => void; onPick: () => void }) {
  return (
    <button role="option" aria-selected={active} className={active ? 'active' : undefined} onPointerEnter={onHighlight} onClick={onPick}>
      {row.token ? <TokenRow token={row.token} /> : <MarkerRow marker={row.marker} />}
    </button>
  )
}

function TokenRow({ token }: { token: TokenView }) {
  const url = useTokenImageUrl(token.imageId)
  return (
    <>
      {url ? <img className="stack-icon" src={url} alt="" /> : <span className="stack-icon" style={{ background: tokenColour(token.colour) }} />}
      <span className="stack-name">{token.label ? `${token.name} (${token.label})` : token.name}</span>
      {token.hiddenFromPlayers && <Hidden />}
    </>
  )
}

function MarkerRow({ marker }: { marker: EffectMarkerView }) {
  const Icon = MARKER_ICONS[marker.kind]
  return (
    <>
      <Icon className="stack-icon" size={18} color={markerColour(marker.colour)} />
      <span className="stack-name">{marker.label || MARKER_NAMES[marker.kind]}</span>
      {marker.hiddenFromPlayers && <Hidden />}
    </>
  )
}

function Hidden() {
  return (
    <span className="muted small" title="Hidden from players">
      <EyeSlashIcon size={12} />
    </span>
  )
}

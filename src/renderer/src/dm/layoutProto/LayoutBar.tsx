/**
 * PROTOTYPE (#354): three floating layouts for the real DM Screen, against today's; the magenta bar or F8 switches.
 * A Corners: the design as drawn, with one window on the right that shows one thing at a time.
 * B Hotbar: tools at the bottom centre, their options right above them; the turn and the Library share the right side.
 * C Combat column: all of Combat in one column on the left, tools on the right edge, Send at the bottom centre.
 * D Hotbar + column: the DM's pick of B's tools and C's column, which is one panel here.
 * Never merged.
 */
import { useEffect, useRef, useState } from 'react'
import { Minus, Plus, Tv } from 'lucide-react'
import { isTableScale, stepZoom, zoomLabel } from '../../../../core/playerZoom'
import type { DmScreenModel } from '../../../../core/types'
import type { Dispatch } from '../../../../shared/api'
import { edit, getState } from '../devPanel/look'
import { MapFree } from '../combatFitProto/CombatFit'
import { NOTE_LOOK_NAMES, NOTE_LOOKS, type NoteLook } from '../noteProto/NoteProto'
import { buildTable, seeModel } from './table'
import './layout.css'

export const LAYOUTS = ['Today', 'Corners', 'Hotbar', 'Column', 'Mix'] as const
export type Layout = (typeof LAYOUTS)[number]
const pick = (note: NoteLook) => edit({ variants: { ...getState().look.variants, Layout: 'Mix', Windows: 'Both', Combat: 'Fold', 'Note window': note } })

export function LayoutBar({ model, note }: { model: DmScreenModel | null; note: NoteLook }) {
  const [message, setMessage] = useState('')
  const built = useRef(false)
  seeModel(model)
  // An empty Project gets the demo session at once.
  useEffect(() => {
    if (!model || model.map || built.current) return
    built.current = true
    setMessage('Building the demo…')
    void buildTable().then(() => setMessage(''), (e) => setMessage(String(e)))
  }, [model])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'F8') return
      e.preventDefault()
      pick(NOTE_LOOKS[(NOTE_LOOKS.indexOf(note) + (e.shiftKey ? NOTE_LOOKS.length - 1 : 1)) % NOTE_LOOKS.length])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [note])
  return (
    <div className="layout-bar" role="group" aria-label="Layout prototype">
      {NOTE_LOOKS.map((l) => <button key={l} aria-pressed={l === note} onClick={() => pick(l)}>{NOTE_LOOK_NAMES[l]}</button>)}
      <span>F8</span>
      <MapFree />
      {message && <span role="status">{message}</span>}
    </div>
  )
}

/** The Table Zoom, always on screen beside Send; amber when minis will not match the Squares. */
export function ZoomControl({ model, dispatch }: { model: DmScreenModel; dispatch: Dispatch }) {
  const { zoom } = model.viewport
  const step = (by: 1 | -1) => () => void dispatch({ type: 'zoomPlayerViewport', zoom: stepZoom(zoom, by, model.playerZoom.min) })
  return (
    <div className={`zoom-control${isTableScale(zoom) ? '' : ' off-scale'}`} role="group" aria-label="Table Zoom">
      <Tv size={14} aria-hidden />
      <button className="icon" aria-label="Zoom out" title="Table Zoom out (-)" onClick={step(-1)}><Minus size={13} /></button>
      <button className="zoom-now" title={isTableScale(zoom) ? 'Table Scale: one Square per inch' : 'Not at Table Scale: minis will not match the Squares. Click or press 0 to go back.'} onClick={() => void dispatch({ type: 'zoomPlayerViewport', zoom: 1 })}>{zoomLabel(zoom)}</button>
      <button className="icon" aria-label="Zoom in" title="Table Zoom in (+)" onClick={step(1)}><Plus size={13} /></button>
    </div>
  )
}

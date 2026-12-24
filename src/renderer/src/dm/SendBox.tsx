import { ArrowCounterClockwiseIcon, ArrowUUpLeftIcon, ArrowUUpRightIcon, CheckIcon, MonitorIcon, PaperPlaneTiltIcon } from '@phosphor-icons/react'
import type { DmViewModel } from '../../../core/types'
import type { AppStatus } from '../../../shared/api'
import { sendBoxState } from './sendBoxRules'

/**
 * The Send box (GLOSSARY, ADR-0033), floating in the Map's bottom-right corner: the Unsent Changes and what they are,
 * Undo, Redo, Revert and Send, or why Send can't be used. A pill when players see everything. The Table Zoom warning
 * sits at its top while players are not at Table Scale.
 */
export function SendBox({
  model,
  status,
  zoomWarning,
  onSend,
  onRevert,
  onUndo,
  onRedo,
  onShowTableViewWindow,
  onTableScale,
}: {
  model: DmViewModel
  status: AppStatus | null
  zoomWarning: string | null
  onSend: () => void
  onRevert: () => void
  onUndo: () => void
  onRedo: () => void
  onShowTableViewWindow: () => void
  onTableScale: () => void
}) {
  const state = sendBoxState(model, status)
  if (!state) return null
  const zoom = zoomWarning && (
    <button className="zoom-badge" onClick={onTableScale} title="The Table View window is not at Table Scale, so minis will not match the Squares. Click or press 0 to go back.">
      {zoomWarning}
    </button>
  )
  const undoRedo = (
    <>
      <button className="icon" aria-label="Undo" disabled={!model.canUndo} onClick={onUndo} title="Undo (Ctrl+Z)">
        <ArrowUUpLeftIcon size={16} />
      </button>
      <button className="icon" aria-label="Redo" disabled={!model.canRedo} onClick={onRedo} title="Redo (Ctrl+Shift+Z)">
        <ArrowUUpRightIcon size={16} />
      </button>
    </>
  )
  if (state.kind === 'pill')
    return (
      <section className="send-box pill" aria-label="Send box">
        {zoom}
        <span className="send-box-calm">
          <CheckIcon size={14} /> {state.heading}
        </span>
        {undoRedo}
      </section>
    )
  return (
    <section className="send-box" aria-label="Send box">
      {zoom}
      <strong>{state.heading}</strong>
      <span className="muted small">{state.detail}</span>
      <div className="send-box-actions">
        {undoRedo}
        <span className="send-box-gap" />
        <button disabled={!state.canRevert} onClick={onRevert} title="Revert your Unsent Changes so your screen matches what players see. (Undo with Ctrl+Z)">
          <ArrowCounterClockwiseIcon size={14} /> Revert
        </button>
        {state.kind === 'hidden' ? (
          <button className="primary" onClick={onShowTableViewWindow}>
            <MonitorIcon size={14} /> Show Table View
          </button>
        ) : (
          <button className="primary" onClick={onSend} title={`Send (Enter)\nShow players what is on your screen now. Only Effect Markers reach the Table View window without a Send.`}>
            <PaperPlaneTiltIcon size={14} /> Send to table
          </button>
        )}
      </div>
    </section>
  )
}

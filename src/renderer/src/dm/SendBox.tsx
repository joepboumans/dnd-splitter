import { ArrowCounterClockwiseIcon, CheckIcon, MinusIcon, MonitorIcon, PaperPlaneTiltIcon, PlusIcon } from '@phosphor-icons/react'
import { isTableScale, stepZoom, zoomLabel } from '../../../core/tableZoom'
import type { DmViewModel } from '../../../core/types'
import type { AppStatus } from '../../../shared/api'
import { sendBoxState } from './sendBoxRules'

/**
 * The Send box (GLOSSARY, ADR-0038), one line at the bottom right: the count of Unsent Changes, which says what they are
 * (or why they can't be Sent) when pointed at, then Revert, Send and the Table Zoom. What the DM must not miss stands open above it.
 * A pill when players see everything, or without a Map.
 */
export function SendBox({
  model,
  status,
  onSend,
  onRevert,
  onShowTableViewWindow,
  onShowAndSend,
  onZoom,
}: {
  model: DmViewModel
  status: AppStatus | null
  onSend: () => void
  onRevert: () => void
  onShowTableViewWindow: () => void
  /** Sends the open Map and opens the Table View window with it, in one go. */
  onShowAndSend: () => void
  onZoom: (zoom: number) => void
}) {
  const state = sendBoxState(model, status)
  const zoom = <TableZoom model={model} onZoom={onZoom} />
  if (state.kind === 'pill' || state.kind === 'empty')
    return (
      <section className="send-box pill" aria-label="Send box">
        <span className="send-box-calm">
          {state.kind === 'pill' && <CheckIcon size={14} />} {state.heading}
        </span>
        {state.kind === 'pill' && zoom}
      </section>
    )
  return (
    <>
    {state.warnings.length > 0 && (
      <div className="send-box-warning" role="status">
        {state.warnings.map((warning) => (
          <p key={warning}>{warning}</p>
        ))}
      </div>
    )}
    <section className="send-box" aria-label="Send box">
      <button className="send-box-count" aria-describedby="send-box-detail">
        <strong>{state.heading}</strong>
      </button>
      <span className="send-box-detail" id="send-box-detail" role="tooltip">
        {state.detail}
      </span>
      <button className="icon" aria-label="Revert" disabled={!state.canRevert} onClick={onRevert} title={`Revert\nTake back your Unsent Changes, so your screen matches what players see. (Undo with Ctrl+Z)`}>
        <ArrowCounterClockwiseIcon size={16} />
      </button>
      {state.kind === 'hidden' ? (
        <button className="primary" onClick={onShowTableViewWindow}>
          <MonitorIcon size={14} /> Show Table View
        </button>
      ) : state.kind === 'showAndSend' ? (
        <button className="primary" onClick={onShowAndSend} title={`Show and Send\nOpen the Table View window on the Table Display picked in Settings, or Windowed, with what is on your screen now.`}>
          <PaperPlaneTiltIcon size={14} /> Show and Send
        </button>
      ) : (
        <button className="primary" onClick={onSend} title={`Send (Enter)\nShow players what is on your screen now. Only Effect Markers reach the Table View window without a Send.`}>
          <PaperPlaneTiltIcon size={14} /> Send to table
        </button>
      )}
      {zoom}
    </section>
    </>
  )
}

/** The Table Zoom (ADR 0009): a step out, the zoom itself, amber when minis will not match the Squares, and a step in. */
function TableZoom({ model, onZoom }: { model: DmViewModel; onZoom: (zoom: number) => void }) {
  const { zoom } = model.tableViewRect
  const [smaller, larger] = [stepZoom(zoom, -1, model.tableZoom.min), stepZoom(zoom, 1, model.tableZoom.min)]
  const zoomed = !isTableScale(zoom)
  return (
    <div className="table-zoom" role="group" aria-label="Table Zoom">
      <button aria-label="Zoom out" disabled={smaller === zoom} onClick={() => onZoom(smaller)} title={`Table Zoom out (-)\nPlayers see more of the Map`}>
        <MinusIcon size={14} />
      </button>
      <button
        className={`table-zoom-now${zoomed ? ' zoomed' : ''}`}
        onClick={() => zoomed && onZoom(1)}
        title={zoomed ? 'Table Zoom, not at Table Scale: minis will not match the Squares. Click or press 0 to go back to 1×.' : 'Table Scale: one Square is one inch on the table, for minis'}
      >
        {zoomLabel(zoom)}
      </button>
      <button aria-label="Zoom in" disabled={larger === zoom} onClick={() => onZoom(larger)} title={`Table Zoom in (+)\nPlayers see less of the Map, larger`}>
        <PlusIcon size={14} />
      </button>
    </div>
  )
}

import { FlipHorizontalIcon } from '@phosphor-icons/react'
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { CONDITION_ICON_SIZE } from '../../../core/conditions'
import { usableResolution, type DiagonalUnit, type Resolution } from '../../../core/tableScale'
import { STRIP_SIZES } from '../../../core/stripSize'
import { STRIP_EDGES, stripEdgeOf } from '../../../core/turnOrderStrip'
import type { DmViewModel } from '../../../core/types'
import type { AppStatus, Dispatch, DispatchResponse } from '../../../shared/api'
import { displayLabel } from '../../../shared/displayNames'
import { api } from '../api'
import type { HelpSection } from './help'
import { NumberField, RangeField } from './fields'
import { rowDragOn } from './rowDrag'
import { diagonalInUnit, diagonalToCm, resolutionSource, tableScaleReadout } from './tableScaleText'

const OPENED = 'opened-on-top'
/** Tells an open menu that something opened over the rest: a dialog, a question, Search all, a pop-up, or a floating window, also one that comes to the front. */
export const tellOpened = () => window.dispatchEvent(new Event(OPENED))

/** Closes a menu that is drawn over the whole page as something else opens, by a key or by itself: it would lie on top of that. */
export function useCloseUnder(onClose: () => void) {
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const onOpened = () => close.current()
    window.addEventListener(OPENED, onOpened)
    return () => window.removeEventListener(OPENED, onOpened)
  }, [])
}

/** Esc closes what is open (`open` false: nothing is yet), without also reaching the DM View's own shortcuts. */
export function useEscape(onClose: () => void, open = true) {
  const close = useRef(onClose)
  close.current = onClose
  // Before it is drawn: with useEffect an Esc right after it showed got lost.
  useLayoutEffect(() => {
    if (!open) return
    tellOpened()
    // Capture phase, so it runs before the shortcuts. During a row drag (ADR-0018) Esc cancels the drag instead.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || rowDragOn()) return
      e.stopPropagation()
      close.current()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open])
}

/**
 * Esc for a small thing opened inside a panel, such as a Turn box line's full text: it closes that and nothing else, but
 * leaves the key to anything opened over it.
 */
export function usePopoverEscape(onClose: () => void, open: boolean) {
  const close = useRef(onClose)
  close.current = onClose
  useLayoutEffect(() => {
    if (!open) return
    // On the document, before the DM View's shortcuts on the window but after what listens in the capture phase.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      // With two of these open, one press closes one.
      e.stopImmediatePropagation()
      close.current()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])
}

/** Whether a dialog or question keeps the DM View from being used. */
export const dialogShows = () => !!document.querySelector('.modal-backdrop:not(.aside)')

/** How many dialogs lie over the DM View, which is out of reach of the mouse and the keyboard until the last one goes. */
let over = 0
const setOver = (n: number) => {
  over = n
  document.getElementById('root')!.inert = over > 0
}

/**
 * An in-app dialog like the monitor picker. Esc or a click outside it closes it. It is drawn over the whole DM View, wherever
 * it is opened from (a window such as the Vault lies under the Dock), and nothing under it can be used meanwhile, the
 * keyboard included; then the focus goes back to what had it. While `aside` it sits at the bottom of the DM View
 * instead, which stays usable around it, Esc included.
 */
export function Dialog({ title, onClose, children, className, aside = false }: { title: string; onClose: () => void; children: ReactNode; className?: string; aside?: boolean }) {
  useEscape(onClose, !aside)
  const modal = useRef<HTMLDivElement>(null)
  // As it is made: a field in it may take the focus before the effect.
  const [before] = useState(() => document.activeElement as HTMLElement | null)
  useLayoutEffect(() => {
    if (aside) return
    const box = before?.closest<HTMLElement>('[role=dialog]')
    setOver(over + 1)
    if (!modal.current!.contains(document.activeElement)) modal.current!.focus()
    return () => {
      setOver(over - 1)
      // Its button may be gone; then the window it was in, so Esc stays that one's.
      if (!document.activeElement || document.activeElement === document.body || modal.current?.contains(document.activeElement)) (before?.isConnected ? before : box)?.focus({ preventScroll: true })
    }
  }, [aside, before])
  return createPortal(
    <div className={`modal-backdrop${aside ? ' aside' : ''}`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={modal} className={`modal${className ? ` ${className}` : ''}`} role="dialog" aria-label={title} tabIndex={-1}>
        <h2>{title}</h2>
        <div className="modal-body">{children}</div>
      </div>
    </div>,
    document.body,
  )
}

/**
 * Asks a yes/no question in the in-app confirm dialog; resolves true when the DM confirms, 'other' for the optional third
 * choice. The confirm button is styled as a danger, or as the primary choice when `primary` (a safe one, like Save).
 */
export type Ask = (question: string, confirmLabel: string, otherLabel?: string, primary?: boolean) => Promise<boolean | 'other'>

/**
 * Asks before leaving unsaved edits: Save (then go on), Leave without saving, or Cancel; true to go on. Without `save`
 * only Leave without saving and Cancel. A save that fails (it shows its own error) or is kept back stays put.
 */
export async function leaveUnsaved(ask: Ask, question: string, save?: () => Promise<boolean>): Promise<boolean> {
  if (!save) return !!(await ask(question, 'Leave without saving'))
  const answer = await ask(question, 'Save', 'Leave without saving', true)
  return answer === 'other' || (answer === true && save())
}

/** Tells whoever holds an editor whether its draft has unsaved edits; once it closes it has none. */
export function useDirty(dirty: boolean, onDirtyChange: ((dirty: boolean) => void) | undefined) {
  useEffect(() => {
    onDirtyChange?.(dirty)
    return () => onDirtyChange?.(false)
  }, [dirty, onDirtyChange])
}

/** The DM View's `Ask`, provided by App. Never use the native confirm pop-up instead (#139). */
export const AskContext = createContext<Ask>(() => Promise.resolve(false))
export const useAsk = () => useContext(AskContext)

/**
 * The in-app replacement for the native confirm pop-up: after a native pop-up, Electron on Linux stops turning keystrokes into text
 * (#139). Enter picks the focused button; Esc or a click outside cancels; Tab stays on its buttons. It keeps the keyboard to itself while open, so the DM View's shortcuts are off, and gives focus back to
 * whatever had it.
 */
export function ConfirmDialog({ question, confirmLabel, otherLabel, primary, onAnswer }: { question: string; confirmLabel: string; otherLabel?: string; primary?: boolean; onAnswer: (ok: boolean | 'other') => void }) {
  const confirmButton = useRef<HTMLButtonElement>(null)
  const otherButton = useRef<HTMLButtonElement>(null)
  const cancelButton = useRef<HTMLButtonElement>(null)
  const answer = useRef(onAnswer)
  answer.current = onAnswer
  useEffect(() => {
    tellOpened()
    const before = document.activeElement as HTMLElement | null
    confirmButton.current?.focus()
    // Capture phase, and every key stops here, so none reaches the DM View's shortcuts.
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation()
      const buttons = [confirmButton.current, otherButton.current, cancelButton.current].filter((b) => b !== null)
      if (e.key === 'Enter') {
        e.preventDefault()
        const focused = document.activeElement
        answer.current(focused === otherButton.current ? 'other' : focused !== cancelButton.current)
      } else if (e.key === 'Escape') answer.current(false)
      else if (e.key === 'Tab') {
        // Focus trap: Tab and Shift+Tab only go round the buttons.
        e.preventDefault()
        const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
        buttons[(at + (e.shiftKey ? buttons.length - 1 : 1)) % buttons.length]?.focus()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      before?.focus()
    }
  }, [])
  // In the body as every dialog, and later, so over the one that asks.
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onAnswer(false)}>
      <div className="modal" role="alertdialog" aria-label={question}>
        <div className="modal-body">
          <p>{question}</p>
          <div className="row">
            <button ref={confirmButton} className={primary ? 'primary' : 'danger'} onClick={() => onAnswer(true)}>
              {confirmLabel}
            </button>
            {otherLabel && (
              <button ref={otherButton} onClick={() => onAnswer('other')}>
                {otherLabel}
              </button>
            )}
            <button ref={cancelButton} onClick={() => onAnswer(false)}>
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/**
 * Starts a new Project with `begin` (empty, or the sample), asking first when the open one has content but was never
 * saved to a file (#283): start now, Save as… first, or cancel. Null when the DM cancelled.
 */
export async function startNewProject(ask: Ask, model: DmViewModel | null, status: AppStatus | null, begin: () => Promise<DispatchResponse>): Promise<DispatchResponse | null> {
  // Never named: it stays in the unsaved-Projects folder, so ask before leaving it there. An empty one is no loss.
  const hasContent = !!model && (model.maps.length > 0 || model.tokens.length > 0 || model.pcs.length > 0)
  if (hasContent && !status?.filePath) {
    const answer = await ask('This Project is not saved to a file yet; it stays in the app’s unsaved-Projects folder. Save it first?', 'New Project', 'Save as…')
    if (!answer) return null
    if (answer === 'other') {
      const saved = await api.saveProjectAs()
      if (!saved.ok || saved.result.canceled) return saved.ok ? null : saved
    }
  }
  return begin()
}

/** The Table View page of Settings: the Table View window, its Table Display and what players see on it. */
export function TableViewSettings({
  model,
  status,
  dispatch,
  onFogEdge,
  onClose,
}: {
  model: DmViewModel
  status: AppStatus | null
  dispatch: Dispatch
  /** Opens the Fog Edge and Backdrop menu instead. */
  onFogEdge: () => void
  /** Closes Settings, once the Table View window is asked for. */
  onClose: () => void
}) {
  const { display, gridOverlay } = model
  const iconSize = display.conditionIconSize ?? CONDITION_ICON_SIZE.default
  const setIconSize = (size: number) => size !== iconSize && dispatch({ type: 'setDisplay', conditionIconSize: size })
  const unit = status?.diagonalUnit ?? 'in'
  const source = resolutionSource(status?.detectedResolution ?? null, status?.resolutionOverride ?? null)
  return (
    <>
      {status?.tableViewWindowShown ? (
        <button onClick={() => api.hideTableViewWindow()} title="Close the Table View window.">
          Hide Table View
        </button>
      ) : (
        <button
          disabled={!model.map}
          onClick={() => {
            api.showTableViewWindow()
            onClose()
          }}
          title="Open the Table View window on the Table Display picked below, or Windowed. It shows the last Send, or black until your first Send."
        >
          Show Table View
        </button>
      )}
      {status?.needsDisplayPick && (
        <p className="small" role="status">
          The Table Display is no longer connected. Pick where the Table View window should go.
        </p>
      )}
      <label className="field">
        <span>Table Display</span>
        <select
          value={status?.needsDisplayPick ? 'pick' : (status?.tableDisplayId ?? '')}
          onChange={(e) => api.chooseTableDisplay(e.target.value === '' ? null : Number(e.target.value))}
        >
          {status?.needsDisplayPick && (
            <option value="pick" disabled>
              Pick a monitor…
            </option>
          )}
          <option value="">Windowed</option>
          {status?.displays.map((d) => (
            <option key={d.id} value={d.id}>
              {displayLabel(d)}
            </option>
          ))}
        </select>
        <button onClick={() => api.identifyDisplays()} title="Briefly show each monitor's number on it, matching the numbers here.">
          Identify
        </button>
      </label>
      <ResolutionField
        value={display}
        onCommit={(resolution) => api.setResolutionOverride(resolution)}
        detected={status?.detectedResolution ?? null}
        source={source}
      />
      <div className="row">
        <NumberField
          label="Diagonal"
          value={diagonalInUnit(display.diagonalCm, unit)}
          step={0.1}
          min={1}
          onCommit={(value) => dispatch({ type: 'setDisplay', diagonalCm: diagonalToCm(value, unit) })}
        />
        <div className="segmented" role="group" aria-label="Diagonal unit">
          {(['in', 'cm'] as DiagonalUnit[]).map((u) => (
            <button key={u} className={unit === u ? 'active' : ''} aria-pressed={unit === u} onClick={() => api.setDiagonalUnit(u)}>
              {u}
            </button>
          ))}
        </div>
      </div>
      {status && status.tableDisplayId === null && (
        <p className="muted small">
          {source === 'typed'
            ? 'The Table View window is Windowed, so Table Scale uses the resolution typed above and is only a preview.'
            : 'The Table View window is Windowed, so there is no Table Display to detect a resolution from: Table Scale keeps the one last detected, and is only a preview. Type a resolution to use another.'}{' '}
          Pick the Table Display above for true one-inch Squares.
        </p>
      )}
      <p className="muted small" title="Pixels per inch of the Table Display, and the whole Squares it shows at one Square per inch">
        {tableScaleReadout(display, model.map ? { map: model.map, calibration: model.calibration } : undefined)}
      </p>
      <div className="field">
        <span title="The edge of the Table Display the Turn Order Strip sits on during Combat. It stays there when the Table View rectangle turns.">
          Turn Order Strip
        </span>
        <div className="segmented" role="group" aria-label="Turn Order Strip edge">
          {STRIP_EDGES.map((edge) => (
            <button
              key={edge}
              className={stripEdgeOf(display) === edge ? 'active' : ''}
              aria-pressed={stripEdgeOf(display) === edge}
              onClick={() => dispatch({ type: 'setDisplay', stripEdge: edge })}
            >
              {edge[0].toUpperCase() + edge.slice(1)}
            </button>
          ))}
        </div>
        <button
          className="toggle"
          aria-pressed={display.stripFlipped === true}
          title="Turn the strip's text to read for players on the opposite side of the table. The order then runs from the other end."
          onClick={() => dispatch({ type: 'setDisplay', stripFlipped: display.stripFlipped !== true })}
        >
          <FlipHorizontalIcon size={14} />
          Flip text
        </button>
      </div>
      <div className="field">
        <span title="Draw the Turn Order Strip's cards and text bigger, on top of Table Scale, so players at the table can read it.">Strip size</span>
        <div className="segmented" role="group" aria-label="Strip size">
          {STRIP_SIZES.map((size) => (
            <button
              key={size}
              className={(display.stripSize ?? 1) === size ? 'active' : ''}
              aria-pressed={(display.stripSize ?? 1) === size}
              onClick={() => dispatch({ type: 'setDisplay', stripSize: size })}
            >
              {size}×
            </button>
          ))}
        </div>
      </div>
      <RangeField
        label="Condition Icon size"
        title="The least a Condition Icon on a Token is across, as a share of a Square. Large and bigger Tokens draw theirs bigger anyway. Lower it if icons cover neighbouring Tokens in a crowded fight."
        value={iconSize}
        text={`${iconSize.toFixed(2)} Square`}
        min={CONDITION_ICON_SIZE.min}
        max={CONDITION_ICON_SIZE.max}
        step={CONDITION_ICON_SIZE.step}
        onInput={setIconSize}
        onCommit={setIconSize}
      />
      <div className="field">
        <span>Effect Markers</span>
        <button
          className="toggle"
          aria-pressed={status?.animations ?? true}
          title="Effect Markers grow in when placed, and their outline moves like their damage: fire flickers, lightning jumps. Both screens follow at once, without Send."
          onClick={() => void api.setAnimations(!(status?.animations ?? true))}
        >
          Animations
        </button>
      </div>
      <div className="field">
        <span>Grid</span>
        {(
          [
            ['dm', 'DM View', 'Grid in the DM View'],
            ['player', 'Table View', 'Grid in the Table View window'],
          ] as const
        ).map(([screen, label, name]) => (
          <button
            key={screen}
            className="toggle"
            aria-pressed={gridOverlay[screen]}
            aria-label={name}
            title={name}
            onClick={() => dispatch({ type: 'setGridOverlay', screen, visible: !gridOverlay[screen] })}
          >
            {label}
          </button>
        ))}
      </div>
      <button disabled={!model.map} onClick={onFogEdge} title="How the Fog ends along Areas and Clearings on this Map, and the Backdrop colour. Players see changes after Send.">
        Fog Edge and Backdrop…
      </button>
    </>
  )
}

/**
 * The Table Display's resolution in real panel pixels, labelled with where it comes from. Typing one overrides the
 * detected resolution; "Use detected" goes back to it. Commits on Enter, or once focus leaves both fields, so moving
 * from width to height never sends a half-typed resolution.
 */
function ResolutionField({
  value,
  onCommit,
  detected,
  source,
}: {
  value: Resolution
  onCommit: (resolution: Resolution) => void
  /** Null when Windowed: then the typed resolution is the only source. */
  detected: Resolution | null
  source: ReturnType<typeof resolutionSource>
}) {
  const [width, setWidth] = useState(String(value.widthPx))
  const [height, setHeight] = useState(String(value.heightPx))
  useEffect(() => {
    setWidth(String(value.widthPx))
    setHeight(String(value.heightPx))
  }, [value.widthPx, value.heightPx])
  const commit = () => {
    const next = usableResolution({ widthPx: Number(width), heightPx: Number(height) })
    if (next && (next.widthPx !== value.widthPx || next.heightPx !== value.heightPx)) return onCommit(next)
    setWidth(String(value.widthPx))
    setHeight(String(value.heightPx))
  }
  const input = (label: string, text: string, set: (text: string) => void) => (
    <input
      type="number"
      aria-label={label}
      value={text}
      step={1}
      min={1}
      className="resolution"
      onChange={(e) => set(e.target.value)}
      onKeyDown={(e) => e.key === 'Enter' && commit()}
    />
  )
  return (
    <div className="field" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && commit()}>
      <span>Resolution</span>
      <span className="field-inline">
        {input('Resolution width', width, setWidth)}
        <span className="suffix">×</span>
        {input('Resolution height', height, setHeight)}
        <span className="suffix">px</span>
      </span>
      <span className="suffix muted" aria-label="Resolution source">
        {source}
      </span>
      <button
        disabled={source !== 'typed' || !detected}
        onClick={() => api.setResolutionOverride(null)}
        title={detected ? `Use the Table Display's own resolution, ${detected.widthPx}×${detected.heightPx}` : 'Windowed: there is no Table Display to detect a resolution from'}
      >
        Use detected
      </button>
    </div>
  )
}

/** The help overlay: every DM View shortcut and mouse control, grouped by what the DM is doing. Read-only. */
export function HelpDialog({ sections, onTour, onClose }: { sections: HelpSection[]; onTour: () => void; onClose: () => void }) {
  return (
    <Dialog title="Help" onClose={onClose} className="help">
      <button onClick={onTour}>Take the tour again</button>
      {sections.map((section) => (
        <section key={section.title} className="help-section">
          <h3>{section.title}</h3>
          {section.rows.length > 0 && (
            <table>
              <tbody>
                {section.rows.map((row) => (
                  <tr key={row.keys + row.action} title={row.detail}>
                    <th scope="row">{row.keys}</th>
                    <td>{row.action}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {section.notes && (
            <ul>
              {section.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </Dialog>
  )
}

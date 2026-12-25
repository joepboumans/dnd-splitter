// Form widgets shared by the DM View's right panel and its dialogs.
import { useEffect, useRef, useState } from 'react'

/** Rounds to two decimals for display. */
export function round(v: number) {
  return Math.round(v * 100) / 100
}

/** A number field that only commits on Enter or blur, so typing never fires half-finished values. */
export function NumberField(props: { label: string; value: number; onCommit: (value: number) => void; step?: number; min?: number; suffix?: string }) {
  const [text, setText] = useState(String(round(props.value)))
  useEffect(() => setText(String(round(props.value))), [props.value])
  const commit = () => {
    const v = Number(text)
    // Compare with what is shown, so leaving a rounded value (e.g. a diagonal in inches) untouched commits nothing.
    if (Number.isFinite(v) && v !== round(props.value)) props.onCommit(v)
    else setText(String(round(props.value)))
  }
  return (
    <label className="field">
      <span>{props.label}</span>
      <input
        type="number"
        value={text}
        step={props.step ?? 1}
        min={props.min}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      {props.suffix && <span className="suffix">{props.suffix}</span>}
    </label>
  )
}

/**
 * A text field that commits on blur, and on Enter without losing focus (a textarea: blur only). It is never rebuilt on
 * its own commit, so focus and the caret survive (#139). It follows `value` when that changes from outside (e.g. an
 * undo) unless there is typing in it. `onCommit` returning false refuses the text and puts `value` back.
 */
export function TextField({
  value,
  onCommit,
  multiline,
  ...attrs
}: {
  value: string
  onCommit: (text: string) => boolean | void
  multiline?: boolean
  'aria-label': string
  className?: string
  placeholder?: string
  maxLength?: number
  rows?: number
}) {
  const [text, setText] = useState(value)
  const shown = useRef(value)
  const focused = useRef(false)
  useEffect(() => {
    setText((t) => (!focused.current || t === shown.current ? value : t))
    shown.current = value
  }, [value])
  const commit = () => {
    if (text !== value && onCommit(text) === false) setText(value)
  }
  const props = {
    ...attrs,
    value: text,
    onChange: (e: { target: { value: string } }) => setText(e.target.value),
    onFocus: () => (focused.current = true),
    onBlur: () => {
      focused.current = false
      commit()
    },
  }
  return multiline ? <textarea {...props} /> : <input {...props} onKeyDown={(e) => e.key === 'Enter' && commit()} />
}

/** Calls `onChange` once an input's picker closes or its thumb is let go; React's onChange fires on every 'input' event. */
function useNativeChange(onChange: (input: HTMLInputElement) => void) {
  const ref = useRef<HTMLInputElement>(null)
  const latest = useRef(onChange)
  latest.current = onChange
  useEffect(() => {
    const input = ref.current!
    const listener = () => latest.current(input)
    input.addEventListener('change', listener)
    return () => input.removeEventListener('change', listener)
  }, [])
  return ref
}

/** A colour input that commits once the picker closes, so picking a colour is one undo step; `onInput` sees every colour on the way. */
export function ColourField({ value, onCommit, onInput, 'aria-label': label }: { value: string; onCommit: (colour: string) => void; onInput?: (colour: string) => void; 'aria-label'?: string }) {
  const ref = useNativeChange((input) => input.value !== value && onCommit(input.value))
  useEffect(() => {
    ref.current!.value = value
  }, [ref, value])
  return <input ref={ref} type="color" defaultValue={value} aria-label={label} onChange={onInput && ((e) => onInput(e.target.value))} />
}

/** Beside a ColourField whose colour the DM picked (`colourPicked`): undoes the pick (#424, ADR-0037). */
export function DefaultColourButton({ default: byDefault, onClick }: { default: string; onClick: () => void }) {
  return (
    <button type="button" className="small default-colour" title={`Undo the colour you picked: back to ${byDefault}`} onClick={onClick}>
      Use the default colour
    </button>
  )
}

/** A slider that commits when let go (or on each key press), so a drag is one undo step; `onInput` sees every value on the way. */
export function RangeField({ label, title, text, value, onCommit, onInput, ...range }: { label: string; title: string; text: string; value: number; min: number; max: number; step: number; onCommit: (value: number) => void; onInput: (value: number) => void }) {
  const ref = useNativeChange((input) => onCommit(input.valueAsNumber))
  return (
    <label className="field" title={title}>
      <span>{label}</span>
      <input ref={ref} type="range" aria-label={label} value={value} {...range} onChange={(e) => onInput(e.target.valueAsNumber)} />
      <span className="suffix">{text}</span>
    </label>
  )
}

/** Ctrl+Z is 'undo'; Ctrl+Shift+Z and Ctrl+Y are 'redo'. */
export type UndoStep = 'undo' | 'redo'

/** A text field's own undo history since it got focus (#139): its values, and which one it shows. */
export interface FieldHistory {
  values: string[]
  at: number
}

export const fieldHistory = (value: string): FieldHistory => ({ values: [value], at: 0 })

/** Adds a typed value as the next step, dropping anything that was undone. */
export function recordTyping(h: FieldHistory, value: string): FieldHistory {
  if (value === h.values[h.at]) return h
  return { values: [...h.values.slice(0, h.at + 1), value], at: h.at + 1 }
}

/** The value one step back or forward, or null when there is none (or the field changed from outside). */
export function stepFieldHistory(h: FieldHistory, current: string, step: UndoStep): { history: FieldHistory; value: string } | null {
  if (current !== h.values[h.at]) return null
  const at = h.at + (step === 'undo' ? -1 : 1)
  return at < 0 || at >= h.values.length ? null : { history: { ...h, at }, value: h.values[at] }
}

export function undoKey(e: KeyboardEvent): UndoStep | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null
  const key = e.key.toLowerCase()
  return key === 'z' ? (e.shiftKey ? 'redo' : 'undo') : key === 'y' ? 'redo' : null
}

const TEXT_INPUT_TYPES = new Set(['text', 'search', 'number', 'url', 'email', 'tel', 'password'])

function textField(target: EventTarget | null): HTMLInputElement | HTMLTextAreaElement | null {
  // A Note's table cells (#311) are part of the Note, whose own history undoes them.
  if (target instanceof Element && target.closest('.cm-editor')) return null
  if (target instanceof HTMLTextAreaElement) return target
  return target instanceof HTMLInputElement && TEXT_INPUT_TYPES.has(target.type) ? target : null
}

/**
 * Ctrl+Z / Ctrl+Y in a text field undo and redo that field only, step by step from the value it had on focus (#139).
 * Chromium's own field undo is blocked: it is lost when a field is rebuilt and can change another field and focus it.
 * Once the field has no step left, `fallThrough` gets the key (the Project undo). Returns the cleanup.
 */
export function trackFieldUndo(fallThrough: (step: UndoStep) => void): () => void {
  const histories = new WeakMap<Element, FieldHistory>()
  const onFocus = (e: FocusEvent) => {
    const field = textField(e.target)
    if (field) histories.set(field, fieldHistory(field.value))
  }
  const onInput = (e: Event) => {
    const field = textField(e.target)
    const h = field && histories.get(field)
    if (h) histories.set(field, recordTyping(h, field.value))
  }
  // Capture phase, so it runs before (and instead of) any field's own key handling.
  const onKey = (e: KeyboardEvent) => {
    const step = undoKey(e)
    const field = textField(e.target)
    if (!step || !field) return
    e.preventDefault()
    e.stopPropagation()
    const h = histories.get(field) ?? fieldHistory(field.value)
    const next = stepFieldHistory(h, field.value, step)
    if (!next) {
      if (h.values[h.at] !== field.value) histories.set(field, fieldHistory(field.value))
      fallThrough(step)
      return
    }
    histories.set(field, next.history)
    // Through the native setter and an input event, so React's onChange sees it.
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, next.value)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  }
  document.addEventListener('focusin', onFocus)
  document.addEventListener('input', onInput, true)
  window.addEventListener('keydown', onKey, true)
  return () => {
    document.removeEventListener('focusin', onFocus)
    document.removeEventListener('input', onInput, true)
    window.removeEventListener('keydown', onKey, true)
  }
}

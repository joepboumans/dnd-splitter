// Form widgets shared by the DM Screen's right panel and its dialogs.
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

/** A colour input that commits once the picker closes, so picking a colour is one undo step. */
export function ColourField({ value, onCommit }: { value: string; onCommit: (colour: string) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const commit = useRef(onCommit)
  commit.current = onCommit
  useEffect(() => {
    const input = ref.current!
    input.value = value
    // React's onChange fires on every 'input' event; the native 'change' event fires once on close.
    const onChange = () => input.value !== value && commit.current(input.value)
    input.addEventListener('change', onChange)
    return () => input.removeEventListener('change', onChange)
  }, [value])
  return <input ref={ref} type="color" defaultValue={value} />
}

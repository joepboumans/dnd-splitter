/**
 * PROTOTYPE (#348), development runs only: F9 opens a panel that changes the interface while the app runs. It lives in
 * an iframe, so its keys never reach the DM Screen's shortcuts, a click in it never closes the menu being styled, and
 * the look being tried never restyles the panel.
 */
import { useState, type PointerEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { isThemeColour, MAIN_ROLES, THEME_ROLES, type ThemeRole } from '../../../../shared/theme'
import {
  edit, FONT_ROLES, FONTS, getState, PRESETS, RADII, setState, startLook, themeOnScreen, TODAY, useDevState, useRegisteredVariants,
  type FontRole, type Look, type RadiusGroup,
} from './look'

const CSS = `
:root { color-scheme: dark; font: 12px/1.4 system-ui, sans-serif; color: #eee; background: #000; }
* { box-sizing: border-box; } body { margin: 0; } #root { height: 100vh; display: flex; flex-direction: column; border: 2px solid #f0f; }
header { display: flex; gap: 6px; align-items: center; padding: 6px 8px; background: #303; cursor: move; touch-action: none; user-select: none; }
header b { flex: 1; } main { flex: 1; overflow-y: auto; padding: 0 8px 8px; }
h2 { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: #f9f; margin: 12px 0 4px; }
label, .line { display: flex; gap: 6px; align-items: center; min-height: 24px; } label > span, .line > span { width: 92px; flex: none; }
label > output { width: 42px; text-align: right; flex: none; } input, select { min-width: 0; } input[type=range], input[type=text], select { flex: 1; }
input[type=color] { width: 34px; height: 20px; padding: 0; flex: none; }
button { font: inherit; color: inherit; background: #222; border: 1px solid #666; border-radius: 3px; padding: 2px 7px; cursor: pointer; }
button[aria-pressed=true] { background: #f9f; color: #000; } .wrap { display: flex; flex-wrap: wrap; gap: 4px; }
textarea { width: 100%; height: 130px; font: 11px monospace; } p { margin: 4px 0; color: #aaa; } [role=alert] { color: #f88; }
`
const SIZE = { width: 310, height: 620 }

const toHex = (colour: string) => (/^#[0-9a-f]{6}$/i.test(colour) ? colour : null)

function Colour({ role, label }: { role: ThemeRole; label: string }) {
  const theme = getState().look.theme ?? themeOnScreen()
  const value = theme.colours[role]
  const [typed, setTyped] = useState<string | null>(null)
  const set = (colour: string) => edit({ theme: { ...theme, colours: { ...theme.colours, [role]: colour } } })
  return (
    <label>
      <span>{label}</span>
      {toHex(value) && <input type="color" aria-label={`${label} picker`} value={value} onInput={(e) => set(e.currentTarget.value)} />}
      <input type="text" aria-label={label} value={typed ?? value} onBlur={() => setTyped(null)}
        onChange={(e) => { setTyped(e.target.value); if (isThemeColour(e.target.value)) set(e.target.value) }} />
    </label>
  )
}

function Slider({ label, value, shown, min, max, step, onChange }: { label: string; value: number; shown: string; min: number; max: number; step: number; onChange: (v: number) => void }) {
  return (
    <label>
      <span>{label}</span>
      <input type="range" aria-label={label} {...{ min, max, step, value }} onChange={(e) => onChange(Number(e.target.value))} />
      <output>{shown}</output>
    </label>
  )
}

/** What Copy gives: every value on screen in full, so it can be pasted in an issue and applied again later. */
const asText = (look: Look) =>
  JSON.stringify(
    {
      theme: { format: 'dnd-splitter-theme', version: 1, ...(look.theme ?? themeOnScreen()) },
      fonts: look.fonts,
      radii: Object.fromEntries(Object.entries(RADII).map(([g, r]) => [g, look.radii[g as RadiusGroup] ?? r.today])),
      spacing: look.spacing,
      text: look.text,
      shadows: look.shadows,
      variants: look.variants,
    },
    null,
    1,
  )

function Values({ look }: { look: Look }) {
  const [draft, setDraft] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const text = draft ?? asText(look)
  return (
    <>
      <h2>Values</h2>
      <textarea aria-label="Values" spellCheck={false} value={text} onChange={(e) => setDraft(e.target.value)} />
      <div className="wrap">
        <button onClick={(e) => {
          // execCommand: the async clipboard needs the page focused, and here the iframe is.
          const area = e.currentTarget.ownerDocument.querySelector('textarea')!
          area.select()
          setMessage(area.ownerDocument.execCommand('copy') ? 'Copied.' : 'Copy failed: select the text and press Ctrl+C.')
        }}>Copy</button>
        <button disabled={draft === null} onClick={() => {
          try {
            const { theme, ...rest } = JSON.parse(text)
            if (!THEME_ROLES.every((r) => isThemeColour(theme?.colours?.[r]))) throw new Error('a Theme colour is missing or wrong')
            setState({ look: { ...TODAY, ...rest, theme: { name: theme.name, mode: theme.mode, colours: theme.colours } }, showToday: false })
            setDraft(null)
            setMessage('Applied.')
          } catch (e) {
            setMessage(`Not applied: ${(e as Error).message}`)
          }
        }}>Apply pasted</button>
        <span role="status">{message}</span>
      </div>
    </>
  )
}

function DevPanel({ onDrag }: { onDrag: (e: PointerEvent<HTMLElement>) => void }) {
  const { look, showToday } = useDevState()
  const variants = useRegisteredVariants()
  const theme = look.theme ?? themeOnScreen()
  return (
    <>
      <header onPointerDown={onDrag}>
        <b>Dev panel</b>
        <button aria-pressed={showToday} onClick={() => setState({ showToday: !showToday })}>Show today</button>
        <button aria-label="Close" onClick={toggle}>✕</button>
      </header>
      <main>
        <h2>Start from</h2>
        <div className="wrap">
          <button onClick={() => setState({ look: TODAY, showToday: false })}>The app as it is</button>
          {Object.entries(PRESETS).map(([name, preset]) => (
            <button key={name} onClick={() => edit({ ...preset, variants: look.variants })}>{name}</button>
          ))}
        </div>
        <h2>Layout variants</h2>
        {Object.entries(variants).map(([name, options]) => (
          <div key={name} className="line" role="group" aria-label={name}>
            <span>{name}</span>
            {options.map((o) => (
              <button key={o} aria-pressed={(look.variants[name] ?? options[0]) === o} onClick={() => edit({ variants: { ...look.variants, [name]: o } })}>{o}</button>
            ))}
          </div>
        ))}
        {!Object.keys(variants).length && <p>None registered: call useVariant() in a component.</p>}
        <h2>Shape and size</h2>
        {(Object.keys(RADII) as RadiusGroup[]).map((g) => {
          const px = look.radii[g] ?? RADII[g].today
          return <Slider key={g} label={RADII[g].label} value={px} shown={`${px}px`} min={0} max={24} step={1} onChange={(v) => edit({ radii: { ...look.radii, [g]: v } })} />
        })}
        {([['spacing', 'Spacing', 0.5, 2], ['text', 'Text size', 0.75, 1.5], ['shadows', 'Shadows', 0, 3]] as const).map(([key, label, min, max]) => (
          <Slider key={key} label={label} value={look[key]} shown={`×${look[key]}`} min={min} max={max} step={0.05} onChange={(v) => edit({ [key]: v })} />
        ))}
        <h2>Fonts</h2>
        <datalist id="fonts">{FONTS.map((f) => <option key={f} value={f} />)}</datalist>
        {(Object.keys(FONT_ROLES) as FontRole[]).map((role) => (
          <label key={role}>
            <span>{FONT_ROLES[role]}</span>
            <input type="text" list="fonts" placeholder="as it is" value={look.fonts[role] ?? ''} onChange={(e) => edit({ fonts: { ...look.fonts, [role]: e.target.value || undefined } })} />
          </label>
        ))}
        <p>Any font installed on this computer works too.</p>
        <h2>Colours</h2>
        <div className="line" role="group" aria-label="Mode">
          <span>Native controls</span>
          {(['dark', 'light'] as const).map((mode) => (
            <button key={mode} aria-pressed={theme.mode === mode} onClick={() => edit({ theme: { ...theme, mode } })}>{mode}</button>
          ))}
        </div>
        {MAIN_ROLES.map(({ role, label }) => <Colour key={role} role={role} label={label} />)}
        {THEME_ROLES.filter((r) => !MAIN_ROLES.some((m) => m.role === r)).map((r) => <Colour key={r} role={r} label={r} />)}
        <Values look={look} />
      </main>
    </>
  )
}

const frame = document.createElement('iframe')
const place = (x: number, y: number) => {
  frame.style.left = `${Math.max(0, Math.min(x, innerWidth - SIZE.width))}px`
  frame.style.top = `${Math.max(0, Math.min(y, innerHeight - 40))}px`
}

/** Screen coordinates: the iframe moves under the pointer, so its own would jump. */
function drag(e: PointerEvent<HTMLElement>) {
  if ((e.target as Element).closest('button')) return
  const header = e.currentTarget
  const from = { x: e.screenX - frame.offsetLeft, y: e.screenY - frame.offsetTop }
  header.setPointerCapture(e.pointerId)
  header.onpointermove = (m) => place(m.screenX - from.x, m.screenY - from.y)
  header.onlostpointercapture = () => (header.onpointermove = null)
}

function toggle() {
  setState({ open: !getState().open })
  frame.hidden = !getState().open
}

export function startDevPanel() {
  startLook()
  frame.title = 'Dev panel'
  frame.hidden = !getState().open
  // color-scheme: when it differs from the page's, the browser paints an iframe opaque white.
  Object.assign(frame.style, { position: 'fixed', zIndex: '9999', border: '0', width: `${SIZE.width}px`, height: `min(${SIZE.height}px, calc(100vh - 20px))` })
  document.body.append(frame)
  place(innerWidth - SIZE.width - 340, 60)
  addEventListener('resize', () => place(frame.offsetLeft, frame.offsetTop))
  const doc = frame.contentDocument!
  const style = doc.createElement('style')
  style.textContent = CSS
  doc.head.append(style)
  const root = doc.body.appendChild(doc.createElement('div'))
  root.id = 'root'
  createRoot(root).render(<DevPanel onDrag={drag} />)
  // Capture, so it also opens over a dialog. The iframe's keys do not reach this window, so it listens there as well.
  for (const w of [window, frame.contentWindow!])
    w.addEventListener('keydown', (e) => {
      if (e.key !== 'F9') return
      e.preventDefault()
      toggle()
    }, true)
}

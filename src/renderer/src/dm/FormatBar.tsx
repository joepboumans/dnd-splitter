import type { EditorView } from '@codemirror/view'
import { CaretDownIcon, CodeSimpleIcon, ImageIcon, LinkSimpleHorizontalIcon, ListBulletsIcon, ListChecksIcon, QuotesIcon, TableIcon, TextBIcon, TextHIcon, TextItalicIcon } from '@phosphor-icons/react'
import { useRef, useState, type ReactNode, type RefObject } from 'react'
import { useCloseOutside } from './MoveToMap'
import { BLOCKS, HEADINGS, IMAGES, INLINE, LINK, QUOTES, type FormatChoice } from './noteCommands'

const tip = (f: FormatChoice) => (f.shortcut ? `${f.label} (${f.shortcut})` : f.label)
const ICONS: Record<string, ReactNode> = {
  bold: <TextBIcon size={16} />,
  italic: <TextItalicIcon size={16} />,
  list: <ListBulletsIcon size={16} />,
  task: <ListChecksIcon size={16} />,
  link: <LinkSimpleHorizontalIcon size={16} />,
  table: <TableIcon size={16} />,
  code: <CodeSimpleIcon size={16} />,
}
/** A press on the bar keeps the editor's focus and selection, so the choice applies to what the DM selected. */
const keepFocus = (e: React.MouseEvent) => e.preventDefault()

/**
 * The formatting bar on top of the open Note (#309): Heading ▾, Bold, Italic, List, Task, Quote/Callout ▾, Link to Note,
 * Image ▾ (Image from Notes, Add file…), Table, Code, each with a tooltip naming its shortcut. The same choices are in the `/` menu.
 */
export function FormatBar({ view }: { view: () => EditorView | null }) {
  const run = (f: FormatChoice) => {
    const v = view()
    if (!v) return
    f.run(v)
    v.focus()
  }
  const button = (f: FormatChoice) => (
    <button key={f.id} className="icon" aria-label={f.label} title={tip(f)} onMouseDown={keepFocus} onClick={() => run(f)}>
      {ICONS[f.id]}
    </button>
  )
  return (
    <div className="note-format-bar" role="toolbar" aria-label="Formatting">
      <FormatMenu label="Heading" icon={<TextHIcon size={16} />} choices={HEADINGS} run={run} />
      {INLINE.map(button)}
      <FormatMenu label="Quote or callout" icon={<QuotesIcon size={16} />} choices={QUOTES} run={run} />
      <span className="format-sep" />
      {button(LINK)}
      <FormatMenu label="Image" icon={<ImageIcon size={16} />} choices={IMAGES} run={run} />
      {BLOCKS.map(button)}
      <span className="muted small format-hint">Type / for more</span>
    </div>
  )
}

/** A bar button with a menu under it (Heading ▾, Quote ▾, Image ▾). */
function FormatMenu({ label, icon, choices, run }: { label: string; icon: ReactNode; choices: FormatChoice[]; run: (f: FormatChoice) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLSpanElement>(null)
  return (
    <span className="format-menu" ref={ref}>
      <button aria-haspopup="menu" aria-expanded={open} aria-label={label} title={`${label}: ${choices.map(tip).join(', ')}`} onMouseDown={keepFocus} onClick={() => setOpen(!open)}>
        {icon}
        <CaretDownIcon size={12} />
      </button>
      {open && <CloseOutside anchor={ref} onClose={() => setOpen(false)} />}
      {open && (
        <div className="map-tab-menu" role="menu" aria-label={label}>
          {choices.map((f) => (
            <button key={f.id} role="menuitem" className={`format-choice format-${f.id}`} onMouseDown={keepFocus} onClick={() => (setOpen(false), run(f))}>
              <span>{f.label}</span>
              {f.shortcut && <span className="muted small">{f.shortcut}</span>}
            </button>
          ))}
        </div>
      )}
    </span>
  )
}

/** Closes an open menu on Esc or a press outside; mounted only while it is open, so Esc is not taken otherwise. */
function CloseOutside({ anchor, onClose }: { anchor: RefObject<HTMLElement | null>; onClose: () => void }) {
  useCloseOutside(anchor, onClose)
  return null
}

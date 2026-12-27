import { acceptCompletion, closeCompletion, completionStatus, moveCompletionSelection } from '@codemirror/autocomplete'
import { isolateHistory, redo, undo } from '@codemirror/commands'
import { StateField, type EditorState, type Extension, type Transaction } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin, WidgetType, runScopeHandlers, type Command } from '@codemirror/view'
import { parseLinks } from '../../../core/noteLinks'
import { followLink, shownLink, type LivePreviewHost } from './livePreview'
import { editTable, findTables, readTable, setCell, type NoteTable, type TableChange, type TableEdit } from '../../../core/noteTables'

/**
 * Tables in the Note view (#311), always drawn as tables and edited in their cells: each cell is a text field, and typing
 * in it changes only that cell's text in the file (core/noteTables). The editor's selection follows the caret in the
 * cell, so undo, the formatting bar, Ctrl+K and the `[[` and `/` lists work on the cell's text as they do elsewhere.
 * A cell with links shows them as links that open (#370) until the DM edits it.
 */

/** The caret in a cell's text as an offset into its Markdown, where `|` is written `\|`, and back. */
const toSource = (text: string, i: number) => i + (text.slice(0, i).match(/\|/g)?.length ?? 0)
function fromSource(text: string, n: number) {
  let i = 0
  while (i < text.length && toSource(text, i + 1) <= n) i++
  return i
}

const MENU: [TableEdit, string][] = [
  ['rowAbove', 'Insert row above'],
  ['rowBelow', 'Insert row below'],
  ['colLeft', 'Insert column left'],
  ['colRight', 'Insert column right'],
  ['deleteRow', 'Delete row'],
  ['deleteCol', 'Delete column'],
]

const tables = (view: EditorView) => [...view.contentDOM.querySelectorAll<HTMLElement>('.cm-note-table')]
const fieldAt = (dom: HTMLElement, row: number, col: number) => dom.querySelector<HTMLInputElement>(`input[data-row="${row}"][data-col="${col}"]`)

/** Where an event in a table happened: the table's start in the file and the cell's row (0 is the header) and column. */
function cellOf(view: EditorView, field: HTMLInputElement) {
  const dom = field.closest<HTMLElement>('.cm-note-table')!
  return { dom, at: view.posAtDOM(dom), row: Number(field.dataset.row), col: Number(field.dataset.col) }
}

/** Set when a redrawn table took the focused field away, so follow() puts the focus back. */
let lostFocus = false

/** What a text's links show now: their names, and which lead nowhere. */
const linksNow = (text: string, host: LivePreviewHost) => JSON.stringify(parseLinks(text).map((link) => shownLink(host, link)))

/** Shows a cell's text with its links as links, over its field; CSS shows the field instead while it has the focus. */
function drawLinks(field: HTMLInputElement, text: string, host: LivePreviewHost) {
  const old = field.previousElementSibling as HTMLElement | null
  const source = text + linksNow(text, host)
  if (old?.dataset.source === source) return
  old?.remove()
  const links = parseLinks(text)
  if (!links.length) return
  const shown = document.createElement('span')
  shown.className = 'cm-note-cell-text'
  shown.dataset.source = source
  let at = 0
  for (const link of links) {
    const { text: name, cls, missing } = shownLink(host, link)
    shown.append(text.slice(at, link.start))
    const a = shown.appendChild(document.createElement('span'))
    a.className = cls
    a.textContent = name
    if (!missing) {
      a.dataset.lpHref = link.text
      a.setAttribute('role', 'link')
    }
    at = link.start + link.text.length
  }
  shown.append(text.slice(at))
  field.before(shown)
}

/** Draws the table's cells into `dom`, keeping the fields (and so the caret) when the rows and columns are the same. */
function draw(dom: HTMLElement, text: string, host: LivePreviewHost) {
  const t = readTable(text, 0)!
  const values = t.rows.map((r) => t.align.map((_, c) => r[c]?.text ?? ''))
  let table = dom.querySelector('table')
  if (!table || table.rows.length !== values.length || table.rows[0].cells.length !== t.align.length) {
    const focused = dom.contains(document.activeElement)
    table = document.createElement('table')
    values.forEach((row, r) => {
      const tr = table!.insertRow()
      row.forEach((_, c) => {
        const cell = tr.appendChild(document.createElement(r ? 'td' : 'th'))
        const field = cell.appendChild(document.createElement('input'))
        field.dataset.row = String(r)
        field.dataset.col = String(c)
        field.spellcheck = false
        field.setAttribute('aria-label', r ? `Row ${r}, column ${c + 1}` : `Header, column ${c + 1}`)
        const a = t.align[c]
        field.style.textAlign = a.endsWith(':') ? (a.startsWith(':') ? 'center' : 'right') : ''
      })
    })
    dom.replaceChildren(table)
    // Not focused here, inside the editor's update: follow() does it right after.
    if (focused) lostFocus = true
  }
  values.forEach((row, r) =>
    row.forEach((v, c) => {
      const field = fieldAt(dom, r, c)!
      // Spaces at a cell's ends are not its text, so a space just typed stays in the field.
      if (field.value.trim() !== v) field.value = v
      drawLinks(field, v, host)
    }),
  )
}

/** The cell holding `pos`, or the first after it, or the last: where the caret goes when the selection is in the table. */
function cellNear(t: NoteTable, pos: number) {
  for (let r = 0; r < t.rows.length; r++) for (let c = 0; c < t.rows[r].length; c++) if (t.rows[r][c].to >= pos) return { r, c }
  const r = t.rows.length - 1
  return { r, c: t.rows[r].length - 1 }
}

/** Puts the focus and caret in the cell holding the editor's selection, or back in the editor when it left the tables. */
function follow(view: EditorView) {
  const active = document.activeElement
  const inCell = (active instanceof HTMLInputElement && view.contentDOM.contains(active) && !!active.closest('.cm-note-table')) || lostFocus
  lostFocus = false
  if (!view.hasFocus && !inCell) return
  const sel = view.state.selection.main
  const doc = view.state.sliceDoc()
  // A selection reaching out of the table stays the editor's, so selecting across a table still works.
  const found = findTables(doc).find((t) => t.from <= sel.from && sel.to <= t.to)
  if (!found) {
    if (inCell) view.focus()
    return
  }
  const t = readTable(doc, found.from)!
  const { r, c } = cellNear(t, sel.head)
  const dom = tables(view).find((d) => view.posAtDOM(d) === found.from)
  const field = dom && fieldAt(dom, r, c)
  if (!field) return
  // Read against the field's text, which keeps a space just typed at the end that the cell's text leaves out.
  const caret = (p: number) => fromSource(field.value, Math.max(p - t.rows[r][c].from, 0))
  const [a, b] = [caret(sel.from), caret(sel.to)]
  // The range first: focusing then keeps it, so the field's own focus handler finds the selection already in step.
  if (field.selectionStart !== a || field.selectionEnd !== b) field.setSelectionRange(a, b)
  if (field !== active) field.focus()
}

/** The editor's selection to the caret in `field`. */
function syncSelection(view: EditorView, field: HTMLInputElement) {
  const { at, row, col } = cellOf(view, field)
  const cell = readTable(view.state.sliceDoc(), at)?.rows[row]?.[col]
  if (!cell) return
  const anchor = cell.from + toSource(field.value, field.selectionStart ?? 0)
  const head = cell.from + toSource(field.value, field.selectionEnd ?? 0)
  const main = view.state.selection.main
  if (main.anchor !== anchor || main.head !== head) view.dispatch({ selection: { anchor, head } })
}

/** Applies a row or column edit, then puts the caret in the cell at `to` (clamped to the table). */
function restructure(view: EditorView, dom: HTMLElement, at: number, change: TableChange | null, to: { row: number; col: number }) {
  // Its own undo step, never joined with typing in the new cells.
  if (change) view.dispatch({ changes: change, userEvent: 'input.table', annotations: isolateHistory.of('full'), scrollIntoView: true })
  const t = readTable(view.state.sliceDoc(), at)!
  const field = fieldAt(dom, Math.min(to.row, t.rows.length - 1), Math.min(to.col, t.align.length - 1))
  field?.focus()
  field?.select()
  if (field) syncSelection(view, field)
}

/** The open table menu, the table it is for, and its close, which also drops its outside-press listener. */
let menuOpen: { dom: HTMLElement; close: () => void } | null = null
/** Closes the table menu; with `dom`, only when it is that table's. */
const closeMenu = (dom?: HTMLElement) => (!dom || menuOpen?.dom === dom) && menuOpen?.close()

function openMenu(view: EditorView, field: HTMLInputElement, x: number, y: number) {
  closeMenu()
  const { dom, at, row, col } = cellOf(view, field)
  const menu = document.createElement('div')
  menu.className = 'map-tab-menu note-table-menu'
  menu.setAttribute('role', 'menu')
  menu.setAttribute('aria-label', 'Table')
  Object.assign(menu.style, { position: 'fixed', left: `${x}px`, top: `${y}px` })
  const close = () => {
    menu.remove()
    document.removeEventListener('mousedown', outside, true)
    menuOpen = null
  }
  const outside = (e: MouseEvent) => !menu.contains(e.target as Node) && close()
  for (const [edit, label] of MENU) {
    const item = menu.appendChild(document.createElement('button'))
    item.textContent = label
    item.setAttribute('role', 'menuitem')
    const change = editTable(view.state.sliceDoc(), at, edit, row, col)
    item.disabled = !change
    item.onclick = () => {
      close()
      const to = { rowAbove: { row: Math.max(1, row), col }, rowBelow: { row: row + 1, col }, colLeft: { row, col }, colRight: { row, col: col + 1 } }[edit as string] ?? { row, col }
      restructure(view, dom, at, change, to)
    }
  }
  menu.onkeydown = (e) => {
    if (e.key !== 'Escape') return
    // Not on to the DM View's own shortcuts.
    e.stopPropagation()
    close()
    field.focus()
  }
  document.body.appendChild(menu)
  document.addEventListener('mousedown', outside, true)
  menuOpen = { dom, close }
  ;(menu.querySelector('button:not(:disabled)') as HTMLButtonElement | null)?.focus()
}

const LIST_KEYS: Record<string, Command> = {
  Enter: acceptCompletion,
  ArrowDown: moveCompletionSelection(true),
  ArrowUp: moveCompletionSelection(false),
  PageDown: moveCompletionSelection(true, 'page'),
  PageUp: moveCompletionSelection(false, 'page'),
  Escape: closeCompletion,
}

function onKey(view: EditorView, field: HTMLInputElement, e: KeyboardEvent) {
  // An open `[[` or `/` list takes the arrows, Enter and Esc, as it does outside tables; nothing else of the editor's
  // keys for them runs here, as Enter would break the row.
  const list = completionStatus(view.state) === 'active' && LIST_KEYS[e.key]
  if (list) {
    e.preventDefault()
    list(view)
    return
  }
  const { dom, at, row, col } = cellOf(view, field)
  const t = readTable(view.state.sliceDoc(), at)!
  const mod = e.ctrlKey || e.metaKey
  const key = e.key.toLowerCase()
  if (e.key === 'Tab') {
    e.preventDefault()
    const cols = t.align.length
    const n = row * cols + col + (e.shiftKey ? -1 : 1)
    if (n < 0) return
    // Tab in the last cell adds a row, as in a spreadsheet.
    const change = n >= t.rows.length * cols ? editTable(view.state.sliceDoc(), at, 'rowBelow', row, col) : null
    restructure(view, dom, at, change, { row: Math.floor(n / cols), col: n % cols })
  } else if (e.key === 'Enter') {
    e.preventDefault()
    restructure(view, dom, at, editTable(view.state.sliceDoc(), at, 'rowBelow', row, col), { row: row + 1, col: 0 })
  } else if (e.key === 'Escape') {
    e.preventDefault()
    const after = Math.min(t.to + 1, view.state.doc.length)
    view.dispatch({ selection: { anchor: after }, scrollIntoView: true })
    view.focus()
  } else if (mod && (key === 'z' || key === 'y')) {
    // The file's history, not the field's own: every cell edit is one of the editor's changes.
    e.preventDefault()
    if (key === 'z' && !e.shiftKey) undo(view)
    else redo(view)
  } else if (mod && e.key.length === 1 && !'acvx'.includes(key) && runScopeHandlers(view, e, 'editor')) {
    // The editor's own shortcuts: Ctrl+S, Bold, Italic, Code, Ctrl+K.
    e.preventDefault()
  }
}

/** Wires a table's events once; they find the table's place in the file when they happen. */
function wire(dom: HTMLElement, view: EditorView, host: LivePreviewHost) {
  const field = (e: Event) => (e.target instanceof HTMLInputElement ? e.target : null)
  dom.addEventListener('input', (e) => {
    const f = field(e)
    if (!f) return
    const { at, row, col } = cellOf(view, f)
    const change = setCell(view.state.sliceDoc(), at, row, col, f.value)
    const doc = view.state.sliceDoc(0, change.from) + change.insert + view.state.sliceDoc(change.to)
    const cell = readTable(doc, at)!.rows[row][col]
    const anchor = cell.from + toSource(f.value, f.selectionStart ?? 0)
    const head = cell.from + toSource(f.value, f.selectionEnd ?? 0)
    view.dispatch({ changes: change, selection: { anchor, head }, userEvent: 'input.type' })
  })
  for (const type of ['focusin', 'keyup', 'mouseup', 'select']) dom.addEventListener(type, (e) => field(e) && syncSelection(view, field(e)!))
  dom.addEventListener('keydown', (e) => field(e) && onKey(view, field(e)!, e))
  dom.addEventListener('beforeinput', (e) => {
    // The window menu's Undo and Redo reach the field as these; they go to the file's history too.
    if (e.inputType !== 'historyUndo' && e.inputType !== 'historyRedo') return
    e.preventDefault()
    if (e.inputType === 'historyUndo') undo(view)
    else redo(view)
  })
  dom.addEventListener('contextmenu', (e) => {
    const f = (e.target as HTMLElement).closest('th, td')?.querySelector('input')
    if (!f) return
    e.preventDefault()
    openMenu(view, f, e.clientX, e.clientY)
  })
  // A press on a link opens it; one elsewhere on a cell puts the caret in its field.
  dom.addEventListener('mousedown', (e) => {
    const source = e.button === 0 && (e.target as HTMLElement).closest<HTMLElement>('[data-lp-href]')?.dataset.lpHref
    if (source && followLink(host, parseLinks(source)[0], e)) return
    const f = !field(e) && e.button === 0 ? (e.target as HTMLElement).closest('th, td')?.querySelector('input') : null
    if (!f) return
    e.preventDefault()
    f.focus()
  })
}

class TableWidget extends WidgetType {
  readonly links: string
  constructor(
    readonly text: string,
    readonly host: LivePreviewHost,
  ) {
    super()
    this.links = linksNow(text, host)
  }
  eq(o: TableWidget) {
    return o.text === this.text && o.links === this.links
  }
  toDOM(view: EditorView) {
    const dom = document.createElement('div')
    dom.className = 'cm-note-table'
    wire(dom, view, this.host)
    draw(dom, this.text, this.host)
    return dom
  }
  updateDOM(dom: HTMLElement) {
    draw(dom, this.text, this.host)
    return true
  }
  destroy(dom: HTMLElement) {
    closeMenu(dom)
  }
  ignoreEvent() {
    return true
  }
}

const build = (state: EditorState, host: LivePreviewHost) => {
  const doc = state.sliceDoc()
  return Decoration.set(findTables(doc).map((t) => Decoration.replace({ widget: new TableWidget(doc.slice(t.from, t.to), host), block: true }).range(t.from, t.to)))
}

/** An empty dispatch: the Notes folder or the Library changed, so links may lead elsewhere (NoteView.tsx). */
const linksMayDiffer = (tr: Transaction) => !tr.selection && !tr.effects.length

export function noteTables(host: LivePreviewHost): Extension {
  return [
    StateField.define({ create: (state) => build(state, host), update: (d, tr) => (tr.docChanged || linksMayDiffer(tr) ? build(tr.state, host) : d), provide: (f) => EditorView.decorations.from(f) }),
    ViewPlugin.define((view) => ({
      update(u) {
        // After the update: moving the focus sets off focus handlers that may dispatch.
        if (u.docChanged || u.selectionSet) queueMicrotask(() => follow(view))
      },
      destroy: () => closeMenu(),
    })),
  ]
}

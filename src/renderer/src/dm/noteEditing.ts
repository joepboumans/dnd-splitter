// PROTOTYPE (#303), throwaway: the Note editor's formatting commands, `/` menu, `[[` picker and rendered tables.
import { autocompletion, startCompletion, type Completion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete'
import { syntaxTree } from '@codemirror/language'
import { EditorSelection, StateField, type EditorState, type Extension, type Range } from '@codemirror/state'
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view'
import { isImagePath, resolveLink } from '../../../core/noteLinks'
import { api } from '../api'
import { headingsOf } from './noteMatch'

// ---------------------------------------------------------------- formatting

/** Replaces each selected line's block prefix (heading, list, task, quote) with `prefix`, or removes it when it is already that. */
function setLinePrefix(view: EditorView, prefix: string, strip: RegExp) {
  const { state } = view
  const changes: { from: number; to: number; insert: string }[] = []
  const lines = new Set<number>()
  for (const r of state.selection.ranges) for (let n = state.doc.lineAt(r.from).number; n <= state.doc.lineAt(r.to).number; n++) lines.add(n)
  const all = [...lines].map((n) => state.doc.line(n))
  const already = all.every((l) => l.text.startsWith(prefix) && prefix !== '')
  for (const l of all) {
    const old = strip.exec(l.text)?.[0] ?? ''
    changes.push({ from: l.from, to: l.from + old.length, insert: already ? '' : prefix })
  }
  view.dispatch({ changes })
  view.focus()
}

const BLOCK = /^(#{1,6}\s+|\s*[-*+]\s+\[[ xX]\]\s+|\s*[-*+]\s+|\s*\d+[.)]\s+|>\s*(\[!\w+\]\s*)?)/

/** Wraps the selection in `mark` (`**`, `*`, `` ` ``), or unwraps it when it is wrapped already; empty, puts the cursor between. */
function wrap(view: EditorView, mark: string) {
  view.dispatch(
    view.state.changeByRange((r) => {
      const before = view.state.sliceDoc(r.from - mark.length, r.from)
      const after = view.state.sliceDoc(r.to, r.to + mark.length)
      if (before === mark && after === mark) {
        return { changes: [{ from: r.from - mark.length, to: r.from }, { from: r.to, to: r.to + mark.length }], range: EditorSelection.range(r.from - mark.length, r.to - mark.length) }
      }
      return { changes: [{ from: r.from, insert: mark }, { from: r.to, insert: mark }], range: EditorSelection.range(r.from + mark.length, r.to + mark.length) }
    }),
  )
  view.focus()
}

/** Inserts `text` at the cursor, on its own lines when `block`, with the cursor `cursorAt` characters into it. */
function insert(view: EditorView, text: string, cursorAt = text.length, block = false) {
  const r = view.state.selection.main
  const line = view.state.doc.lineAt(r.from)
  const pre = block && line.text.trim() ? '\n' : ''
  const at = block && line.text.trim() ? line.to : r.from
  view.dispatch({ changes: { from: at, to: block ? at : r.to, insert: pre + text }, selection: { anchor: at + pre.length + cursorAt } })
  view.focus()
}

export interface FormatChoice {
  id: string
  label: string
  /** CodeMirror key, and how the tooltip names it. */
  key?: string
  shortcut?: string
  /** Words the `/` menu also matches. */
  also?: string
  run: (view: EditorView) => void
}

const heading = (n: number) => (v: EditorView) => setLinePrefix(v, n ? `${'#'.repeat(n)} ` : '', /^#{1,6}\s+/)
const callout = (type: string) => (v: EditorView) => setLinePrefix(v, `> [!${type}] `, BLOCK)

export const HEADINGS: FormatChoice[] = [
  { id: 'h1', label: 'Heading 1', key: 'Mod-1', shortcut: 'Ctrl+1', run: heading(1) },
  { id: 'h2', label: 'Heading 2', key: 'Mod-2', shortcut: 'Ctrl+2', run: heading(2) },
  { id: 'h3', label: 'Heading 3', key: 'Mod-3', shortcut: 'Ctrl+3', run: heading(3) },
  { id: 'p', label: 'Normal text', key: 'Mod-0', shortcut: 'Ctrl+0', also: 'paragraph', run: heading(0) },
]
export const QUOTES: FormatChoice[] = [
  { id: 'quote', label: 'Quote', key: 'Mod-Shift-.', shortcut: 'Ctrl+Shift+.', run: (v) => setLinePrefix(v, '> ', BLOCK) },
  { id: 'note', label: 'Callout: Note', also: 'info', run: callout('note') },
  { id: 'tip', label: 'Callout: Tip', run: callout('tip') },
  { id: 'warning', label: 'Callout: Warning', also: 'secret', run: callout('warning') },
]
const linkPicker = (open: string) => (v: EditorView) => {
  const sel = v.state.sliceDoc(v.state.selection.main.from, v.state.selection.main.to)
  insert(v, sel ? `${open}${sel}]]` : open)
  if (!sel) startCompletion(v)
}
export const INLINE: FormatChoice[] = [
  { id: 'bold', label: 'Bold', key: 'Mod-b', shortcut: 'Ctrl+B', run: (v) => wrap(v, '**') },
  { id: 'italic', label: 'Italic', key: 'Mod-i', shortcut: 'Ctrl+I', run: (v) => wrap(v, '*') },
  { id: 'list', label: 'Bullet list', key: 'Mod-Shift-8', shortcut: 'Ctrl+Shift+8', run: (v) => setLinePrefix(v, '- ', BLOCK) },
  { id: 'task', label: 'Task', key: 'Mod-l', shortcut: 'Ctrl+L', also: 'todo checkbox', run: (v) => setLinePrefix(v, '- [ ] ', BLOCK) },
]
export const INSERTS: FormatChoice[] = [
  { id: 'link', label: 'Link to Note', key: 'Mod-k', shortcut: 'Ctrl+K', also: 'wikilink', run: linkPicker('[[') },
  { id: 'image', label: 'Image', also: 'picture embed', run: linkPicker('![[') },
  { id: 'table', label: 'Table', run: (v) => insert(v, '| Column 1 | Column 2 |\n| --- | --- |\n|  |  |\n', 2, true) },
  {
    id: 'code',
    label: 'Code',
    key: 'Mod-e',
    shortcut: 'Ctrl+E',
    run: (v) => {
      const r = v.state.selection.main
      // Inline code for a selection on one line; otherwise a code block.
      if (!r.empty && v.state.doc.lineAt(r.from).number === v.state.doc.lineAt(r.to).number) return wrap(v, '`')
      insert(v, '```\n' + v.state.sliceDoc(r.from, r.to) + '\n```\n', 4, true)
    },
  },
]
export const ALL_FORMATS = [...HEADINGS, ...INLINE, ...QUOTES, ...INSERTS]

export const formatKeymap = ALL_FORMATS.filter((f) => f.key).map((f) => ({ key: f.key!, preventDefault: true, run: (v: EditorView) => (f.run(v), true) }))

// ---------------------------------------------------------------- `/` menu and `[[` picker

function slashSource(ctx: CompletionContext): CompletionResult | null {
  const m = ctx.matchBefore(/\/[\w ]*$/)
  if (!m) return null
  // Only at a line start or after a space, so `and/or` and paths stay text.
  const prev = ctx.state.sliceDoc(m.from - 1, m.from)
  if (m.from > ctx.state.doc.lineAt(m.from).from && !/\s/.test(prev)) return null
  if (/ {2}|^\/ /.test(m.text)) return null
  return {
    from: m.from,
    filter: false,
    options: ALL_FORMATS.filter((f) => {
      const q = m.text.slice(1).trim().toLowerCase()
      return !q || `${f.label} ${f.also ?? ''}`.toLowerCase().includes(q)
    }).map((f) => ({
      label: f.label,
      detail: f.shortcut,
      apply: (view: EditorView, _c: Completion, from: number, to: number) => {
        view.dispatch({ changes: { from, to } })
        f.run(view)
      },
    })),
  }
}

const baseName = (p: string) => p.slice(p.lastIndexOf('/') + 1)
const folderLabel = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : 'Notes folder')

/** What goes between `[[` and `]]` for `path`: its name, or its path when another file has the same name (Obsidian). */
export function linkTextFor(path: string, paths: readonly string[]): string {
  const name = baseName(path).replace(/\.md$/i, '')
  const same = paths.filter((p) => baseName(p).replace(/\.md$/i, '').toLowerCase() === name.toLowerCase())
  return same.length > 1 ? path.replace(/\.md$/i, '') : name
}

/** The `[[` picker: Notes (or images after `![[`), then a Note's headings after `#`. */
function linkSource(host: { path: string; paths: () => readonly string[] }) {
  return async (ctx: CompletionContext): Promise<CompletionResult | null> => {
    const m = ctx.matchBefore(/!?\[\[[^[\]|]*$/)
    if (!m) return null
    const embed = m.text.startsWith('!')
    const inner = m.text.slice(embed ? 3 : 2)
    const start = m.from + (embed ? 3 : 2)
    // Eat a `]]` already after the cursor, so picking never doubles it.
    const close = (to: number) => (ctx.state.sliceDoc(to, to + 2) === ']]' ? to + 2 : to)
    const paths = host.paths()
    const hash = inner.indexOf('#')
    if (hash >= 0 && !embed) {
      const name = inner.slice(0, hash)
      const file = name ? resolveLink({ kind: 'wiki', target: name }, host.path, paths) : host.path
      if (!file) return null
      const text = file === host.path ? ctx.state.sliceDoc() : await api.readNote(file).then((r) => (r.ok ? r.value : ''))
      return {
        from: start + hash + 1,
        options: headingsOf(text).map((h) => ({
          label: h,
          detail: `in ${baseName(file).replace(/\.md$/i, '')}`,
          inserted: `[[${name}#${h}]]`,
          apply: (view: EditorView, _c: Completion, from: number, to: number) => view.dispatch({ changes: { from, to: close(to), insert: `${h}]]` }, selection: { anchor: from + h.length + 2 } }),
        })),
      }
    }
    const files = paths.filter((p) => (embed ? isImagePath(p) : /\.md$/i.test(p)))
    return {
      from: start,
      validFor: /^[^[\]|#]*$/,
      options: files.map((p) => {
        const text = linkTextFor(p, paths)
        return {
          label: baseName(p).replace(/\.md$/i, ''),
          detail: folderLabel(p),
          inserted: `${embed ? '!' : ''}[[${text}]]`,
          info: embed ? undefined : 'Enter inserts the link. Type # after the name for its headings.',
          apply: (view: EditorView, _c: Completion, from: number, to: number) => view.dispatch({ changes: { from, to: close(to), insert: `${text}]]` }, selection: { anchor: from + text.length + 2 } }),
        }
      }),
    }
  }
}

/** `#` typed right after a link's `]]` steps back into it for the heading picker: `[[Bob]]#` becomes `[[Bob#|]]`. */
const hashIntoLink = EditorView.inputHandler.of((view, from, to, text) => {
  if (text !== '#' || from !== to) return false
  const line = view.state.doc.lineAt(from)
  if (!/\[\[[^[\]#|]+\]\]$/.test(line.text.slice(0, from - line.from))) return false
  view.dispatch({ changes: { from: from - 2, to: from, insert: '#]]' }, selection: { anchor: from - 1 } })
  startCompletion(view)
  return true
})

export function noteCompletion(host: { path: string; paths: () => readonly string[] }): Extension {
  return [
    autocompletion({
      override: [slashSource, linkSource(host)],
      icons: false,
      addToOptions: [
        {
          position: 90,
          render: (c) => {
            const inserted = (c as Completion & { inserted?: string }).inserted
            if (!inserted) return null
            const s = document.createElement('span')
            s.className = 'cm-note-inserted'
            s.textContent = inserted
            return s
          },
        },
      ],
    }),
    hashIntoLink,
  ]
}

// ---------------------------------------------------------------- tables

/** A GFM table as rows of cells: the header first, without the `---` line. */
export function parseTable(text: string): { rows: string[][]; align: string[] } {
  const split = (l: string) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())
  const lines = text.split('\n').filter((l) => l.trim())
  return { rows: [lines[0], ...lines.slice(2)].map(split), align: lines[1] ? split(lines[1]) : [] }
}

export function formatTable({ rows, align }: { rows: string[][]; align: string[] }): string {
  const cols = Math.max(...rows.map((r) => r.length))
  const line = (cells: string[]) => `| ${Array.from({ length: cols }, (_, i) => cells[i] ?? '').join(' | ')} |`
  return [line(rows[0]), line(Array.from({ length: cols }, (_, i) => align[i] || '---')), ...rows.slice(1).map(line)].join('\n')
}

export type TableEdit = 'rowAbove' | 'rowBelow' | 'deleteRow' | 'colLeft' | 'colRight' | 'deleteCol'

export function editTable(text: string, edit: TableEdit, row: number, col: number): string {
  const t = parseTable(text)
  const cols = Math.max(...t.rows.map((r) => r.length))
  const blank = () => Array.from({ length: cols }, () => '')
  if (edit === 'rowAbove') t.rows.splice(Math.max(1, row), 0, blank())
  if (edit === 'rowBelow') t.rows.splice(row + 1, 0, blank())
  if (edit === 'deleteRow' && row > 0 && t.rows.length > 2) t.rows.splice(row, 1)
  if (edit === 'colLeft' || edit === 'colRight') {
    const at = col + (edit === 'colRight' ? 1 : 0)
    t.rows.forEach((r, i) => r.splice(at, 0, i === 0 ? 'Column' : ''))
    t.align.splice(at, 0, '---')
  }
  if (edit === 'deleteCol' && cols > 1) {
    t.rows.forEach((r) => r.splice(col, 1))
    t.align.splice(col, 1)
  }
  return formatTable(t)
}

export interface TableMenu {
  x: number
  y: number
  from: number
  to: number
  row: number
  col: number
}

class TableWidget extends WidgetType {
  constructor(readonly text: string, readonly from: number, readonly onMenu: (m: TableMenu) => void) {
    super()
  }
  eq(o: TableWidget) {
    return o.text === this.text && o.from === this.from
  }
  toDOM(view: EditorView) {
    const { rows } = parseTable(this.text)
    const table = document.createElement('table')
    table.className = 'cm-note-table'
    const lines = this.text.split('\n')
    rows.forEach((cells, r) => {
      const tr = table.insertRow()
      cells.forEach((cell, c) => {
        const td = document.createElement(r === 0 ? 'th' : 'td')
        td.textContent = cell.replace(/\*\*|__|\*|`/g, '')
        td.onmousedown = (e) => {
          // Any press: the editor must not move its cursor into the table, or a right-click would show the source.
          e.preventDefault()
          if (e.button !== 0) return
          // A click puts the cursor in that cell of the Markdown, which shows the table as text to edit.
          const lineIndex = r === 0 ? 0 : r + 1
          const lineStart = this.from + lines.slice(0, lineIndex).reduce((n, l) => n + l.length + 1, 0)
          let at = 0
          for (let i = 0; i <= c; i++) at = lines[lineIndex].indexOf('|', at) + 1
          const pos = lineStart + at + (lines[lineIndex][at] === ' ' ? 1 : 0)
          view.dispatch({ selection: { anchor: pos } })
          view.focus()
        }
        td.oncontextmenu = (e) => {
          e.preventDefault()
          this.onMenu({ x: e.clientX, y: e.clientY, from: this.from, to: this.from + this.text.length, row: r, col: c })
        }
        tr.appendChild(td)
      })
    })
    return table
  }
  ignoreEvent() {
    return true
  }
}

function tableDecorations(state: EditorState, onMenu: (m: TableMenu) => void): DecorationSet {
  const out: Range<Decoration>[] = []
  const sel = state.selection.main
  syntaxTree(state).iterate({
    enter: (node) => {
      if (node.name !== 'Table') return
      const from = state.doc.lineAt(node.from).from
      const to = state.doc.lineAt(node.to).to
      if (sel.from <= to && sel.to >= from) return false
      out.push(Decoration.replace({ widget: new TableWidget(state.sliceDoc(from, to), from, onMenu), block: true }).range(from, to))
      return false
    },
  })
  return Decoration.set(out)
}

/** Tables render as tables while the cursor is outside them (block widgets need a state field, not a view plugin). */
export function noteTables(onMenu: (m: TableMenu) => void): Extension {
  return StateField.define<DecorationSet>({
    create: (s) => tableDecorations(s, onMenu),
    update: (deco, tr) => (tr.docChanged || tr.selection || syntaxTree(tr.startState) !== syntaxTree(tr.state) ? tableDecorations(tr.state, onMenu) : deco),
    provide: (f) => EditorView.decorations.from(f),
  })
}

/** Ctrl+Enter on a table row adds an empty row under it, with the cursor in its first cell. */
export function newTableRow(view: EditorView): boolean {
  const { state } = view
  const pos = state.selection.main.head
  let node: ReturnType<typeof syntaxTree>['topNode'] | null = syntaxTree(state).resolveInner(pos, -1)
  while (node && node.name !== 'Table') node = node.parent
  if (!node) return false
  const at = state.doc.lineAt(pos)
  // On the header, the new row goes under the `---` line.
  const line = at.from === state.doc.lineAt(node.from).from ? state.doc.line(at.number + 1) : at
  const cols = parseTable(state.sliceDoc(node.from, node.to)).rows[0].length
  const row = `\n|${'  |'.repeat(cols)}`
  view.dispatch({ changes: { from: line.to, insert: row }, selection: { anchor: line.to + 3 } })
  return true
}

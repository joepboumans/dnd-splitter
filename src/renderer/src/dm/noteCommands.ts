import type { Completion, CompletionContext, CompletionResult } from '@codemirror/autocomplete'
import { EditorSelection, type EditorState, type Transaction } from '@codemirror/state'
import { Decoration, EditorView, type KeyBinding } from '@codemirror/view'
import { findTables, NEW_TABLE } from '../../../core/noteTables'
import type { HelpRow } from './help'
import { openNotePicker } from './noteCompletion'

/** A command that works on the state alone, so it runs in tests without an editor; a CodeMirror view fits it too. */
export type NoteCommand = (target: { state: EditorState; dispatch: (tr: Transaction) => void }) => boolean

/** The selected lines; blank ones are left out when the selection spans more than one line. */
function selectedLines(state: EditorState) {
  const lines = new Map<number, { from: number; text: string }>()
  for (const r of state.selection.ranges) {
    for (let n = state.doc.lineAt(r.from).number; n <= state.doc.lineAt(r.to).number; n++) lines.set(n, state.doc.line(n))
  }
  const all = [...lines.values()]
  return all.length > 1 ? all.filter((l) => l.text.trim()) : all
}

/**
 * Gives each selected line the block prefix `prefix` in place of what `strip` matches, or takes `strip` off every line
 * when they all match `is` already. The `^(\s*)` group in `strip` is indentation, which stays.
 */
const linePrefix = (prefix: string, is: RegExp, strip = BLOCK): NoteCommand => ({ state, dispatch }) => {
  // A prefix on a table's line would break the table (#311).
  if (tableAt(state, state.selection.main.head)) return false
  const lines = selectedLines(state)
  const on = !lines.every((l) => is.test(l.text))
  const changes = state.changes(
    lines.map((l) => {
      const m = strip.exec(l.text)
      const indent = m?.[1] ?? ''
      return { from: l.from + indent.length, to: l.from + (m?.[0].length ?? 0), insert: on ? prefix : '' }
    }),
  )
  // Mapped forward, so a cursor at the line's start lands after the new prefix.
  dispatch(state.update({ changes, selection: state.selection.map(changes, 1), scrollIntoView: true, userEvent: 'input.format' }))
  return true
}

/** Any block prefix: a heading's marks, a list or task mark, a quote or callout; group 1 is indentation. */
const BLOCK = /^(\s*)(?:#{1,6}\s+|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+|>\s*(?:\[!\w+\]\s*)?)?/

/** Heading `level` 1–3 on the selected lines (off again when they already are one), 0 for normal text. */
export const toggleHeading = (level: number): NoteCommand =>
  level ? linePrefix(`${'#'.repeat(level)} `, new RegExp(`^#{${level}}\\s`), /^()#{1,6}\s+/) : linePrefix('', /$^/, /^()#{1,6}\s+/)
export const toggleList = linePrefix('- ', /^\s*[-*+]\s+(?!\[[ xX]\]\s)/)
export const toggleTask = linePrefix('- [ ] ', /^\s*[-*+]\s+\[[ xX]\]\s/)
export const toggleQuote = linePrefix('> ', /^>\s*(?!\[!)/)
/** A callout of `type` (note, tip, warning), Obsidian's `> [!type]`. */
export const toggleCallout = (type: string) => linePrefix(`> [!${type}] `, new RegExp(`^>\\s*\\[!${type}\\]`, 'i'))

/** How many `c` run back from `at` (`dir` -1) or on from it (`dir` 1), up to `limit`. */
function run(state: EditorState, at: number, dir: -1 | 1, c: string, limit: number) {
  let n = 0
  while (n < 3 && (dir < 0 ? at - n > limit : at + n < limit) && state.sliceDoc(dir < 0 ? at - n - 1 : at + n, dir < 0 ? at - n : at + n + 1) === c) n++
  return n
}

/**
 * Wraps each selection in `mark`, or unwraps it when the marks are just outside or just inside it. `*` runs are read
 * as Markdown does, so italic and bold around one word are told apart: odd runs hold italic, two or more bold.
 */
const wrap = (mark: string): NoteCommand => ({ state, dispatch }) => {
  const k = mark.length
  const c = mark[0]
  const holds = (n: number) => (k === 2 ? n >= 2 : n % 2 === 1)
  dispatch(
    state.update(
      state.changeByRange((r) => {
        if (holds(Math.min(run(state, r.from, -1, c, 0), run(state, r.to, 1, c, state.doc.length)))) {
          return { changes: [{ from: r.from - k, to: r.from }, { from: r.to, to: r.to + k }], range: EditorSelection.range(r.from - k, r.to - k) }
        }
        const inside = Math.min(run(state, r.from, 1, c, r.to), run(state, r.to, -1, c, r.from))
        if (r.to - r.from > 2 * k && holds(inside)) {
          return { changes: [{ from: r.from, to: r.from + k }, { from: r.to - k, to: r.to }], range: EditorSelection.range(r.from, r.to - 2 * k) }
        }
        return { changes: [{ from: r.from, insert: mark }, { from: r.to, insert: mark }], range: EditorSelection.range(r.from + k, r.to + k) }
      }),
      { scrollIntoView: true, userEvent: 'input.format' },
    ),
  )
  return true
}

export const toggleBold = wrap('**')
export const toggleItalic = wrap('*')

/**
 * Puts `text` on lines of its own: in place of the cursor's line when that is blank, else after it. With `gap`, a blank
 * line keeps it apart from text above. Selects `select` (offsets into `text`).
 */
function insertBlock(state: EditorState, dispatch: (tr: Transaction) => void, text: string, select: [number, number], gap = false) {
  const line = state.doc.lineAt(tableAt(state, state.selection.main.head)?.to ?? state.selection.main.head)
  const blank = !line.text.trim()
  const at = blank ? line.from : line.to
  const afterText = line.number > 1 && !!state.doc.line(line.number - 1).text.trim()
  const pre = blank ? (gap && afterText ? '\n' : '') : gap ? '\n\n' : '\n'
  const start = at + pre.length
  dispatch(state.update({ changes: { from: at, to: blank ? line.to : at, insert: pre + text }, selection: EditorSelection.single(start + select[0], start + select[1]), scrollIntoView: true, userEvent: 'input.format' }))
  return true
}

/** Code: inline for a selection within one line, otherwise a block around the selected lines (an empty one at the cursor). */
export const toggleCode: NoteCommand = ({ state, dispatch }) => {
  const r = state.selection.main
  const first = state.doc.lineAt(r.from)
  if (!r.empty && r.to <= first.to) return wrap('`')({ state, dispatch })
  if (r.empty) return insertBlock(state, dispatch, '```\n\n```', [4, 4])
  const last = state.doc.lineAt(r.to)
  const changes = state.changes([{ from: first.from, insert: '```\n' }, { from: last.to, insert: '\n```' }])
  dispatch(state.update({ changes, selection: state.selection.map(changes), scrollIntoView: true, userEvent: 'input.format' }))
  return true
}

/** The table holding `pos`, if any. */
const tableAt = (state: EditorState, pos: number) => findTables(state.sliceDoc()).find((t) => t.from <= pos && pos <= t.to)

/** A new three-column table under the cursor's line, its first header selected to type over in its cell (#311). */
export const insertTable: NoteCommand = ({ state, dispatch }) => insertBlock(state, dispatch, NEW_TABLE, [2, 10], true)

/** One formatting choice: a bar button or menu item, a `/` menu entry and maybe a shortcut, all running `run`. */
export interface FormatChoice {
  id: string
  label: string
  /** CodeMirror's name for the shortcut, and how the tooltip and help name it. */
  key?: string
  shortcut?: string
  /** More words the `/` menu matches. */
  also?: string
  run: (view: EditorView) => void
}

const choice = (id: string, label: string, run: NoteCommand | ((view: EditorView) => void), key?: string, also?: string): FormatChoice => ({
  id,
  label,
  key,
  shortcut: key?.replace('Mod', 'Ctrl').replace(/-/g, '+').replace(/\+(\w)$/, (_, k: string) => `+${k.toUpperCase()}`),
  also,
  run: (view) => void run(view),
})

export const HEADINGS: FormatChoice[] = [
  choice('h1', 'Heading 1', toggleHeading(1), 'Mod-1', 'title'),
  choice('h2', 'Heading 2', toggleHeading(2), 'Mod-2'),
  choice('h3', 'Heading 3', toggleHeading(3), 'Mod-3'),
  choice('p', 'Normal text', toggleHeading(0), 'Mod-0', 'paragraph'),
]
export const QUOTES: FormatChoice[] = [
  choice('quote', 'Quote', toggleQuote, 'Mod-Shift-.'),
  choice('note', 'Callout: Note', toggleCallout('note'), undefined, 'info'),
  choice('tip', 'Callout: Tip', toggleCallout('tip'), undefined, 'hint'),
  choice('warning', 'Callout: Warning', toggleCallout('warning'), undefined, 'danger secret'),
]
/** Bold to Task, the bar's plain buttons before Quote ▾. */
export const INLINE: FormatChoice[] = [
  choice('bold', 'Bold', toggleBold, 'Mod-b', 'strong'),
  choice('italic', 'Italic', toggleItalic, 'Mod-i', 'emphasis'),
  choice('list', 'Bullet list', toggleList, 'Mod-Shift-8', 'unordered'),
  choice('task', 'Task', toggleTask, 'Mod-l', 'todo checkbox tick'),
]
/** The event Add file… sends to the editor; NoteView answers it, as only it knows the Note's folder (#331). */
export const ADD_FILE_EVENT = 'note-add-file'
/** The bar's Image ▾ menu. */
export const IMAGES: FormatChoice[] = [
  choice('image', 'Image from Notes', (v: EditorView) => openNotePicker(v, 'embed'), undefined, 'picture embed'),
  choice('file', 'Add file…', (v: EditorView) => v.dom.dispatchEvent(new CustomEvent(ADD_FILE_EVENT)), undefined, 'image picture attach upload pdf computer'),
]
export const LINK = choice('link', 'Link to Note', (v: EditorView) => openNotePicker(v, 'link'), 'Mod-k', 'wikilink')
/** Table and Code: the bar's buttons after Image ▾. */
export const BLOCKS: FormatChoice[] = [choice('table', 'Table', insertTable), choice('code', 'Code', toggleCode, 'Mod-e')]
/** Link to Note, then Image ▾, then Table and Code: the bar's buttons after Quote ▾. */
const INSERTS: FormatChoice[] = [LINK, ...IMAGES, ...BLOCKS]
/** `/library` (#327): types `[[@` and lists the Library; in the `/` menu only. */
const LIBRARY = choice('library', 'Link to Library', (v: EditorView) => openNotePicker(v, 'library'), undefined, 'stat block spell monster condition lair')
const ALL = [...HEADINGS, ...INLINE, ...QUOTES, ...INSERTS, LIBRARY]

/** The formatting shortcuts, ahead of CodeMirror's own (its Ctrl+I selects the parent syntax). */
export const formatKeymap: KeyBinding[] = ALL.filter((f) => f.key).map((f) => ({ key: f.key, preventDefault: true, run: (v) => (f.run(v), true) }))

/** The help overlay's rows for the formatting shortcuts, read from the choices so the two never drift apart. */
export const formatHelp = (): HelpRow[] => ALL.filter((f) => f.shortcut).map((f) => ({ keys: `${f.shortcut} (Note)`, action: `${f.label}${f.id.startsWith('h') || f.id === 'p' ? '' : ' (again to undo it)'}` }))

/** Marks the empty line that holds the cursor, on which the style sheet draws "Type / for more" (#408): never in the text itself. */
export const slashHint = EditorView.decorations.compute(['doc', 'selection'], ({ doc, selection: { main } }) => {
  const line = doc.lineAt(main.head)
  return main.empty && !line.length ? Decoration.set(Decoration.line({ class: 'cm-slash-hint' }).range(line.from)) : Decoration.none
})

/** `/` and the words typed after it: one space between them, none right after the `/`. */
const SLASH = /\/(?:\w+(?: \w+)* ?)?$/

/** The `/` menu: `/` at a line's start or after a space, so `and/or` and paths stay text, then words to narrow it. */
export function slashMenu(ctx: CompletionContext): CompletionResult | null {
  const m = ctx.matchBefore(SLASH)
  if (!m || (m.from > ctx.state.doc.lineAt(m.from).from && !/\s/.test(ctx.state.sliceDoc(m.from - 1, m.from)))) return null
  return slashResult(m.from, m.text.slice(1))
}

function slashResult(from: number, query: string): CompletionResult | null {
  const q = query.toLowerCase()
  const hits = ALL.filter((f) => `${f.label} ${f.also ?? ''}`.toLowerCase().split(/[\s:]+/).some((_, i, words) => words.slice(i).join(' ').startsWith(q)))
  if (!hits.length) return null
  return {
    from,
    filter: false,
    options: hits.map(
      (f): Completion => ({
        label: f.label,
        detail: f.shortcut,
        section: 'Enter applies · type to narrow',
        apply: (view, _c, at, to) => {
          view.dispatch({ changes: { from: at, to } })
          f.run(view)
        },
      }),
    ),
    // Refilters itself as the DM types on; asking again would grey the list out meanwhile, and an Enter type a new line.
    update: (_current, at, to, c) => {
      const typed = c.state.sliceDoc(at, to)
      return at === from && new RegExp(`^${SLASH.source}`).test(typed) ? slashResult(from, typed.slice(1)) : null
    },
  }
}

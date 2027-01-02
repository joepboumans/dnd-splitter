import { autocompletion, closeCompletion, completionKeymap, completionStatus, currentCompletions, startCompletion, type Completion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete'
import { Prec, type Extension } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { libraryRefName, type LibraryEntry } from '../../../core/libraryRefs'
import { fileKind, resolveLink } from '../../../core/noteLinks'
import { noteName } from '../../../core/notePins'
import { fuzzyScore, headingsOf } from './noteMatch'

/** What the picker needs from the open Note (#310). */
export interface NoteCompletionHost {
  /** The open Note's path in the Notes folder. */
  path: string
  /** Every file in the Notes folder. */
  paths: () => readonly string[]
  /** Another Note's text, for its headings; null when it cannot be read. */
  readNote: (path: string) => Promise<string | null>
  /** What `[[@` lists (#327): the Library's Stat Blocks, Spells, Lair Actions and Conditions. */
  library?: () => readonly LibraryEntry[]
}

type Option = Completion & { inserted?: string }

const inTrash = (p: string) => p.startsWith('.trash/')
const isNote = (p: string) => fileKind(p) === 'Note'
const folderLabel = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : 'Notes folder')
/** How a wikilink names a file: a Note without `.md`, any other file with its extension. */
const linkName = (p: string) => (isNote(p) ? p.slice(0, -3) : p)

/** What goes between `[[` and `]]` for `path`: its name, or the shortest end of its path no other file shares. */
function linkTextFor(path: string, paths: readonly string[]): string {
  const others = paths.filter((p) => p !== path).map((p) => linkName(p).toLowerCase())
  const parts = linkName(path).split('/')
  for (let i = parts.length - 1; i > 0; i--) {
    const text = parts.slice(i).join('/')
    const low = text.toLowerCase()
    if (!others.some((o) => o === low || o.endsWith(`/${low}`))) return text
  }
  return linkName(path)
}

const HINT = { library: 'Enter inserts the Library reference', link: 'Enter inserts the link · type # after a name for its headings · @ first for the Library', embed: 'Enter inserts the embed', heading: 'Enter inserts the heading' }

/** The `[[` picker: Notes and Story Boards (Notes and images after `![[`), then a Note's headings after `#`; the Library after `[[@` (#327). */
export function noteLinkSource(host: NoteCompletionHost) {
  return async (ctx: CompletionContext): Promise<CompletionResult | null> => {
    const m = ctx.matchBefore(/!?\[\[[^[\]|]*$/)
    if (!m) return null
    const embed = m.text.startsWith('!')
    const start = m.from + (embed ? 3 : 2)
    const inner = m.text.slice(start - m.from)
    // Eat a `]]` already after the cursor, so picking never doubles it; read from the editor now, not this query's state.
    const insert = (text: string) => (view: EditorView, _c: Completion, from: number, to: number) =>
      view.dispatch({ changes: { from, to: view.state.sliceDoc(to, to + 2) === ']]' ? to + 2 : to, insert: `${text}]]` }, selection: { anchor: from + text.length + 2 } })
    const paths = host.paths().filter((p) => !inTrash(p))
    const bang = embed ? '!' : ''

    if (inner.startsWith('@')) {
      const entries = host.library?.() ?? []
      return fuzzyResult(start + 1, inner.slice(1), entries, (e) => e.name, (e) => {
        const text = libraryRefName(e, entries)
        return { label: e.name, detail: e.kind, inserted: `${bang}[[@${text}]]`, section: HINT.library, apply: insert(text) }
      })
    }

    const hash = inner.indexOf('#')
    if (hash >= 0) {
      const name = inner.slice(0, hash)
      const file = name ? resolveLink({ kind: 'wiki', target: name }, host.path, paths) : host.path
      if (!file || !isNote(file)) return null
      const text = file === host.path ? ctx.state.sliceDoc() : await host.readNote(file)
      if (text === null) return null
      return fuzzyResult(start + hash + 1, inner.slice(hash + 1), headingsOf(text), (h) => h, (h) => ({ label: h, inserted: `${bang}[[${name}#${h}]]`, section: HINT.heading, apply: insert(h) }))
    }

    const files = paths.filter((p) => ['Note', embed ? 'Image' : 'Story Board'].includes(fileKind(p)))
    return fuzzyResult(start, inner, files, noteName, (p) => {
      const text = linkTextFor(p, paths)
      return { label: noteName(p), detail: folderLabel(p), inserted: `${bang}[[${text}]]`, section: embed ? HINT.embed : HINT.link, apply: insert(text) }
    })
  }
}

/**
 * The items whose key fuzzily matches the typed query, best first (all of them for none). It refilters itself as the DM
 * types on: asking the source again would grey the list out meanwhile, and an Enter then would type a new line.
 */
function fuzzyResult<T>(from: number, query: string, items: readonly T[], key: (item: T) => string, option: (item: T) => Option): CompletionResult {
  const q = query.trim()
  const hits = !q
    ? items
    : items
        .map((item, i) => ({ item, i, score: fuzzyScore(q, key(item)) }))
        .filter((x) => x.score !== null)
        .sort((a, b) => b.score! - a.score! || a.i - b.i)
        .map((x) => x.item)
  return {
    from,
    filter: false,
    options: hits.map(option),
    update: (_current, at, to, ctx) => {
      const typed = ctx.state.sliceDoc(at, to)
      // A `#`, `|` or bracket ends this step, and so does `@` right after `[[`; the source answers what comes next.
      return at === from && /^[^[\]|#]*$/.test(typed) && !typed.startsWith('@') ? fuzzyResult(from, typed, items, key, option) : null
    },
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

/**
 * Opens the picker from outside the editor (the formatting bar's Link to Note and Image): types `[[` (or `![[` for an
 * embed) at the cursor and lists the files. With text selected, it links that text as written instead.
 */
export function openNotePicker(view: EditorView, kind: 'link' | 'embed' | 'library'): void {
  const open = kind === 'embed' ? '![[' : kind === 'library' ? '[[@' : '[['
  const { from, to } = view.state.selection.main
  const selected = view.state.sliceDoc(from, to)
  const insert = selected ? `${open}${selected}]]` : open
  view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length }, scrollIntoView: true })
  view.focus()
  if (!selected) startCompletion(view)
}

/**
 * The `[[` / `![[` / `#` picker for the Note editor. `more` (the `/` menu) is asked first, in the same source: a second
 * source would be asked again on every key while a list is open, greying it out so Enter types a new line.
 */
export function noteCompletion(host: NoteCompletionHost, more: ((ctx: CompletionContext) => CompletionResult | null)[] = []): Extension {
  const links = noteLinkSource(host)
  return [
    autocompletion({
      override: [(ctx) => more.reduce<CompletionResult | null>((found, source) => found ?? source(ctx), null) ?? links(ctx)],
      icons: false,
      // Ctrl+Space stays the Notes search (#294), so the default keymap is left out.
      defaultKeymap: false,
      addToOptions: [
        {
          position: 90,
          render: (c) => {
            const inserted = (c as Option).inserted
            if (!inserted) return null
            const s = document.createElement('span')
            s.className = 'cm-note-inserted'
            s.textContent = inserted
            return s
          },
        },
      ],
    }),
    Prec.highest(
      keymap.of([
        // Asked for by the last letter but not shown yet: there is no list for the Esc to close, so it goes on.
        {
          key: 'Escape',
          run: (view) => {
            if (completionStatus(view.state) === 'pending' && !currentCompletions(view.state).length) closeCompletion(view)
            return false
          },
        },
        ...completionKeymap.filter((b) => b.key !== 'Ctrl-Space'),
      ]),
    ),
    hashIntoLink,
  ]
}

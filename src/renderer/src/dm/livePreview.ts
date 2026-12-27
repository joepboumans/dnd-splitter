import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { syntaxTree } from '@codemirror/language'
import { EditorSelection, EditorState, Prec, type ChangeSpec, type Extension, type Range, type SelectionRange, type Text } from '@codemirror/state'
import { CheckIcon } from '@phosphor-icons/react'
import { Decoration, EditorView, ViewPlugin, WidgetType, keymap, type Command, type DecorationSet, type ViewUpdate } from '@codemirror/view'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { LibraryEntry } from '../../../core/libraryRefs'
import { isImagePath, parseLinks, type NoteLink } from '../../../core/noteLinks'
import { embedsNote } from './noteRender'

/**
 * The Note view's live preview (#298) for CodeMirror 6, Typora-like: Markdown renders in place from the Lezer tree,
 * also on the cursor line, and only the markers of the construct around the cursor show, small and faint. The
 * document is only ever changed by the DM's typing and the task tick, which swaps one character.
 */
export interface LivePreviewHost {
  /** The file a link points at in the Notes folder; null when it is missing. */
  resolve: (link: NoteLink) => string | null
  /** The URL of an image file in the Notes folder: '' while it loads. */
  imageUrl: (path: string) => string
  /** Follows a link the DM clicked; only called for links that resolve. */
  open: (link: NoteLink, path: string) => void
  /** Follows a link the DM Ctrl+clicked (in an Item window that is kept open, #394); without it Ctrl+click puts the cursor in the link. */
  openNew?: (link: NoteLink, path: string) => void
  /** The Library item a Library reference (#327) names; null when it is not in the Library. */
  library?: (link: NoteLink) => LibraryEntry | null
  /** Opens a Library item the DM clicked a reference to in the Library drawer. */
  openLibrary?: (entry: LibraryEntry) => void
}

/** Markdown with GFM tasks and strikethrough. */
export const livePreviewLanguage = markdown({ base: markdownLanguage })

const CALLOUT = /^(\s*>\s*)\[!(\w+)\]([+-]?)\s*/
const CHECK = renderToStaticMarkup(createElement(CheckIcon, { size: '100%', 'aria-hidden': true }))

/** Ticks or unticks the task whose `[ ]` / `[x]` has its middle character at `at`: that one character only. */
export const tickChange = (ticked: boolean, at: number): ChangeSpec => ({ from: at, to: at + 1, insert: ticked ? ' ' : 'x' })

/**
 * Keeps the Note's own line ending (CRLF or LF, by its first line break) on save; without it every line of a CRLF Note
 * would turn LF at the first keystroke. Read the text back with `state.sliceDoc()`, which joins lines with it.
 * shortcut: a Note mixing CRLF and LF keeps the first kind as line breaks and the other inside lines; fine unless a DM hits one.
 */
export const keepLineEndings = (text: string): Extension => (/\r?\n/.exec(text)?.[0] === '\r\n' ? EditorState.lineSeparator.of('\r\n') : [])

/** The link (wikilink or Markdown link) holding the cursor at `pos`, or null. */
export function linkAt(state: EditorState, pos: number): NoteLink | null {
  const line = state.doc.lineAt(pos)
  return parseLinks(line.text).find((l) => line.from + l.start <= pos && pos <= line.from + l.start + l.text.length) ?? null
}

/** Where the heading named `name` starts (Markdown `#` headings, without case), or null. */
export function headingPosition(doc: string, name: string): number | null {
  const wanted = name.trim().toLowerCase()
  let at = 0
  for (const line of doc.split('\n')) {
    const m = /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(line)
    if (m && m[1].toLowerCase() === wanted) return at
    at += line.length + 1
  }
  return null
}

class TickWidget extends WidgetType {
  /** `label`: the task's text, so the button keeps its name and `aria-pressed` gives the state. */
  constructor(readonly ticked: boolean, readonly at: number, readonly label: string) {
    super()
  }
  eq(o: TickWidget) {
    return o.ticked === this.ticked && o.at === this.at && o.label === this.label
  }
  toDOM(view: EditorView) {
    const b = document.createElement('button')
    b.className = 'toggle icon cm-lp-tick'
    b.setAttribute('aria-pressed', String(this.ticked))
    b.setAttribute('aria-label', this.label || 'Task')
    b.innerHTML = this.ticked ? CHECK : ''
    b.onmousedown = (e) => e.preventDefault()
    b.onclick = () => view.dispatch({ changes: tickChange(this.ticked, this.at) })
    return b
  }
  ignoreEvent() {
    return true
  }
}

class TextWidget extends WidgetType {
  constructor(readonly text: string, readonly cls: string, readonly href?: string) {
    super()
  }
  eq(o: TextWidget) {
    return o.text === this.text && o.cls === this.cls && o.href === this.href
  }
  toDOM() {
    const s = document.createElement('span')
    s.className = this.cls
    s.textContent = this.text
    if (this.href) {
      s.dataset.lpHref = this.href
      s.setAttribute('role', 'link')
    }
    return s
  }
  ignoreEvent() {
    return false
  }
}

class ImageWidget extends WidgetType {
  /** `url` null: no such image in the Notes folder. */
  constructor(readonly url: string | null, readonly alt: string) {
    super()
  }
  eq(o: ImageWidget) {
    return o.url === this.url && o.alt === this.alt
  }
  toDOM() {
    if (this.url === null) return new TextWidget(`Missing image: ${this.alt}`, 'cm-lp-missing').toDOM()
    const img = document.createElement('img')
    img.className = 'cm-lp-image'
    if (this.url) img.src = this.url
    img.alt = this.alt
    return img
  }
}

type SyntaxNode = ReturnType<ReturnType<typeof syntaxTree>['resolve']>

/** How much room the mark of a list item takes, in em: a bullet, a task's tick, or a number by its length. */
const markRoom = (item: SyntaxNode): number => {
  if (item.getChild('Task')) return 1.7
  const mark = item.getChild('ListMark')
  const length = mark ? mark.to - mark.from : 1
  return length > 1 ? 0.6 * length + 0.1 : 1.25
}

/** The `>` marks a line starts with, and the space after each. */
const QUOTES = /^(?:\s*>\s?)*/
const quoteDepth = (line: string) => QUOTES.exec(line)![0].split('>').length - 1

/**
 * Whether line `n` is the small gap under a heading (#406): a blank line right under it, with a line below. In a quote or
 * callout a line with only its `>` is blank too, but not where a quote starts under a heading outside it.
 */
function isGap(state: EditorState, n: number): boolean {
  const { doc } = state
  if (n < 2 || n >= doc.lines) return false
  const [above, { text }] = [doc.line(n - 1), doc.line(n)]
  if (text.replace(QUOTES, '').trim() || quoteDepth(text) > quoteDepth(above.text)) return false
  let heading = false
  syntaxTree(state).iterate({ from: above.from, to: above.to, enter: (node) => void (heading ||= node.name.startsWith('ATXHeading')) })
  return heading
}

/**
 * ↑/↓ stop at the small gap under a heading: CodeMirror looks half a line of text further, which is past it. The move can
 * pass other lines before the gap, such as those of a table.
 */
const ontoGap = (by: 1 | -1, extend: boolean): Command => (view) => {
  const { state } = view
  const main = state.selection.main
  if (state.selection.ranges.length > 1 || (!extend && !main.empty)) return false
  const to = view.moveVertically(main, by > 0)
  const end = state.doc.lineAt(to.head).number
  let n = state.doc.lineAt(main.head).number + by
  while ((end - n) * by > 0 && !isGap(state, n)) n += by
  if ((end - n) * by <= 0) return false
  const gap = state.doc.line(n)
  // After the `>` of a quote, so what is typed is in it.
  const head = gap.from + QUOTES.exec(gap.text)![0].length
  const at = extend ? EditorSelection.range(main.anchor, head, to.goalColumn) : EditorSelection.cursor(head, 1, undefined, to.goalColumn)
  view.dispatch({ selection: EditorSelection.create([at]), scrollIntoView: true, userEvent: 'select' })
  return true
}

/** A line of a list item, set in by `lead` em; `hang`: how far its first row reaches back out, for what stands before its text. */
const listLine = (at: number, lead: number, hang: number) =>
  Decoration.line({ class: 'cm-lp-li', attributes: { style: `--lead: ${lead.toFixed(2)}em; --hang: ${hang.toFixed(2)}em` } }).range(at)

/** A box of `width` em around what stands before a list item's text; `back`: it reaches back out by its own width, so it takes no room. */
const leadBox = (from: number, to: number, width: number, back = false) => {
  const em = `${width.toFixed(2)}em`
  // `inclusiveStart`: else a bullet or tick at its start would stand before it instead of in it.
  return Decoration.mark({ class: 'cm-lp-lead', attributes: { style: `width: ${em}${back ? `; margin-left: -${em}` : ''}` }, inclusiveStart: true }).range(from, to)
}

/** The paragraphs of a list item, also those in a quote in it. Not those in a callout, whose title has no room to set in. */
const paragraphs = (doc: Text, node: SyntaxNode): SyntaxNode[] => [
  ...node.getChildren('Paragraph'),
  ...node.getChildren('Task'),
  ...node.getChildren('Blockquote').flatMap((quote) => (CALLOUT.test(doc.lineAt(quote.from).text) ? [] : paragraphs(doc, quote))),
]

/**
 * Hangs a list item's lines from its text (#406): the lines are set in by the room of its mark and of those of the items
 * around it, and what stands before the text on a line gets boxes of just that width: the spaces and the mark take the
 * room, the `>` of a quote takes none. `shown` says whether the `>` on a line show.
 */
function listItemLook(doc: Text, item: SyntaxNode, shown: (pos: number) => boolean): Range<Decoration>[] {
  const listMark = item.getChild('ListMark')
  if (!listMark) return []
  const out: Range<Decoration>[] = []
  const ownRoom = markRoom(item)
  let outerRoom = 0
  for (let up = item.parent; up; up = up.parent) if (up.name === 'ListItem') outerRoom += markRoom(up)
  const totalRoom = outerRoom + ownRoom
  /** Boxes the spaces and `>` between `from` and `to`: the last spaces take `room`. Whether there were any. */
  const boxBefore = (from: number, to: number, room: number): boolean => {
    const parts = [...doc.sliceString(from, to).matchAll(/(?:>\s?)+|\s+/g)]
    const spaces = parts.filter(({ 0: part }) => part[0] !== '>')
    for (const part of parts) {
      const [start, end] = [from + part.index, from + part.index + part[0].length]
      if (part[0][0] !== '>') out.push(leadBox(start, end, part === spaces[spaces.length - 1] ? room : 0))
      else if (shown(start)) out.push(leadBox(start, end, 0.75 * quoteDepth(part[0]), true))
    }
    return spaces.length > 0
  }
  const first = doc.lineAt(listMark.from)
  out.push(listLine(first.from, totalRoom, totalRoom))
  // An item right behind another's mark (`- - text`) has that one's boxes before it.
  if (/^[\s>]*$/.test(doc.sliceString(first.from, listMark.from))) boxBefore(first.from, listMark.from, outerRoom)
  const marksEnd = (item.getChild('Task')?.getChild('TaskMarker') ?? listMark).to
  const [spaces, quotes] = /^\s*((?:>\s?)*)/.exec(doc.sliceString(marksEnd, first.to))!
  const quote = marksEnd + spaces.length - quotes.length
  if (listMark.from < quote) out.push(leadBox(listMark.from, quote, ownRoom))
  boxBefore(quote, marksEnd + spaces.length, 0)
  for (const paragraph of paragraphs(doc, item)) {
    for (let n = Math.max(doc.lineAt(paragraph.from).number, first.number + 1); n <= doc.lineAt(paragraph.to).number; n++) {
      const { from, text } = doc.line(n)
      const hangs = boxBefore(from, from + /^[\s>]*/.exec(text)![0].length, totalRoom)
      out.push(listLine(from, totalRoom, hangs ? totalRoom : 0))
    }
  }
  return out
}

/**
 * The live preview's decorations for `state`, with the cursor (or selection) at `cursor`; none when the editor is not
 * focused, so the whole Note reads rendered. `visible` limits the work to what is on screen.
 */
export function previewDecorations(
  state: EditorState,
  cursor: readonly SelectionRange[],
  host: Pick<LivePreviewHost, 'resolve' | 'imageUrl' | 'library'>,
  visible: readonly { from: number; to: number }[] = [{ from: 0, to: state.doc.length }],
): Range<Decoration>[] {
  const doc = state.doc
  const near = (from: number, to: number) => cursor.some((r) => r.from <= to && r.to >= from)
  const onLine = (pos: number) => {
    const l = doc.lineAt(pos)
    return near(l.from, l.to)
  }
  const out: Range<Decoration>[] = []
  const hide = (from: number, to: number) => from < to && out.push(Decoration.replace({}).range(from, to))
  const line = (pos: number, cls: string, attributes?: Record<string, string>) => out.push(Decoration.line({ class: cls, attributes }).range(doc.lineAt(pos).from))
  const mark = (from: number, to: number, cls: string, attributes?: Record<string, string>) => from < to && out.push(Decoration.mark({ class: cls, attributes }).range(from, to))
  const widget = (from: number, to: number, w: WidgetType) => out.push(Decoration.replace({ widget: w }).range(from, to))
  // A hidden marker takes the space after it too (`# `, `> `), but never the line break.
  const withSpace = (to: number) => (doc.sliceString(to, to + 1) === ' ' ? to + 1 : to)
  /** A syntax marker: faint while its construct holds the cursor, gone otherwise. */
  const marker = (from: number, to: number, show: boolean, space = false) => (show ? mark(from, to, 'cm-lp-mark') : hide(from, space ? withSpace(to) : to))
  const image = (link: NoteLink | undefined, alt: string, from: number, to: number) => {
    const path = link ? host.resolve(link) : null
    widget(from, to, new ImageWidget(path && isImagePath(path) ? host.imageUrl(path) : null, alt))
  }

  for (const { from, to } of visible) {
    syntaxTree(state).iterate({
      from,
      to,
      enter: (node) => {
        const name = node.name
        const heading = /^ATXHeading(\d)$/.exec(name)
        if (heading) {
          line(node.from, `cm-lp-h cm-lp-h${heading[1]}`, { role: 'heading', 'aria-level': heading[1] })
          const under = doc.lineAt(node.from).number + 1
          if (isGap(state, under)) line(doc.line(under).from, 'cm-lp-gap')
          return
        }
        switch (name) {
          case 'HeaderMark':
            if (node.node.parent?.name.startsWith('ATXHeading')) marker(node.from, node.to, onLine(node.from), true)
            return
          case 'Emphasis':
          case 'StrongEmphasis':
          case 'Strikethrough': {
            mark(node.from, node.to, name === 'Emphasis' ? 'cm-lp-em' : name === 'Strikethrough' ? 'cm-lp-strike' : 'cm-lp-strong')
            const show = near(node.from, node.to)
            node.node.getChildren(name === 'Strikethrough' ? 'StrikethroughMark' : 'EmphasisMark').forEach((m) => marker(m.from, m.to, show))
            return
          }
          case 'InlineCode': {
            mark(node.from, node.to, 'cm-lp-code-inline')
            const show = near(node.from, node.to)
            node.node.getChildren('CodeMark').forEach((m) => marker(m.from, m.to, show))
            return false
          }
          case 'FencedCode': {
            const first = doc.lineAt(node.from)
            const last = doc.lineAt(node.to)
            for (let n = first.number; n <= last.number; n++) {
              line(doc.line(n).from, `cm-lp-codeblock${n === first.number ? ' cm-lp-codeblock-first' : ''}${n === last.number ? ' cm-lp-codeblock-last' : ''}`)
            }
            if (near(node.from, node.to)) {
              mark(first.from, first.to, 'cm-lp-mark')
              if (last.number !== first.number) mark(last.from, last.to, 'cm-lp-mark')
            } else {
              widget(first.from, first.to, new TextWidget(first.text.replace(/^\s*(```|~~~)/, '').trim(), 'cm-lp-codelang'))
              if (last.number !== first.number) hide(last.from, last.to)
            }
            return false
          }
          case 'Link': {
            // The `[…]` inside a `[[wikilink]]`, drawn by the wikilink pass below.
            if (doc.sliceString(node.from - 1, node.from) === '[' && doc.sliceString(node.to, node.to + 1) === ']') return false
            const marks = node.node.getChildren('LinkMark')
            if (marks.length < 2) return
            const label = { from: marks[0].to, to: marks[1].from }
            const show = near(node.from, node.to)
            const source = doc.sliceString(node.from, node.to)
            const link = parseLinks(source)[0]
            const resolved = link ? host.resolve(link) !== null : false
            // A web link shows as text: the drawer cannot open a browser. Inside the link it is text to edit, not a click target.
            const cls = !link ? 'cm-lp-external' : resolved ? 'cm-lp-link' : 'cm-lp-link cm-lp-missing'
            mark(label.from, label.to, cls, resolved && !show ? { 'data-lp-href': source, role: 'link' } : undefined)
            marker(node.from, label.from, show)
            marker(label.to, node.to, show)
            return false
          }
          case 'Image': {
            // `![[name]]` is an embed, drawn by the wikilink pass below.
            if (doc.sliceString(node.from, node.from + 3) === '![[') return false
            if (near(node.from, node.to)) {
              mark(node.from, node.to, 'cm-lp-mark')
              return false
            }
            const source = doc.sliceString(node.from, node.to)
            const link = parseLinks(source)[0]
            image(link, link?.alias || link?.target || source, node.from, node.to)
            return false
          }
          case 'Blockquote': {
            const first = doc.lineAt(node.from)
            const callout = CALLOUT.exec(first.text)
            for (let n = first.number; n <= doc.lineAt(node.to).number; n++) {
              line(doc.line(n).from, callout ? `cm-lp-callout cm-lp-callout-${callout[2].toLowerCase()}${n === first.number ? ' cm-lp-callout-title' : ''}` : 'cm-lp-quote')
            }
            if (callout) {
              const end = first.from + callout[0].length
              const title = first.text.slice(callout[0].length).trim()
              if (onLine(first.from)) mark(first.from, end, 'cm-lp-mark')
              else widget(first.from, end, new TextWidget(title ? '' : callout[2][0].toUpperCase() + callout[2].slice(1).toLowerCase(), 'cm-lp-callout-label'))
            }
            return
          }
          case 'QuoteMark':
            // A callout's first line is handled whole by its Blockquote.
            if (CALLOUT.test(doc.lineAt(node.from).text) && doc.lineAt(node.from).from === doc.lineAt(node.node.parent!.from).from) return
            marker(node.from, node.to, onLine(node.from), true)
            return
          case 'ListItem':
            out.push(...listItemLook(doc, node.node, onLine))
            return
          case 'ListMark': {
            const bullet = /^[-*+]$/.test(doc.sliceString(node.from, node.to))
            if (node.node.parent?.getChild('Task')) hide(node.from, withSpace(node.to))
            else if (bullet && !near(node.from, withSpace(node.to))) widget(node.from, node.to, new TextWidget('•', 'cm-lp-bullet'))
            else mark(node.from, node.to, bullet ? 'cm-lp-mark' : 'cm-lp-listmark')
            return
          }
          case 'TaskMarker': {
            const ticked = /x/i.test(doc.sliceString(node.from, node.to))
            widget(node.from, node.to, new TickWidget(ticked, node.from + 1, doc.sliceString(node.to, doc.lineAt(node.to).to).trim()))
            if (ticked) mark(withSpace(node.to), doc.lineAt(node.to).to, 'cm-lp-done')
            return
          }
          case 'HorizontalRule':
            line(node.from, 'cm-lp-hr')
            marker(node.from, node.to, onLine(node.from))
            return
        }
      },
    })
    // Wikilinks and embeds are not in the Lezer grammar: find them per visible line.
    for (let pos = from; pos <= to; ) {
      const l = doc.lineAt(pos)
      for (const link of parseLinks(l.text)) {
        if (link.kind === 'markdown') continue
        const start = l.from + link.start
        const end = start + link.text.length
        const embedded = link.embed ? host.resolve(link) : null
        // `![[rules.pdf]]`, a file the app can't show in place, reads as a link that opens it (#369).
        const opensFile = link.kind === 'wiki' && !!embedded && !isImagePath(embedded) && !embedsNote(link, embedded)
        if (link.embed && !opensFile) {
          // An Embed of a Note is drawn by noteEmbeds (#312).
          if (embedsNote(link, embedded)) continue
          if (near(start, end)) mark(start, end, 'cm-lp-mark')
          else image(link, link.alias ?? link.target, start, end)
          continue
        }
        const { text, cls, missing } = shownLink(host, link)
        if (near(start, end)) {
          // `[[`, `]]` and an alias's `target|` go faint; the shown name keeps its link look.
          const shownFrom = link.alias !== undefined ? end - 2 - link.alias.length : start + (link.embed ? 3 : 2)
          mark(start, shownFrom, 'cm-lp-mark')
          mark(shownFrom, end - 2, cls)
          mark(end - 2, end, 'cm-lp-mark')
        } else {
          widget(start, end, new TextWidget(text, cls, missing ? undefined : link.text))
        }
      }
      pos = l.to + 1
    }
  }
  return out
}

/** What a rendered wikilink or Library reference shows, and its classes; `missing` when it leads nowhere. */
export function shownLink(host: Pick<LivePreviewHost, 'resolve' | 'library'>, link: NoteLink): { text: string; cls: string; missing: boolean } {
  const entry = link.kind === 'library' ? (host.library?.(link) ?? null) : null
  const missing = (link.kind === 'library' ? entry : host.resolve(link)) === null
  return {
    text: link.alias ?? entry?.name ?? (link.target ? link.target + (link.heading ? ` › ${link.heading}` : '') : (link.heading ?? '')),
    cls: missing ? 'cm-lp-link cm-lp-missing' : 'cm-lp-link cm-lp-wikilink',
    missing,
  }
}

/** Follows a rendered link the DM pressed on, with Ctrl anew; false when it leads nowhere or Ctrl+click is for editing it. */
export function followLink(host: LivePreviewHost, link: NoteLink, e: MouseEvent): boolean {
  const mod = e.ctrlKey || e.metaKey
  if (mod && !host.openNew) return false
  const entry = link.kind === 'library' && host.library?.(link)
  if (entry && host.openLibrary) {
    e.preventDefault()
    host.openLibrary(entry)
    return true
  }
  const path = host.resolve(link)
  if (!path) return false
  e.preventDefault()
  ;(mod ? host.openNew! : host.open)(link, path)
  return true
}

/** The live preview: Markdown, the decorations, and link clicks. */
export function livePreview(host: LivePreviewHost): Extension {
  const build = (view: EditorView) => Decoration.set(previewDecorations(view.state, view.hasFocus ? view.state.selection.ranges : [], host, view.visibleRanges), true)
  return [
    livePreviewLanguage,
    Prec.high(
      keymap.of([
        { key: 'ArrowDown', run: ontoGap(1, false), shift: ontoGap(1, true) },
        { key: 'ArrowUp', run: ontoGap(-1, false), shift: ontoGap(-1, true) },
      ]),
    ),
    ViewPlugin.fromClass(
      class {
        decorations: DecorationSet
        constructor(view: EditorView) {
          this.decorations = build(view)
        }
        update(u: ViewUpdate) {
          // Any transaction, so an image that finished loading (an empty dispatch) is drawn.
          if (u.transactions.length || u.viewportChanged || u.focusChanged || syntaxTree(u.startState) !== syntaxTree(u.state)) this.decorations = build(u.view)
        }
      },
      {
        decorations: (v) => v.decorations,
        eventHandlers: {
          mousedown(e) {
            const a = (e.target as HTMLElement).closest('[data-lp-href]') as HTMLElement | null
            // A plain click follows a rendered link; Ctrl+click opens it anew, or puts the cursor in it to edit. A link holding the cursor carries no href.
            const link = a && parseLinks(a.dataset.lpHref!)[0]
            return !!link && followLink(host, link, e)
          },
        },
      },
    ),
  ]
}

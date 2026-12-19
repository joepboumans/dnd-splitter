// PROTOTYPE (notes live preview): an Obsidian-style live preview for CodeMirror 6. Throwaway, branch prototype/notes-live-preview.
// Markdown renders in place from the Lezer tree; the raw syntax shows only on the lines the selection touches.
// The document is never changed except by the DM's typing and the task tick (which swaps one character).
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { syntaxTree } from '@codemirror/language'
import type { Extension, Range } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view'

export interface LivePreviewHost {
  /** Opens a `[[wikilink]]` target or a Markdown link's URL. */
  open: (target: string) => void
  /** The URL of an image named in `![[name]]` or `![alt](name)`, or null when there is none. */
  imageUrl: (name: string) => string | null
  /** Whether a wikilink target names a Note that exists (others show as missing). */
  exists: (target: string) => boolean
}

const WIKILINK = /(!?)\[\[([^\]|#]+)(#[^\]|]*)?(?:\|([^\]]+))?\]\]/g
const CALLOUT = /^(\s*>\s*)\[!(\w+)\]([+-]?)\s*/
const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`
const CHECK = svg('<path d="M20 6 9 17l-5-5"/>')
const SQUARE = svg('<rect width="18" height="18" x="3" y="3" rx="2"/>')

class TickWidget extends WidgetType {
  constructor(readonly ticked: boolean, readonly at: number) { super() }
  eq(o: TickWidget) { return o.ticked === this.ticked && o.at === this.at }
  toDOM(view: EditorView) {
    const b = document.createElement('button')
    b.className = 'toggle icon cm-lp-tick'
    b.setAttribute('aria-pressed', String(this.ticked))
    b.setAttribute('aria-label', this.ticked ? 'Done, untick' : 'Not done, tick')
    b.innerHTML = this.ticked ? CHECK : SQUARE
    b.onmousedown = (e) => e.preventDefault()
    b.onclick = () => view.dispatch({ changes: { from: this.at, to: this.at + 1, insert: this.ticked ? ' ' : 'x' } })
    return b
  }
  ignoreEvent() { return true }
}

class TextWidget extends WidgetType {
  constructor(readonly text: string, readonly cls: string, readonly target?: string) { super() }
  eq(o: TextWidget) { return o.text === this.text && o.cls === this.cls && o.target === this.target }
  toDOM() {
    const s = document.createElement('span')
    s.className = this.cls
    s.textContent = this.text
    if (this.target) s.dataset.lpHref = this.target
    return s
  }
  ignoreEvent() { return false }
}

class ImageWidget extends WidgetType {
  constructor(readonly url: string | null, readonly alt: string) { super() }
  eq(o: ImageWidget) { return o.url === this.url && o.alt === this.alt }
  toDOM() {
    if (!this.url) return new TextWidget(`Missing image: ${this.alt}`, 'cm-lp-missing').toDOM()
    const img = document.createElement('img')
    img.className = 'cm-lp-image'
    img.src = this.url
    img.alt = this.alt
    return img
  }
}

/** The line numbers the selection touches: their syntax shows raw. */
function activeLines(view: EditorView): Set<number> {
  const { state } = view
  const lines = new Set<number>()
  // Unfocused, the whole Note reads rendered.
  if (!view.hasFocus) return lines
  for (const r of state.selection.ranges) {
    const a = state.doc.lineAt(r.from).number, b = state.doc.lineAt(r.to).number
    for (let n = a; n <= b; n++) lines.add(n)
  }
  return lines
}

function build(view: EditorView, host: LivePreviewHost): DecorationSet {
  const { state } = view
  const doc = state.doc
  const active = activeLines(view)
  const onActive = (pos: number) => active.has(doc.lineAt(pos).number)
  const spanActive = (from: number, to: number) => {
    for (let n = doc.lineAt(from).number; n <= doc.lineAt(to).number; n++) if (active.has(n)) return true
    return false
  }
  const out: Range<Decoration>[] = []
  const hide = (from: number, to: number) => from < to && out.push(Decoration.replace({}).range(from, to))
  const line = (pos: number, cls: string) => out.push(Decoration.line({ class: cls }).range(doc.lineAt(pos).from))
  const mark = (from: number, to: number, cls: string, attrs?: Record<string, string>) => from < to && out.push(Decoration.mark({ class: cls, attributes: attrs }).range(from, to))
  // A hidden mark takes the space after it too (`# `, `> `), but never the line break.
  const hideWithSpace = (from: number, to: number) => hide(from, doc.sliceString(to, to + 1) === ' ' ? to + 1 : to)

  for (const { from, to } of view.visibleRanges) {
    syntaxTree(state).iterate({
      from, to,
      enter: (node) => {
        const name = node.name
        const heading = /^ATXHeading(\d)$/.exec(name)
        if (heading) { line(node.from, `cm-lp-h cm-lp-h${heading[1]}`); return }
        switch (name) {
          case 'HeaderMark':
            if (node.node.parent?.name.startsWith('ATXHeading') && !onActive(node.from)) hideWithSpace(node.from, node.to)
            return
          case 'Emphasis': mark(node.from, node.to, 'cm-lp-em'); return
          case 'StrongEmphasis': mark(node.from, node.to, 'cm-lp-strong'); return
          case 'Strikethrough': mark(node.from, node.to, 'cm-lp-strike'); return
          case 'EmphasisMark': case 'StrikethroughMark':
            if (!onActive(node.from)) hide(node.from, node.to)
            return
          case 'InlineCode':
            mark(node.from, node.to, 'cm-lp-code-inline')
            if (!onActive(node.from)) node.node.getChildren('CodeMark').forEach((m) => hide(m.from, m.to))
            return false
          case 'FencedCode': {
            const first = doc.lineAt(node.from), last = doc.lineAt(node.to)
            const open = spanActive(node.from, node.to)
            for (let n = first.number; n <= last.number; n++) {
              const l = doc.line(n)
              line(l.from, `cm-lp-codeblock${n === first.number ? ' cm-lp-codeblock-first' : ''}${n === last.number ? ' cm-lp-codeblock-last' : ''}`)
            }
            if (!open) {
              const lang = doc.sliceString(first.from, first.to).replace(/^\s*(```|~~~)/, '').trim()
              out.push(Decoration.replace({ widget: new TextWidget(lang, 'cm-lp-codelang') }).range(first.from, first.to))
              if (last.number !== first.number) hide(last.from, last.to)
            }
            return false
          }
          case 'Link': {
            const text = node.node.getChildren('LinkMark')
            const url = node.node.getChild('URL')
            if (text.length < 2) return
            const label = { from: text[0].to, to: text[1].from }
            const raw = onActive(node.from)
            mark(label.from, label.to, 'cm-lp-link', url && !raw ? { 'data-lp-href': doc.sliceString(url.from, url.to) } : undefined)
            if (!raw) { hide(node.from, label.from); hide(label.to, node.to) }
            return false
          }
          case 'Image': {
            // `![[name]]` is an embed, drawn by the wikilink pass below.
            if (onActive(node.from) || doc.sliceString(node.from, node.from + 3) === '![[') return false
            const marks = node.node.getChildren('LinkMark')
            const url = node.node.getChild('URL')
            const alt = marks.length >= 2 ? doc.sliceString(marks[0].to, marks[1].from) : ''
            const src = url ? doc.sliceString(url.from, url.to) : ''
            out.push(Decoration.replace({ widget: new ImageWidget(host.imageUrl(src) ?? (/^https?:/.test(src) ? src : null), alt || src) }).range(node.from, node.to))
            return false
          }
          case 'Blockquote': {
            const first = doc.lineAt(node.from)
            const callout = CALLOUT.exec(first.text)
            for (let n = first.number; n <= doc.lineAt(node.to).number; n++) {
              const l = doc.line(n)
              line(l.from, callout ? `cm-lp-callout cm-lp-callout-${callout[2].toLowerCase()}${n === first.number ? ' cm-lp-callout-title' : ''}` : 'cm-lp-quote')
            }
            if (callout && !active.has(first.number)) {
              const end = first.from + callout[0].length
              const title = first.text.slice(callout[0].length).trim()
              out.push(Decoration.replace({ widget: new TextWidget(title ? '' : callout[2][0].toUpperCase() + callout[2].slice(1).toLowerCase(), 'cm-lp-callout-label') }).range(first.from, end))
            }
            return
          }
          case 'QuoteMark':
            if (!onActive(node.from) && !(CALLOUT.test(doc.lineAt(node.from).text) && doc.lineAt(node.from).from === doc.lineAt(node.node.parent!.from).from)) hideWithSpace(node.from, node.to)
            return
          case 'ListMark': {
            const item = node.node.parent
            const task = item?.getChild('Task')
            const bullet = /^[-*+]$/.test(doc.sliceString(node.from, node.to))
            if (task) { hideWithSpace(node.from, node.to); return }
            if (bullet && !onActive(node.from)) out.push(Decoration.replace({ widget: new TextWidget('•', 'cm-lp-bullet') }).range(node.from, node.to))
            else mark(node.from, node.to, 'cm-lp-listmark')
            return
          }
          case 'TaskMarker': {
            const ticked = /x/i.test(doc.sliceString(node.from, node.to))
            out.push(Decoration.replace({ widget: new TickWidget(ticked, node.from + 1) }).range(node.from, node.to))
            if (ticked) mark(node.to, doc.lineAt(node.to).to, 'cm-lp-done')
            return
          }
          case 'HorizontalRule':
            line(node.from, 'cm-lp-hr')
            if (!onActive(node.from)) hide(node.from, node.to)
            return
        }
      },
    })
    // Wikilinks and embeds are not in the Lezer grammar: find them per visible line.
    for (let pos = from; pos <= to;) {
      const l = doc.lineAt(pos)
      for (const m of l.text.matchAll(WIKILINK)) {
        const start = l.from + m.index!, end = start + m[0].length
        const [, bang, target, heading, alias] = m
        if (bang) {
          if (!active.has(l.number)) out.push(Decoration.replace({ widget: new ImageWidget(host.imageUrl(target.trim()), alias ?? target) }).range(start, end))
          continue
        }
        const cls = host.exists(target.trim()) ? 'cm-lp-link cm-lp-wikilink' : 'cm-lp-link cm-lp-missing'
        if (active.has(l.number)) mark(start, end, cls)
        else out.push(Decoration.replace({ widget: new TextWidget(alias ?? target + (heading ? ` › ${heading.slice(1)}` : ''), cls, target.trim()) }).range(start, end))
      }
      pos = l.to + 1
    }
  }
  return Decoration.set(out, true)
}

/** The live preview: Markdown (with GFM tasks and strikethrough), the decorations, and link clicks. */
export function livePreview(host: LivePreviewHost): Extension {
  return [
    markdown({ base: markdownLanguage }),
    ViewPlugin.fromClass(class {
      decorations: DecorationSet
      constructor(view: EditorView) { this.decorations = build(view, host) }
      update(u: ViewUpdate) {
        if (u.docChanged || u.viewportChanged || u.selectionSet || u.focusChanged || syntaxTree(u.startState) !== syntaxTree(u.state)) this.decorations = build(u.view, host)
      }
    }, {
      decorations: (v) => v.decorations,
      eventHandlers: {
        mousedown(e) {
          const a = (e.target as HTMLElement).closest('[data-lp-href]') as HTMLElement | null
          // A plain click opens a rendered link; Ctrl+click puts the cursor in it to edit. Raw lines carry no link.
          if (!a || e.ctrlKey || e.metaKey) return false
          e.preventDefault()
          host.open(a.dataset.lpHref!)
          return true
        },
      },
    }),
  ]
}

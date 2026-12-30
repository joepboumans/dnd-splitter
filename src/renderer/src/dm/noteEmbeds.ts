import { EditorSelection, Prec, StateEffect, StateField, type EditorState, type Extension, type Range } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin, WidgetType, closeHoverTooltips, hasHoverTooltips, hoverTooltip, keymap, type DecorationSet } from '@codemirror/view'
import { noteSection, parseFrontMatter } from '../../../core/noteEmbeds'
import { resolveLibraryRef, type LibraryEntry } from '../../../core/libraryRefs'
import { isImagePath, parseLinks, resolveLink } from '../../../core/noteLinks'
import { libraryCardHtml } from './libraryCard'
import { linkAt } from './livePreview'
import { shownName } from './noteFiles'
import { embedHtml, embedsNote, imageHtml, libraryHtml, propertiesHtml, renderNote } from './noteRender'

/**
 * Embeds (`![[Note]]`, `![[Note#Heading]]`), the properties table and Link previews (#312) in the Note view's live
 * preview. An Embed is a framed, read-only block; its Note's text is read once and again whenever the app window gets
 * focus, so an Embed follows edits made in Obsidian. Edits in the app reach it too: they are saved from an Item window,
 * which mounts the Note view anew on coming back. The open Note itself is read from the editor, live.
 */
export interface NoteEmbedsHost {
  /** The open Note's path. */
  path: string
  /** Every file in the Notes folder. */
  paths: () => readonly string[]
  readNote: (path: string) => Promise<string | null>
  /** The URL of an image file in the Notes folder: '' while it loads. */
  imageUrl: (path: string) => string
  open: (path: string, heading?: string) => void
  /** Makes a Note an Embed names but that is not there, and opens it. */
  create: (path: string) => void
  /** What Library references (#327) name: their Embeds show the item's card, a hover its card too. */
  library: () => readonly LibraryEntry[]
  /** Opens a Library reference's item in an Item window, from a link inside an Embed. */
  openLibrary: (entry: LibraryEntry) => void
}

/** Closes the Link preview shown in the Note in `box`; false when there is none. */
export function closeLinkPreview(box: HTMLElement): boolean {
  const editor = box.querySelector<HTMLElement>('.cm-editor')
  const view = editor && EditorView.findFromDOM(editor)
  if (!view || !hasHoverTooltips(view.state)) return false
  view.dispatch({ effects: closeHoverTooltips })
  return true
}

const setFocus = StateEffect.define<boolean>()
const redraw = StateEffect.define<null>()

const focusField = StateField.define<boolean>({
  create: () => false,
  update: (focused, tr) => tr.effects.reduce((f, e) => (e.is(setFocus) ? e.value : f), focused),
})

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const unescapeAttr = (s: string) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')

class HtmlWidget extends WidgetType {
  readonly urls: string[]
  constructor(readonly html: string, readonly cls: string, readonly host: NoteEmbedsHost) {
    super()
    // Images load as blob URLs: part of the widget, so it is drawn again once they are in.
    this.urls = [...html.matchAll(/<img data-file="([^"]*)"/g)].map((m) => host.imageUrl(unescapeAttr(m[1])))
  }
  eq(o: HtmlWidget) {
    return o.html === this.html && o.cls === this.cls && o.urls.join('\n') === this.urls.join('\n')
  }
  toDOM() {
    const div = document.createElement('div')
    div.className = this.cls
    div.innerHTML = this.html
    div.querySelectorAll('img[data-file]').forEach((img, i) => this.urls[i] && ((img as HTMLImageElement).src = this.urls[i]))
    const entryOf = (a: Element) => this.host.library().find((e) => `${e.kind}:${e.id}` === a.getAttribute('data-library'))
    div.onmousedown = (e) => {
      const target = e.target as HTMLElement
      const note = target.closest('a[data-note]')
      const create = target.closest('button[data-create]')
      const library = target.closest('a[data-library]')
      if (!note && !create && !library) return
      e.preventDefault()
      if (note) this.host.open(note.getAttribute('data-note')!, note.getAttribute('data-heading') ?? undefined)
      else if (create) this.host.create(create.getAttribute('data-create')!)
      else {
        const entry = entryOf(library!)
        if (entry) this.host.openLibrary(entry)
      }
    }
    // A Library reference in an Embed shows its card on hover, as one in the open Note does (hoverTooltip can't see inside a widget).
    let timer = 0
    div.onmouseover = (e) => {
      const a = (e.target as HTMLElement).closest('a[data-library]')
      if (!a || a.contains(e.relatedTarget as Node)) return
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        const entry = entryOf(a)
        if (entry && a.isConnected) showLibraryCard(a, entry)
      }, 500)
    }
    div.onmouseout = (e) => {
      const a = (e.target as HTMLElement).closest('a[data-library]')
      if (!a || a.contains(e.relatedTarget as Node)) return
      clearTimeout(timer)
      hideLibraryCard()
    }
    return div
  }
  destroy() {
    hideLibraryCard()
  }
  ignoreEvent(e: Event) {
    return !!(e.target as HTMLElement).closest?.('a[data-note], a[data-library], button[data-create]')
  }
}

let libraryCard: HTMLElement | null = null
/** The card of a Library reference inside an Embed, under the link; one at a time. */
function showLibraryCard(link: Element, entry: LibraryEntry) {
  hideLibraryCard()
  const r = link.getBoundingClientRect()
  libraryCard = document.createElement('div')
  libraryCard.className = 'cm-tooltip note-preview note-library-preview note-embed-library-preview'
  libraryCard.setAttribute('role', 'tooltip')
  libraryCard.innerHTML = libraryCardHtml(entry, 'full')
  libraryCard.style.left = `${r.left}px`
  libraryCard.style.top = `${r.bottom + 4}px`
  document.body.append(libraryCard)
}
function hideLibraryCard() {
  libraryCard?.remove()
  libraryCard = null
}

/** The Link preview card's HTML for a Note's text: its properties and its first paragraph, or a section's. */
export function linkPreviewHtml(text: string, path: string, heading: string | undefined, paths: readonly string[]): string {
  const fm = parseFrontMatter(text)
  const body = fm ? text.slice(fm.bodyStart) : text
  const section = heading ? noteSection(body, heading) : body
  const name = shownName(path) + (heading ? ` › ${heading}` : '')
  // The first block that is text: not a heading, an Embed or a rule.
  const paragraph = section
    ?.split(/\r?\n\s*\r?\n/)
    .map((b) => b.trim())
    .find((b) => b && !/^(#|!\[\[|---)/.test(b))
  const title = document.createElement('div')
  title.className = 'note-preview-title'
  title.textContent = name
  return title.outerHTML + (fm && !heading ? propertiesHtml(fm.properties) : '') + (paragraph ? renderNote(paragraph, path, paths, { read: () => undefined, shown: [path] }) : '')
}

/** The frame of the Embed drawn at this height, if any: it has a row of its own. */
const frameAt = (view: EditorView, y: number) =>
  [...view.contentDOM.querySelectorAll('.cm-lp-embed')].find((frame) => {
    const { top, bottom } = frame.getBoundingClientRect()
    return top <= y && y < bottom
  })

/**
 * The place in the text at the mouse. Anywhere on a frame under the line of its Embed is the end of that line. CodeMirror itself takes the
 * character of the line nearest to it sideways, as that frame is drawn in the line (#491).
 */
const placeAt = (view: EditorView, { clientX: x, clientY: y }: MouseEvent) => {
  const frame = frameAt(view, y)
  return frame?.classList.contains('cm-lp-embed-under') ? { pos: view.posAtDOM(frame), assoc: -1 } : view.posAndSideAtCoords({ x, y }, false)
}

/**
 * Selecting with the mouse, as CodeMirror does it but for Embeds (#491). A press on a frame only places the cursor, also when the mouse moves a
 * little before its release, or clicks again: at the press the Embed's text comes in sight above the frame, which moves what is under the mouse, so
 * to CodeMirror that is a drag over the text, and the next key would replace it. A drag from, onto or across a frame selects.
 */
function mouseSelection(): Extension {
  let onFrame = false
  return EditorView.mouseSelectionStyle.of((view, press) => {
    onFrame = !!frameAt(view, press.clientY) || (onFrame && press.detail > 1)
    // More clicks in the text select words and lines: CodeMirror's own do that.
    if (press.button !== 0 || (press.detail > 1 && !onFrame)) return null
    const onlyClicks = onFrame
    let before = view.state.selection
    // A click right after another leaves the cursor where that one placed it.
    let start = press.detail > 1 ? { pos: before.main.head, assoc: before.main.assoc } : placeAt(view, press)
    return {
      get: (at, extend) => {
        const still = onlyClicks && Math.max(Math.abs(at.clientX - press.clientX), Math.abs(at.clientY - press.clientY)) < 10
        const { pos, assoc } = still ? start : placeAt(view, at)
        if (extend) return before.replaceRange(before.main.extend(pos, pos, assoc))
        return EditorSelection.create([pos === start.pos ? EditorSelection.cursor(pos, assoc) : EditorSelection.range(start.pos, pos)])
      },
      update: ({ docChanged, changes }) => {
        if (!docChanged) return
        before = before.map(changes)
        start = { ...start, pos: changes.mapPos(start.pos) }
      },
    }
  })
}

export function noteEmbeds(host: NoteEmbedsHost): Extension {
  const texts = new Map<string, string | null>()
  const loading = new Set<string>()
  let view: EditorView | null = null
  const load = (path: string) => {
    if (loading.has(path)) return
    loading.add(path)
    void host.readNote(path).then((text) => {
      loading.delete(path)
      if (texts.has(path) && texts.get(path) === text) return
      texts.set(path, text)
      view?.dispatch({ effects: redraw.of(null) })
    })
  }

  const build = (state: EditorState) => {
    const doc = state.doc
    const paths = host.paths()
    const focused = state.field(focusField)
    const near = (from: number, to: number) => focused && state.selection.ranges.some((r) => r.from <= to && r.to >= from)
    const read = (path: string) => {
      if (path === host.path) return state.sliceDoc()
      if (!texts.has(path)) load(path)
      return texts.get(path)
    }
    const out: Range<Decoration>[] = []
    // The lines joined as the editor counts them, not with the file's own line ends, or a CRLF Note's first heading is covered too.
    const fm = parseFrontMatter(doc.toString())
    if (fm && fm.properties.length && !near(0, fm.end)) {
      out.push(Decoration.replace({ widget: new HtmlWidget(propertiesHtml(fm.properties), 'cm-lp-properties', host), block: true }).range(0, fm.end))
    }
    for (let n = doc.lineAt(fm?.end ?? 0).number + (fm ? 1 : 0); n <= doc.lines; n++) {
      const line = doc.line(n)
      for (const link of parseLinks(line.text)) {
        if (link.kind === 'markdown' || !link.embed) continue
        const resolved = resolveLink(link, host.path, paths)
        const image = link.kind === 'wiki' && !embedsNote(link, resolved)
        const whole = line.text.trim() === link.text
        const from = whole ? line.from : line.from + link.start
        const to = whole ? line.to : from + link.text.length
        const editing = near(from, to)
        // An image Embed is drawn in place by the live preview; only while its text is edited is it drawn here, under the line.
        if (image && !editing) continue
        const source = { read, library: host.library() }
        const alt = link.alias ?? link.target
        const html = image
          ? resolved && isImagePath(resolved)
            ? imageHtml(resolved, alt)
            : `<span class="cm-lp-missing">Missing image: ${escapeHtml(alt)}</span>`
          : link.kind === 'library'
            ? libraryHtml(link, source)
            : embedHtml(link, resolved, host.path, paths, source)
        const widget = new HtmlWidget(html, `cm-lp-embed${image ? ' cm-lp-embed-image' : ''}${editing ? ' cm-lp-embed-under' : ''}`, host)
        // While its text is edited (#336) the Embed stays in sight, under the line. It is drawn at the end of that line, not as a block between it
        // and the next: CodeMirror then takes the line break for deleted when it reads what is typed on the line back from the page (#491).
        out.push(editing ? Decoration.widget({ widget, side: 1 }).range(line.to) : Decoration.replace({ widget, block: whole }).range(from, to))
      }
    }
    return Decoration.set(out, true)
  }

  const embeds = StateField.define<DecorationSet>({ create: build, update: (_, tr) => build(tr.state), provide: (f) => EditorView.decorations.from(f) })
  /** ↑/↓ onto a line an Embed block stands in for put the cursor on it, showing its text, instead of jumping past it. */
  const ontoEmbed = (by: 1 | -1) => (v: EditorView) => {
    const { state } = v
    const at = state.selection.main
    if (!at.empty) return false
    const n = state.doc.lineAt(at.head).number + by
    if (n < 1 || n > state.doc.lines) return false
    const line = state.doc.line(n)
    let covered = false
    state.field(embeds).between(line.from, line.to, (from, to, deco) => {
      if (deco.spec.block && from <= line.from && to >= line.to) covered = true
    })
    if (!covered) return false
    v.dispatch({ selection: { anchor: line.from }, scrollIntoView: true })
    return true
  }

  return [
    focusField,
    EditorView.focusChangeEffect.of((_, focusing) => setFocus.of(focusing)),
    embeds,
    mouseSelection(),
    Prec.high(keymap.of([{ key: 'ArrowDown', run: ontoEmbed(1) }, { key: 'ArrowUp', run: ontoEmbed(-1) }])),
    ViewPlugin.define((v) => {
      view = v
      // Outside edits to embedded Notes show once the DM comes back to the app.
      const reread = () => [...texts.keys()].forEach(load)
      window.addEventListener('focus', reread)
      return {
        destroy() {
          view = null
          window.removeEventListener('focus', reread)
        },
      }
    }),
    hoverTooltip(
      async (v, pos) => {
        const link = linkAt(v.state, pos)
        if (!link || link.embed) return null
        const start = v.state.doc.lineAt(pos).from + link.start
        const tooltip = (html: string, cls: string) => ({
          pos: start,
          end: start + link.text.length,
          create: () => {
            const dom = document.createElement('div')
            dom.className = cls
            dom.setAttribute('role', 'tooltip')
            dom.innerHTML = html
            return { dom }
          },
        })
        if (link.kind === 'library') {
          const entry = resolveLibraryRef(link.target, host.library())
          if (!entry) return tooltip(`<p>Not in Library: @${escapeHtml(link.target)}</p>`, 'note-preview')
          return tooltip(libraryCardHtml(entry, 'full'), 'note-preview note-library-preview')
        }
        const path = resolveLink(link, host.path, host.paths())
        if (!path || !/\.md$/i.test(path)) return null
        const text = path === host.path ? v.state.sliceDoc() : await host.readNote(path)
        if (text === null) return null
        return tooltip(linkPreviewHtml(text, path, link.heading, host.paths()), 'note-preview')
      },
      { hoverTime: 500 },
    ),
  ]
}

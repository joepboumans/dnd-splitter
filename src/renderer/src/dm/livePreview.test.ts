import { describe, expect, it } from 'vitest'
import { EditorSelection, EditorState } from '@codemirror/state'
import { ensureSyntaxTree } from '@codemirror/language'
import { headingPosition, linkAt, livePreviewLanguage, previewDecorations, tickChange, withLineEndingsOf } from './livePreview'

const host = { resolve: () => 'Bob.md', imageUrl: () => '' }

/** What the DM sees of `doc` with the cursor at the `¦` (none: the editor is not focused). */
function preview(source: string) {
  const at = source.indexOf('¦')
  const doc = source.replace('¦', '')
  const state = EditorState.create({ doc, extensions: livePreviewLanguage, selection: at < 0 ? undefined : EditorSelection.cursor(at) })
  ensureSyntaxTree(state, doc.length, 5000)
  const decorations = previewDecorations(state, at < 0 ? [] : state.selection.ranges, host)
  const text = (r: { from: number; to: number }) => doc.slice(r.from, r.to)
  const spec = (r: (typeof decorations)[number]) => r.value.spec as { class?: string; widget?: unknown }
  return {
    faint: decorations.filter((r) => spec(r).class === 'cm-lp-mark').map(text),
    hidden: decorations.filter((r) => r.from < r.to && !spec(r).class && !spec(r).widget).map(text),
    lines: decorations.filter((r) => r.from === r.to && spec(r).class).map((r) => spec(r).class),
  }
}

describe('live preview markers', () => {
  it('a heading renders at once; its # shows faint only while the cursor is on that line', () => {
    expect(preview('# Title¦')).toMatchObject({ faint: ['#'], hidden: [] })
    expect(preview('# Title¦').lines[0]).toContain('cm-lp-h1')
    expect(preview('# Title\n\nText¦')).toMatchObject({ faint: [], hidden: ['# '] })
  })

  it('only the markers of the construct around the cursor show; the rest of the line stays rendered', () => {
    expect(preview('Some **bo¦ld** and *it*')).toMatchObject({ faint: ['**', '**'], hidden: ['*', '*'] })
    expect(preview('Some **bold** and *i¦t*')).toMatchObject({ faint: ['*', '*'], hidden: ['**', '**'] })
  })

  it('unfocused, the whole Note reads rendered', () => {
    expect(preview('# Title\n\n**bold** `code`')).toMatchObject({ faint: [], hidden: ['# ', '**', '**', '`', '`'] })
  })

  it("a wikilink shows its brackets and alias target faint only with the cursor in it", () => {
    expect(preview('Meet [[Bob the Barkeep|B¦ob]].')).toMatchObject({ faint: ['[[Bob the Barkeep|', ']]'] })
    expect(preview('Meet [[Bob the Barkeep|Bob]].¦').faint).toEqual([])
  })

  it('an embedded file the app cannot show in place reads as a link, not as a missing image', () => {
    const pdf = { resolve: () => 'Files/rules.pdf', imageUrl: () => '' }
    const doc = 'Read ![[rules.pdf|the rules]].'
    const widgets = previewDecorations(EditorState.create({ doc, extensions: livePreviewLanguage }), [], pdf).map((r) => (r.value.spec as { widget?: { text?: string; href?: string } }).widget)
    expect(widgets).toMatchObject([{ text: 'the rules', href: '![[rules.pdf|the rules]]' }])
  })

  it('a Story Board reads as a link by its name without .canvas, linked or embedded, there or not (#531)', () => {
    const shown = (doc: string, path: string | null) =>
      previewDecorations(EditorState.create({ doc, extensions: livePreviewLanguage }), [], { resolve: () => path, imageUrl: () => '' }).map((r) => (r.value.spec as { widget?: object }).widget)
    const there = 'Story/Chapter 1.canvas'
    expect(shown('See [[Chapter 1.canvas]].', there)).toMatchObject([{ text: 'Chapter 1', cls: 'cm-lp-link cm-lp-wikilink', href: '[[Chapter 1.canvas]]' }])
    expect(shown('See ![[Chapter 1.canvas]].', there)).toMatchObject([{ text: 'Chapter 1', cls: 'cm-lp-link cm-lp-wikilink', href: '![[Chapter 1.canvas]]' }])
    expect(shown('See ![[Chapter 1.canvas|the plan]].', there)).toMatchObject([{ text: 'the plan' }])
    expect(shown('See ![[Chapter 1.canvas]].', null)).toMatchObject([{ text: 'Chapter 1', cls: 'cm-lp-link cm-lp-missing', href: undefined }])
  })

  it('a task marker becomes a tick; done items are struck through', () => {
    const { lines, faint, hidden } = preview('- [x] Done¦\n- [ ] Open')
    expect({ lines, faint }).toEqual({ lines: ['cm-lp-li', 'cm-lp-li'], faint: [] })
    expect(hidden).toEqual(['- ', '- '])
  })
})

describe('tickChange', () => {
  it('changes only the one character inside the brackets', () => {
    const state = EditorState.create({ doc: '- [ ] Open\n- [x] Done' })
    const ticked = state.update({ changes: tickChange(false, 3) }).state
    expect(ticked.doc.toString()).toBe('- [x] Open\n- [x] Done')
    expect(ticked.update({ changes: tickChange(true, 14) }).state.doc.toString()).toBe('- [x] Open\n- [ ] Done')
  })
})

describe('headingPosition', () => {
  it('finds a heading by name without case, or null', () => {
    expect(headingPosition('# Session 1\n\n## The Ambush ##\n', 'the ambush')).toBe(13)
    expect(headingPosition('# Session 1\n', 'Nope')).toBeNull()
  })
})

describe('line endings', () => {
  /** What is saved of the Note `file` once lines are typed after its first letter. */
  const edited = (file: string) => withLineEndingsOf(file)(EditorState.create({ doc: file }).update({ changes: { from: 1, insert: 'x\ny' } }).state.sliceDoc())

  it('a CRLF Note keeps CRLF on every line after an edit, the new ones too', () => {
    expect(edited('a\r\nb\r\nc\r\n')).toBe('ax\r\ny\r\nb\r\nc\r\n')
  })

  it('an LF Note keeps LF', () => {
    expect(edited('a\nb\n')).toBe('ax\ny\nb\n')
  })

  it('a Note with both gets its first one on every line', () => {
    expect(edited('a\r\nb\nc\r\n')).toBe('ax\r\ny\r\nb\r\nc\r\n')
    expect(edited('a\nb\r\nc\n')).toBe('ax\ny\nb\nc\n')
  })

  it('a Note of one line gets LF', () => {
    expect(edited('a')).toBe('ax\ny')
  })
})

describe('the link at the cursor', () => {
  const at = (source: string) => {
    const pos = source.indexOf('¦')
    return linkAt(EditorState.create({ doc: source.replace('¦', '') }), pos)?.target ?? null
  }

  it('finds the wikilink or Markdown link holding the cursor, on its own line', () => {
    expect(at('# Inn\n\nMeet [[Bo¦b|the barkeep]] here.')).toBe('Bob')
    expect(at('See [the ma¦p](Maps/Cave.md).')).toBe('Maps/Cave.md')
    expect(at('See [[Bob]] o¦r not.')).toBeNull()
  })
})

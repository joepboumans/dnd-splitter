import { describe, expect, it } from 'vitest'
import { CompletionContext, type CompletionResult } from '@codemirror/autocomplete'
import { EditorSelection, EditorState, type Transaction } from '@codemirror/state'
import { slashMenu, insertTable, toggleBold, toggleCode, toggleHeading, toggleItalic, toggleList, toggleQuote, toggleTask } from './noteCommands'

type Cmd = (target: { state: EditorState; dispatch: (tr: Transaction) => void }) => boolean

/** Runs `cmd` on `doc`, where `|` marks the cursor and `«` `»` a selection; returns the text with them put back. */
function run(cmd: Cmd, doc: string): string {
  const anchor = doc.includes('«') ? doc.indexOf('«') : doc.indexOf('|')
  const plain = doc.replace(/[|«»]/g, '')
  const head = doc.includes('»') ? doc.indexOf('»') - 1 : anchor
  let state = EditorState.create({ doc: plain, selection: EditorSelection.single(anchor, head) })
  cmd({ state, dispatch: (tr) => (state = tr.state) })
  const { from, to } = state.selection.main
  const text = state.doc.toString()
  return from === to ? text.slice(0, from) + '|' + text.slice(from) : text.slice(0, from) + '«' + text.slice(from, to) + '»' + text.slice(to)
}

describe('headings', () => {
  it('makes the line a heading of that level, replacing another level, and back to normal text when it already is one', () => {
    expect(run(toggleHeading(2), 'The ambush|')).toBe('## The ambush|')
    expect(run(toggleHeading(2), '# The ambush|')).toBe('## The ambush|')
    expect(run(toggleHeading(2), '## The ambush|')).toBe('The ambush|')
    expect(run(toggleHeading(0), '### The ambush|')).toBe('The ambush|')
  })

  it('puts the cursor after the new marks on an empty line, so typing goes into the heading', () => {
    expect(run(toggleHeading(1), '|')).toBe('# |')
  })

  it('changes every selected line, skipping blank ones', () => {
    expect(run(toggleHeading(3), '«One\n\nTwo»')).toBe('### «One\n\n### Two»')
  })
})

describe('lists, tasks and quotes', () => {
  it('toggles a bullet list on and off over several lines', () => {
    expect(run(toggleList, '«Bob\nAlice»')).toBe('- «Bob\n- Alice»')
    expect(run(toggleList, '«- Bob\n- Alice»')).toBe('«Bob\nAlice»')
  })

  it('turns a list item into a task and a task back into plain text, keeping indentation and ticks', () => {
    expect(run(toggleTask, '  - Buy rope|')).toBe('  - [ ] Buy rope|')
    expect(run(toggleTask, '- [x] Buy rope|')).toBe('Buy rope|')
    expect(run(toggleList, '- [ ] Buy rope|')).toBe('- Buy rope|')
    expect(run(toggleTask, '|')).toBe('- [ ] |')
  })

  it('quotes a line in place of its list mark, and unquotes it', () => {
    expect(run(toggleQuote, '- Beware|')).toBe('> Beware|')
    expect(run(toggleQuote, '> Beware|')).toBe('Beware|')
  })
})

describe('bold, italic and code', () => {
  it('wraps the selection and unwraps it again, marks inside or just outside the selection', () => {
    expect(run(toggleBold, 'a «goblin» b')).toBe('a **«goblin»** b')
    expect(run(toggleBold, 'a **«goblin»** b')).toBe('a «goblin» b')
    expect(run(toggleBold, 'a «**goblin**» b')).toBe('a «goblin» b')
    expect(run(toggleItalic, 'a «goblin» b')).toBe('a *«goblin»* b')
    expect(run(toggleItalic, 'a *«goblin»* b')).toBe('a «goblin» b')
  })

  it('tells bold from italic around the same word', () => {
    expect(run(toggleItalic, '**«goblin»**')).toBe('***«goblin»***')
    expect(run(toggleItalic, '***«goblin»***')).toBe('**«goblin»**')
    expect(run(toggleBold, '***«goblin»***')).toBe('*«goblin»*')
    expect(run(toggleBold, '*«goblin»*')).toBe('***«goblin»***')
  })

  it('with no selection puts the cursor between new marks, or steps out of empty ones', () => {
    expect(run(toggleBold, 'a |')).toBe('a **|**')
    expect(run(toggleBold, 'a **|**')).toBe('a |')
  })

  it('makes inline code for a selection on one line and a code block otherwise', () => {
    expect(run(toggleCode, 'roll «d20» now')).toBe('roll `«d20»` now')
    expect(run(toggleCode, 'roll `«d20»` now')).toBe('roll «d20» now')
    expect(run(toggleCode, '«a = 1\nb = 2»')).toBe('```\n«a = 1\nb = 2»\n```')
    expect(run(toggleCode, 'Spells|')).toBe('Spells\n```\n|\n```')
    expect(run(toggleCode, '|')).toBe('```\n|\n```')
  })
})

describe('table', () => {
  const T = '| Column 1 | Column 2 | Column 3 |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |'
  const sel = T.replace('Column 1', '«Column 1»')
  it('inserts a three-column table with headers on its own lines, the first header selected to type over', () => {
    expect(run(insertTable, '|')).toBe(sel)
    expect(run(insertTable, 'Loot|')).toBe(`Loot\n\n${sel}`)
    expect(run(insertTable, 'Loot\n|')).toBe(`Loot\n\n${sel}`)
  })

  // The cursor in a cell (#311): `run` cannot mark it, as `|` is part of the table.
  const inCell = (cmd: Cmd, doc: string, at: number) => {
    let state = EditorState.create({ doc, selection: EditorSelection.single(at) })
    cmd({ state, dispatch: (tr) => (state = tr.state) })
    return state.doc.toString()
  }
  const doc = '| a | b |\n| - | - |\n| c | d |\nAfter'

  it('leaves a table’s lines alone for line formats used in a cell, so the table stays a table', () => {
    expect(inCell(toggleHeading(1), doc, 2)).toBe(doc)
    expect(inCell(toggleList, doc, doc.indexOf('c'))).toBe(doc)
  })

  it('puts a new block after the table when the cursor is in a cell, not inside it', () => {
    expect(inCell(toggleCode, doc, 2)).toBe('| a | b |\n| - | - |\n| c | d |\n```\n\n```\nAfter')
  })
})

describe('the / menu', () => {
  const menu = (typed: string) => slashMenu(new CompletionContext(EditorState.create({ doc: typed }), typed.length, false)) as CompletionResult | null

  it('opens on / at the start of a line or after a space, offering every choice', () => {
    expect(menu('/')?.options.map((o) => o.label)).toContain('Heading 2')
    expect(menu('Loot: /')?.options).toHaveLength(menu('/')!.options.length)
  })

  it('stays shut inside a word, so and/or and paths are text', () => {
    expect(menu('and/')).toBeNull()
    expect(menu('and/or')).toBeNull()
    expect(menu('maps/cave')).toBeNull()
  })

  it('narrows to what is typed after it, matching other words for a choice too', () => {
    expect(menu('/tab')?.options.map((o) => o.label)).toEqual(['Table'])
    expect(menu('/todo')?.options.map((o) => o.label)).toEqual(['Task'])
    expect(menu('/heading ')?.options.map((o) => o.label)).toEqual(['Heading 1', 'Heading 2', 'Heading 3'])
    expect(menu('/heading 2')?.options.map((o) => o.label)).toEqual(['Heading 2'])
  })

  it('closes when the words after it stop being a choice', () => {
    expect(menu('/ hello')).toBeNull()
    expect(menu('/table  ')).toBeNull()
  })
})

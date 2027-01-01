import { describe, expect, it } from 'vitest'
import { lineSides, readBoard, textCardName, type BoardBox } from './storyBoard'

/** A board as Obsidian writes it: tabs, a node or edge on each line, no newline at the end. */
const canvas = (nodes: string[], edges: string[] = [], more = '') =>
  `{\n\t"nodes":[\n\t\t${nodes.join(',\n\t\t')}\n\t],\n\t"edges":[\n\t\t${edges.join(',\n\t\t')}\n\t]${more}\n}`
const EMPTY = { cards: [], frames: [], lines: [] }

describe('reading a Story Board', () => {
  it('as Obsidian writes it: cards of each kind, Frames and lines, each in the order of the file', () => {
    const board = canvas(
      [
        '{"id":"754a8ef995f366bc","type":"group","x":-300,"y":-460,"width":610,"height":200,"color":"5","label":"Saltmere"}',
        '{"id":"8132d4d894c80022","type":"file","file":"Story/The missing ferry.md","x":-280,"y":-200,"width":260,"height":330,"color":"6"}',
        '{"type":"text","text":"Ilse owes the party **a favour**\\n[[@Goblin]]","id":"7efdbbe0c4742315","x":-280,"y":160,"width":220,"height":64}',
        '{"id":"59e896bc8da20699","x":40,"y":160,"width":220,"height":64,"type":"link","url":"https://www.example.com/tides"}',
        '{"id":"0ba565e7f30e0652","type":"file","file":"Story/The old watch.png","x":40,"y":-200,"width":260,"height":180,"color":"#FF8800"}',
      ],
      [
        '{"id":"6fa11ab87f90b8af","fromNode":"8132d4d894c80022","fromSide":"right","toNode":"0ba565e7f30e0652","toSide":"left","label":"its lamp was seen at"}',
        '{"id":"ad8dd0a0aee0e1a4","fromNode":"7efdbbe0c4742315","fromSide":"bottom","fromEnd":"arrow","toNode":"59e896bc8da20699","toSide":"top","toEnd":"none","color":"1"}',
      ],
    )

    expect(readBoard(board)).toEqual({
      cards: [
        { id: '8132d4d894c80022', type: 'file', path: 'Story/The missing ferry.md', x: -280, y: -200, width: 260, height: 330, colour: '6' },
        { id: '7efdbbe0c4742315', type: 'text', text: 'Ilse owes the party **a favour**\n[[@Goblin]]', x: -280, y: 160, width: 220, height: 64 },
        { id: '59e896bc8da20699', type: 'link', url: 'https://www.example.com/tides', x: 40, y: 160, width: 220, height: 64 },
        { id: '0ba565e7f30e0652', type: 'file', path: 'Story/The old watch.png', x: 40, y: -200, width: 260, height: 180, colour: '#FF8800' },
      ],
      frames: [{ id: '754a8ef995f366bc', title: 'Saltmere', x: -300, y: -460, width: 610, height: 200, colour: '5' }],
      lines: [
        { id: '6fa11ab87f90b8af', from: { id: '8132d4d894c80022', side: 'right', arrow: false }, to: { id: '0ba565e7f30e0652', side: 'left', arrow: true }, text: 'its lamp was seen at' },
        { id: 'ad8dd0a0aee0e1a4', from: { id: '7efdbbe0c4742315', side: 'bottom', arrow: true }, to: { id: '59e896bc8da20699', side: 'top', arrow: false }, text: '', colour: '1' },
      ],
    })
  })

  it('leaves out what it does not know or cannot draw, and reads the rest', () => {
    const ferry = '"type":"file","file":"Ferry.md","x":0,"y":0,"width":260,"height":220'
    const board = canvas(
      [
        `{"id":"a",${ferry},"styleAttributes":{"border":"dashed"},"chat_role":"user"}`,
        '{"id":"b","type":"portal","x":0,"y":0,"width":260,"height":220,"portalToFile":"x.canvas"}',
        '{"id":"c","type":"text","x":0,"y":0,"width":260,"height":220}',
        '{"id":"d","type":"text","text":"no place","width":260,"height":220}',
        `{${ferry}}`,
        `{"id":"a",${ferry}}`,
        'null',
        '{"id":"e","type":"group","x":0,"y":0,"width":400,"height":300,"background":"maps/cave.png","color":"puce"}',
      ],
      [
        '{"id":"1","fromNode":"a","toNode":"e","toFloating":false}',
        '{"id":"2","fromNode":"a","toNode":"b"}',
        '{"id":"3","fromNode":"a","fromSide":"middle","toNode":"e","toSide":"left"}',
        '{"fromNode":"a","toNode":"e"}',
        '"line"',
      ],
      ',\n\t"metadata":{"version":"1.0-1.0","frontmatter":{}}',
    )

    const read = readBoard(board)!
    expect(read.cards).toEqual([{ id: 'a', type: 'file', path: 'Ferry.md', x: 0, y: 0, width: 260, height: 220 }])
    expect(read.frames).toEqual([{ id: 'e', title: '', x: 0, y: 0, width: 400, height: 300 }])
    expect(read.lines).toEqual([
      { id: '1', from: { id: 'a', arrow: false }, to: { id: 'e', arrow: true }, text: '' },
      { id: '3', from: { id: 'a', arrow: false }, to: { id: 'e', side: 'left', arrow: true }, text: '' },
    ])
  })

  it('a card that points at a heading keeps it, the innermost of a path of headings; a block is not one', () => {
    const at = (subpath: string) => readBoard(canvas([`{"id":"a","type":"file","file":"Ferry.md","subpath":"${subpath}","x":0,"y":0,"width":260,"height":220}`]))!.cards[0]
    expect(at('#Clues')).toMatchObject({ path: 'Ferry.md', heading: 'Clues' })
    expect(at('#The wreck#Clues')).toMatchObject({ heading: 'Clues' })
    expect(at('#^a1b2c3')).not.toHaveProperty('heading')
    expect(at('#')).not.toHaveProperty('heading')
  })

  it('an empty file is an empty board, as is one without cards', () => {
    expect(['', ' \n', '{}', '{\n\t"nodes":[],\n\t"edges":[]\n}', '\uFEFF{}'].map(readBoard)).toEqual(Array(5).fill(EMPTY))
  })

  it('is null for a damaged file: half written, not JSON, or whose cards or lines are no list', () => {
    const whole = canvas(['{"id":"a","type":"text","text":"Hi","x":0,"y":0,"width":260,"height":220}'])
    expect([whole.slice(0, 60), 'Dear diary', '[]', '3', 'null', '"board"', '{"nodes":{}}', '{"nodes":[],"edges":"none"}'].map(readBoard)).toEqual(Array(8).fill(null))
  })
})

describe('the sides a line is drawn between', () => {
  const box = (x: number, y: number, width = 200, height = 100): BoardBox => ({ id: '', x, y, width, height })
  const between = (to: BoardBox, from: 'left' | undefined = undefined, side: 'bottom' | undefined = undefined) =>
    lineSides({ id: 'l', from: { id: 'a', side: from, arrow: false }, to: { id: 'b', side, arrow: true }, text: '' }, box(0, 0), to)

  it('the nearest ones when the file names none', () => {
    expect(between(box(500, 0))).toEqual(['right', 'left'])
    expect(between(box(-500, 20))).toEqual(['left', 'right'])
    expect(between(box(0, 400))).toEqual(['bottom', 'top'])
    expect(between(box(30, -400))).toEqual(['top', 'bottom'])
  })

  it('the ones in the file, also when others are nearer; where only one is, the other is the nearest to it', () => {
    expect(between(box(500, 0), 'left', 'bottom')).toEqual(['left', 'bottom'])
    expect(between(box(0, 400), 'left')).toEqual(['left', 'top'])
    expect(between(box(500, 0), undefined, 'bottom')).toEqual(['right', 'bottom'])
  })
})

describe('what a text card is called from afar', () => {
  it('is its first line without the Markdown', () => {
    expect(textCardName('Ilse now owes the party **a favour**')).toBe('Ilse now owes the party a favour')
    expect(textCardName('\r\n## Chapter *one*\r\nMore')).toBe('Chapter one')
    expect(textCardName('- [ ] Ask [[NPCs/Bob#Stats|the barman]] about ![[@Goblin]] and [tides](Tides.md)')).toBe('Ask the barman about Goblin and tides')
    expect(textCardName('1. A snake_case word')).toBe('A snake_case word')
    expect(textCardName('')).toBe('')
  })

  it('stops after a few words where the line is long', () => {
    expect(textCardName(`${'Spring tide '.repeat(20)}`)).toBe('Spring tide Spring tide Spring tide Spring tide Spring tide…')
  })
})

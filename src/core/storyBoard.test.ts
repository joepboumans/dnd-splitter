import { describe, expect, it } from 'vitest'
import { addCards, lineSides, placeCards, readBoard, removeCards, textCardName, typeCard, type BoardBox } from './storyBoard'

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

describe('a change to a Story Board touches nothing else in its file', () => {
  const FERRY = '{"id":"ferry","type":"file","file":"Ferry.md","x":0,"y":-40,"width":260,"height":220,"styleAttributes":{"border":"dashed"},"chat_role":"user"}'
  const PORTAL = '{"id":"portal","type":"portal","x":0.5,"y":0,"width":260,"height":220,"portalToFile":"x.canvas","huge":12345678901234567890}'
  const TEXT = '{"type":"text","text":"Ilse \\"owes\\" {x:1}, [[@Goblin]] \\u2014","id":"text","x":300,"y":0,"width":220,"height":64}'
  const FRAME = '{"id":"frame","type":"group","x":-20,"y":-60,"width":600,"height":300,"label":"The reef","background":"maps/cave.png","backgroundStyle":"cover"}'
  const LINE = '{"id":"1","fromNode":"ferry","fromSide":"right","toNode":"text","toSide":"left","styleAttributes":{"path":"square"},"fromFloating":false}'
  const TO_PORTAL = '{"id":"2","fromNode":"portal","toNode":"ferry"}'
  const AROUND = '{"id":"3","fromNode":"text","fromEnd":"arrow","toNode":"frame"}'
  const METADATA = ',\n\t"metadata":{"version":"1.0-1.0","frontmatter":{"x":1}}'
  const board = canvas([FERRY, PORTAL, TEXT, FRAME], [LINE, TO_PORTAL, AROUND], METADATA)

  it('moving cards: whole numbers in the place of the old ones, in each card’s own order of fields', () => {
    const places = new Map([['ferry', { x: 120.4, y: -40 }], ['text', { x: -300.5, y: 7.5 }]])
    expect(placeCards(board, places)).toEqual({
      text: canvas([FERRY.replace('"x":0', '"x":120'), PORTAL, TEXT.replace('"x":300,"y":0', '"x":-300,"y":8'), FRAME], [LINE, TO_PORTAL, AROUND], METADATA),
      gone: false,
    })
  })

  it('resizing a card, also in a file laid out another way', () => {
    const place = new Map([['ferry', { x: 10, y: -50, width: 300, height: 90 }]])
    expect(placeCards(board, place).text).toBe(board.replace('"x":0,"y":-40,"width":260,"height":220,"styleAttributes"', '"x":10,"y":-50,"width":300,"height":90,"styleAttributes"'))
    const spacious = '\uFEFF{ "nodes" : [\r\n  { "width" : 2.6e2, "x" : 0.0, "id" : "ferry", "y":0, "height" : 220, "type":"text", "text":"" } ] }\r\n'
    expect(placeCards(spacious, place).text).toBe('\uFEFF{ "nodes" : [\r\n  { "width" : 300, "x" : 10, "id" : "ferry", "y":-50, "height" : 90, "type":"text", "text":"" } ] }\r\n')
  })

  it('a card back where it was leaves the text as it was, also where that is no whole number', () => {
    const half = canvas(['{"id":"a","type":"text","text":"","x":10.5,"y":1e1,"width":100,"height":64}'])
    expect(placeCards(half, new Map([['a', { x: 10.5, y: 10 }]])).text).toBe(half)
  })

  it('a card that is gone is not moved and not made again; the others are', () => {
    expect(placeCards(board, new Map([['nobody', { x: 5, y: 5 }]]))).toEqual({ text: board, gone: true })
    // What can't be drawn can't be moved either.
    expect(placeCards(board, new Map([['portal', { x: 5, y: 5 }]]))).toEqual({ text: board, gone: true })
    expect(placeCards(board, new Map([['nobody', { x: 5, y: 5 }], ['text', { x: 5, y: 0 }]]))).toEqual({ text: board.replace('"x":300', '"x":5'), gone: true })
  })

  it('the card that is drawn is the one that moves, where two have its id', () => {
    const twice = canvas(['{"id":"a","type":"text","text":"no place"}', '{"id":"a","type":"text","text":"drawn","x":1,"y":1,"width":100,"height":64}', '{"id":"a","type":"text","text":"not drawn","x":2,"y":2,"width":100,"height":64}'])
    expect(placeCards(twice, new Map([['a', { x: 9, y: 9 }]])).text).toBe(twice.replace('"x":1,"y":1', '"x":9,"y":9'))
  })

  it('taking cards off takes every line of theirs along, and only those', () => {
    expect(removeCards(board, ['ferry'])).toEqual({ text: canvas([PORTAL, TEXT, FRAME], [AROUND], METADATA), gone: false })
    expect(removeCards(board, ['text'])).toEqual({ text: canvas([FERRY, PORTAL, FRAME], [TO_PORTAL], METADATA), gone: false })
    expect(removeCards(board, ['text', 'frame']).text).toBe(canvas([FERRY, PORTAL], [TO_PORTAL], METADATA))
    // One that is gone already is off the board, as the DM wants.
    expect(removeCards(board, ['nobody'])).toEqual({ text: board, gone: false })
  })

  it('a board whose last card is taken off is empty as Obsidian writes it', () => {
    const one = canvas(['{"id":"a","type":"text","text":"Hi","x":0,"y":0,"width":260,"height":220}'], ['{"id":"1","fromNode":"a","toNode":"a"}'])
    expect(removeCards(one, ['a']).text).toBe('{\n\t"nodes":[],\n\t"edges":[]\n}')
  })

  const NEW = { id: 'new', type: 'file', path: 'NPCs/Ilse "Ink".md', x: 10.4, y: -0.2, width: 260, height: 220 } as const
  const NEW_TEXT = '{"id":"new","type":"file","file":"NPCs/Ilse \\"Ink\\".md","x":10,"y":0,"width":260,"height":220}'

  it('a new card comes last, so on top, laid out as the others', () => {
    expect(addCards(board, [NEW])).toEqual({ text: canvas([FERRY, PORTAL, TEXT, FRAME, NEW_TEXT], [LINE, TO_PORTAL, AROUND], METADATA), gone: false })
    expect(addCards('{"nodes":[{"id":"a"}]}', [NEW]).text).toBe(`{"nodes":[{"id":"a"},${NEW_TEXT}]}`)
    const two = addCards(board, [
      { id: 't', type: 'text', text: 'Hi\n"you"', x: 1, y: 2, width: 3, height: 4, colour: '3' },
      { id: 'w', type: 'link', url: 'https://www.example.com', x: 1, y: 2, width: 3, height: 4 },
    ])
    expect(readBoard(two.text)!.cards.slice(-2)).toEqual([
      { id: 't', type: 'text', text: 'Hi\n"you"', x: 1, y: 2, width: 3, height: 4, colour: '3' },
      { id: 'w', type: 'link', url: 'https://www.example.com', x: 1, y: 2, width: 3, height: 4 },
    ])
  })

  it('a typed text takes the place of the card’s own, and nothing else changes', () => {
    const card = readBoard(board)!.cards.find((c) => c.id === 'text')!
    const typed = { ...card, type: 'text', text: 'Spring tide\n"tonight"' } as const
    const { text, gone } = typeCard(board, typed)
    expect(gone).toBe(false)
    const TYPED = '{"type":"text","text":"Spring tide\\n\\"tonight\\"","id":"text","x":300,"y":0,"width":220,"height":64}'
    expect(text).toBe(canvas([FERRY, PORTAL, TYPED, FRAME], [LINE, TO_PORTAL, AROUND], METADATA))
    expect(typeCard(text, typed).text).toBe(text)
  })

  it('a text typed in a card that isn’t on the board, as it is new or another app took it off, comes on it as a card', () => {
    const typed = { id: 'text', type: 'text', text: 'Typed', x: 1, y: 2, width: 220, height: 64 } as const
    const without = removeCards(board, ['text']).text
    expect(typeCard(without, typed)).toEqual({ text: addCards(without, [typed]).text, gone: false })
    // Another app made something else of it: that stays, and the text gets a card of its own.
    const other = typeCard(board, { ...typed, id: 'ferry' })
    expect(readBoard(other.text)!.cards.map(({ id, type }) => [id, type])).toEqual([...readBoard(board)!.cards.map(({ id, type }) => [id, type]), ['ferry-text', 'text']])
    expect(typeCard(other.text, { ...typed, id: 'ferry' }).text).toBe(other.text)
  })

  it('the first card of an empty board is written as Obsidian does, whatever the file held', () => {
    const first = `{\n\t"nodes":[\n\t\t${NEW_TEXT}\n\t],\n\t"edges":[]\n}`
    for (const empty of ['', ' \n', '{\n\t"nodes":[],\n\t"edges":[]\n}']) expect(addCards(empty, [NEW]).text).toBe(first)
    for (const empty of ['{}', '{"edges":[]}', '{"metadata":{"version":"1.0-1.0"}}', '\uFEFF{ }']) {
      const { text } = addCards(empty, [NEW])
      expect(readBoard(text)!.cards).toHaveLength(1)
      expect(JSON.parse(text.replace('\uFEFF', ''))).toMatchObject(JSON.parse(empty.replace('\uFEFF', '')))
    }
  })

  it('a damaged file is left as it is', () => {
    const half = board.slice(0, 200)
    expect([placeCards(half, new Map([['ferry', { x: 1, y: 1 }]])), removeCards(half, ['ferry']), addCards(half, [NEW]), typeCard(half, { id: 'ferry', type: 'text', text: 'Hi', x: 1, y: 1, width: 1, height: 1 })].map((r) => r.text)).toEqual([half, half, half, half])
  })
})

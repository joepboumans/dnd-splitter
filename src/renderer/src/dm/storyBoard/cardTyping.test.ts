import { describe, expect, it } from 'vitest'
import { placeCards, readBoard, removeCards, type BoardCard } from '../../../../core/storyBoard'
import { BoardChanges } from './boardChanges'
import { CardTyping, type TypedCard } from './cardTyping'

const BOARD = `{
	"nodes":[
		{"id":"salt","type":"text","text":"Salt","x":0,"y":0,"width":100,"height":50},
		{"id":"ferry","type":"file","file":"The ferry.md","x":200,"y":0,"width":260,"height":220}
	],
	"edges":[]
}`
const FERRY = '# The ferry\n\nLeft at dusk.\n'
const NEW: BoardCard & { type: 'text' } = { id: 'new', type: 'text', text: '', x: 0, y: 300, width: 220, height: 64 }

/** An open board whose files, its Note and itself, are written as main does: over the text they were read with, else answered with what they hold. */
function opened() {
  const disk: Record<string, string | null> = { 'Act 1.canvas': BOARD, 'The ferry.md': FERRY }
  const held: Record<string, string | null> = { 'The ferry.md': FERRY }
  const told: string[] = []
  const asked: string[] = []
  const unsaved: boolean[] = []
  const state = { fails: null as string | null, answers: true as boolean | 'other' }
  const write = async (path: string, text: string, over: string) => {
    await Promise.resolve()
    if (state.fails) return { ok: false as const, error: state.fails }
    if (disk[path] === null) return { ok: false as const, error: `${path} is no longer in the Notes folder` }
    if (disk[path] !== over) return { ok: true as const, value: disk[path]! }
    held[path] = disk[path] = text
    return { ok: true as const, value: null }
  }
  const changes = new BoardChanges('Act 1.canvas', write, (message) => told.push(message), () => {})
  const files = {
    text: async (path: string) => held[path] ?? null,
    get: (path: string) => held[path],
    write,
    async make(path: string, text: string) {
      if (state.fails || disk[path]) return { ok: false as const, error: state.fails ?? `${path} already exists` }
      held[path] = disk[path] = text
      return { ok: true as const, value: null }
    },
    isGone: async (path: string) => disk[path] === null,
  }
  const typing = new CardTyping(files, changes, async (question, label) => (asked.push(`${question} [${label}]`), state.answers), (message) => told.push(message), (now) => unsaved.push(now))
  changes.onChange(typing.follow)
  changes.file(BOARD)
  const card = (id: string) => readBoard(changes.now.text!)!.cards.find((c) => c.id === id) as BoardCard & { type: 'file' | 'text' }
  /** Another app, or the Note's own window, wrote this, and the app has seen it. */
  const elsewhere = (path: string, text: string | null) => {
    disk[path] = text
    if (path.endsWith('.canvas')) changes.file(text)
    else held[path] = text
    typing.follow()
  }
  return { typing, changes, disk, state, told, asked, unsaved, card, elsewhere }
}

describe('typing in a text card', () => {
  it('goes in the board as one step once the DM stops, and says at the first key that it is not saved', async () => {
    const { typing, changes, disk, unsaved, card } = opened()
    await typing.start(card('salt'))
    expect(typing.text).toBe('Salt')
    typing.edit('Salt r')
    expect(unsaved.at(-1)).toBe(true)
    typing.edit('Salt road')
    expect(disk['Act 1.canvas']).toBe(BOARD)
    expect(await typing.stop()).toBe(true)
    expect(typing.now).toBeNull()
    expect(unsaved.at(-1)).toBe(false)
    await changes.save()
    expect(disk['Act 1.canvas']).toBe(BOARD.replace('"text":"Salt"', '"text":"Salt road"'))
    changes.undo()
    await changes.save()
    expect(disk['Act 1.canvas']).toBe(BOARD)
  })

  it('a new one is on the board once something is typed in it, in one step, and not at all when nothing is', async () => {
    const { typing, changes, card } = opened()
    for (const text of ['', ' \n']) {
      await typing.start(NEW)
      typing.edit(text)
      expect(await typing.stop()).toBe(true)
      expect(changes.now.text).toBe(BOARD)
    }
    await typing.start(NEW)
    // Larger while the DM types in it: it has no other place than here.
    typing.place('new', { x: 0, y: 300, width: 300, height: 120 })
    typing.edit('The bell tolls')
    await typing.stop()
    expect(card('new')).toMatchObject({ text: 'The bell tolls', width: 300, height: 120 })
    changes.undo()
    expect(changes.now.text).toBe(BOARD)
  })

  it('a card on the board that the DM empties stays, and one resized meanwhile is the board’s to change', async () => {
    const { typing, card } = opened()
    await typing.start(card('salt'))
    expect(typing.place('salt', { x: 0, y: 0, width: 300, height: 120 })).toBe(false)
    typing.edit('')
    await typing.stop()
    expect(card('salt')).toMatchObject({ text: '' })
  })

  it('is kept when another app takes the card off meanwhile: it comes back where it was last, with what is typed', async () => {
    const { typing, changes, card, elsewhere, told } = opened()
    await typing.start(card('salt'))
    typing.edit('Salt road')
    changes.change((board) => placeCards(board, new Map([['salt', { x: 40 }]])))
    await changes.save()
    elsewhere('Act 1.canvas', removeCards(BOARD, ['salt']).text)
    expect(typing.now?.card).toMatchObject({ id: 'salt', x: 40 })
    expect(await typing.stop()).toBe(true)
    expect(card('salt')).toMatchObject({ text: 'Salt road', x: 40 })
    expect(told).toEqual([])
  })

  it('shows what another app wrote in it while nothing is typed yet, and else takes its place, which Undo gives back', async () => {
    const { typing, changes, card, elsewhere } = opened()
    await typing.start(card('salt'))
    elsewhere('Act 1.canvas', BOARD.replace('"Salt"', '"Pepper"'))
    expect([typing.text, typing.now?.loads, typing.now?.unsaved]).toEqual(['Pepper', 1, false])
    typing.edit('Pepper road')
    elsewhere('Act 1.canvas', BOARD.replace('"Salt"', '"Sugar"'))
    expect([typing.text, typing.now?.loads]).toEqual(['Pepper road', 1])
    await typing.stop()
    expect(card('salt')).toMatchObject({ text: 'Pepper road' })
    changes.undo()
    expect(card('salt')).toMatchObject({ text: 'Sugar' })
  })

  it('stays in its card while the board’s file is gone, where nothing can be written', async () => {
    const { typing, card, elsewhere, told, disk, changes } = opened()
    await typing.start(card('salt'))
    typing.edit('Salt road')
    elsewhere('Act 1.canvas', null)
    expect(await typing.stop()).toBe(false)
    expect([typing.now?.card.id, typing.text, typing.now?.unsaved]).toEqual(['salt', 'Salt road', true])
    expect(told).toEqual(['What you typed could not be saved: Act 1 is not in the Notes folder any more. It stays in its card.'])
    elsewhere('Act 1.canvas', BOARD)
    expect(await typing.stop()).toBe(true)
    await changes.save()
    expect(disk['Act 1.canvas']).toContain('Salt road')
  })
})

describe('typing in a Note’s card', () => {
  it('goes in the Note, and not in the board or its Undo', async () => {
    const { typing, changes, disk, card, unsaved } = opened()
    await typing.start(card('ferry'))
    expect(typing.text).toBe(FERRY)
    typing.edit(`${FERRY}Nine aboard.\n`)
    expect(await typing.stop()).toBe(true)
    expect(disk['The ferry.md']).toBe(`${FERRY}Nine aboard.\n`)
    expect([typing.now, unsaved.at(-1)]).toEqual([null, false])
    changes.undo()
    expect(changes.now.text).toBe(BOARD)
    expect(disk['The ferry.md']).toBe(`${FERRY}Nine aboard.\n`)
  })

  it('saves in between without ending, and writes what was typed while it saved too', async () => {
    const { typing, disk, card } = opened()
    await typing.start(card('ferry'))
    typing.edit('One')
    const saving = typing.save()
    typing.edit('One two')
    expect(await saving).toBe(true)
    expect(disk['The ferry.md']).toBe('One two')
    expect(typing.now).toMatchObject({ unsaved: false })
  })

  it('asks as a Note’s window does when the Note was changed elsewhere, and keeps what is typed until the DM says so', async () => {
    const { typing, disk, card, elsewhere, asked, state } = opened()
    await typing.start(card('ferry'))
    typing.edit('Mine')
    elsewhere('The ferry.md', 'Theirs')
    expect(typing.text).toBe('Mine')
    state.answers = false
    expect(await typing.stop()).toBe(false)
    expect(asked).toEqual(['The ferry was changed elsewhere since it was opened here. Save over those changes? [Save over them]'])
    expect([disk['The ferry.md'], typing.text, typing.now?.unsaved]).toEqual(['Theirs', 'Mine', true])
    state.answers = true
    expect(await typing.stop()).toBe(true)
    expect(disk['The ferry.md']).toBe('Mine')
  })

  it('is not asked about when another app wrote just that', async () => {
    const { typing, disk, asked, card } = opened()
    await typing.start(card('ferry'))
    typing.edit(`${FERRY}Nine aboard.`)
    disk['The ferry.md'] = `${FERRY}Nine aboard.`
    expect(await typing.stop()).toBe(true)
    expect(asked).toEqual([])
  })

  it('doesn’t begin once the DM types in another card, which its slower file left the time for', async () => {
    const { typing, disk, card } = opened()
    const slow = typing.start(card('ferry'))
    await typing.start(card('salt'))
    typing.edit('Salt road')
    await slow
    expect([typing.now!.card.id, typing.text]).toEqual(['salt', 'Salt road'])
    expect(disk['The ferry.md']).toBe(FERRY)
  })

  it('holds the keys pressed while another is still being saved or its file is read, for its editor, and none before or after that', async () => {
    const { typing, card, state } = opened()
    const press = (key: string) => typing.hold({ key } as KeyboardEvent)
    const early = () => typing.now?.early.map(({ key }) => key)
    expect(press('a')).toBe(false)
    await typing.start(card('salt'))
    expect([press('b'), early()]).toEqual([false, []])
    await typing.stop()

    const reading = typing.start(card('ferry'))
    expect([press('c'), press('Delete')]).toEqual([true, true])
    await reading
    expect([press('d'), early()]).toEqual([false, ['c', 'Delete']])

    typing.edit('Mine')
    const saving = typing.start(card('salt'))
    expect(press('e')).toBe(true)
    await saving
    expect([typing.now?.card.id, early(), typing.text]).toEqual(['salt', ['e'], 'Salt'])

    // Nothing to type them in.
    await typing.start(card('ferry'))
    typing.edit('Mine too')
    state.fails = 'EACCES: permission denied'
    const fails = typing.start(card('salt'))
    expect(press('f')).toBe(true)
    await fails
    expect([press('g'), typing.now?.card.id, early()]).toEqual([false, 'ferry', []])
  })

  it('holds them from the start for a card that is still being made, and lets them go to the board again when it could not be', async () => {
    const { typing, card } = opened()
    const press = (key: string) => typing.hold({ key } as KeyboardEvent)
    await typing.start(card('salt'))
    let make!: (card: TypedCard | null) => void
    const starting = typing.start(new Promise((made) => (make = made)))
    expect(press('a')).toBe(true)
    await new Promise((later) => setTimeout(later))
    expect([press('b'), typing.now]).toEqual([true, null])
    make(card('ferry'))
    await starting
    expect([typing.now!.card.id, typing.text, typing.now!.early.map(({ key }) => key)]).toEqual(['ferry', FERRY, ['a', 'b']])

    const failing = typing.start(Promise.resolve(null))
    expect(press('c')).toBe(true)
    await failing
    expect([press('d'), typing.now]).toEqual([false, null])
  })

  it('stays in the card when it can’t be saved, and no other card is typed in meanwhile', async () => {
    const { typing, disk, card, told, state } = opened()
    await typing.start(card('ferry'))
    typing.edit('Mine')
    state.fails = 'EACCES: permission denied'
    await typing.start(card('salt'))
    expect([typing.now?.card.id, typing.text, typing.now?.unsaved]).toEqual(['ferry', 'Mine', true])
    expect(told).toEqual(['What you typed could not be saved: EACCES: permission denied. It stays in its card.'])
    state.fails = null
    await typing.start(card('salt'))
    expect([typing.now?.card.id, disk['The ferry.md']]).toEqual(['salt', 'Mine'])
  })

  it('makes a Note that was deleted meanwhile again, as its window does', async () => {
    const { typing, disk, card, elsewhere, asked } = opened()
    await typing.start(card('ferry'))
    typing.edit('Mine')
    elsewhere('The ferry.md', null)
    expect(await typing.stop()).toBe(true)
    expect([disk['The ferry.md'], asked]).toEqual(['Mine', []])
  })

  it('follows the Note to its new name', async () => {
    const { typing, disk, card, elsewhere } = opened()
    await typing.start(card('ferry'))
    typing.edit('Mine')
    elsewhere('The lost ferry.md', FERRY)
    elsewhere('The ferry.md', null)
    elsewhere('Act 1.canvas', BOARD.replace('The ferry.md', 'The lost ferry.md'))
    expect(await typing.stop()).toBe(true)
    expect([disk['The lost ferry.md'], disk['The ferry.md']]).toEqual(['Mine', null])
  })

  it('is saved in the Note when its card is off the board, which doesn’t get it back', async () => {
    const { typing, changes, disk, card, elsewhere } = opened()
    await typing.start(card('ferry'))
    typing.edit('Mine')
    const without = removeCards(BOARD, ['ferry']).text
    elsewhere('Act 1.canvas', without)
    expect(typing.now?.card).toMatchObject({ id: 'ferry' })
    expect(await typing.stop()).toBe(true)
    expect([disk['The ferry.md'], changes.now.text]).toEqual(['Mine', without])
  })
})

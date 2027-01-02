import { describe, expect, it } from 'vitest'
import { placeCards, readBoard, removeCards, type BoardChange } from '../../../../core/storyBoard'
import { BoardChanges } from './boardChanges'

const BOARD = `{
	"nodes":[
		{"id":"salt","type":"text","text":"Salt","x":0,"y":0,"width":100,"height":50},
		{"id":"gaol","type":"text","text":"Gaol","x":200,"y":0,"width":100,"height":50}
	],
	"edges":[]
}`
const move =
  (id: string, x: number): BoardChange =>
  (board) =>
    placeCards(board, new Map([[id, { x }]]))
/** Where each card in `text` lies across the board. */
const places = (text: string | null | undefined) => Object.fromEntries(readBoard(text!)!.cards.map((c) => [c.id, c.x]))

/** A board opened from a file, which writes as `NotesStore.writeOver` does, and only once `disk.ready`. */
function opened(text = BOARD) {
  const disk = { text: text as string | null, writes: [] as string[], fails: null as string | null, ready: Promise.resolve() }
  const told: string[] = []
  /** Whether something is not saved, each time it says so. */
  const unsaved: boolean[] = []
  const board = new BoardChanges(
    'Act 1.canvas',
    async (path, text, over) => {
      await disk.ready
      if (disk.fails) return { ok: false, error: disk.fails }
      if (disk.text === null) return { ok: false, error: `${path} is no longer in the Notes folder` }
      if (disk.text !== over) return { ok: true, value: disk.text }
      disk.writes.push((disk.text = text))
      return { ok: true, value: null }
    },
    (message) => told.push(message),
    (now) => unsaved.push(now),
  )
  board.file(text)
  return { board, disk, told, unsaved }
}

describe('how a change enters a Story Board', () => {
  it('shows a change at once and writes it to the file', async () => {
    const { board, disk } = opened()
    board.change(move('salt', 40))
    expect(places(board.now.text)).toEqual({ salt: 40, gaol: 200 })
    expect(disk.text).toBe(BOARD)
    expect(await board.save()).toBe(true)
    expect(disk.text).toBe(BOARD.replace('"x":0', '"x":40'))
  })

  it('keeps both of two changes, the second made while the first is being written', async () => {
    const { board, disk } = opened()
    board.change(move('salt', 40))
    board.change(move('gaol', 300))
    expect(await board.save()).toBe(true)
    expect(places(disk.text)).toEqual({ salt: 40, gaol: 300 })
    expect(places(board.now.text)).toEqual({ salt: 40, gaol: 300 })
  })

  it('writes nothing for a change that changes nothing, and has nothing to undo after it', async () => {
    const { board, disk } = opened()
    board.change(move('salt', 0))
    board.undo()
    expect(await board.save()).toBe(true)
    expect(disk.writes).toEqual([])
  })
})

describe('Undo on a Story Board', () => {
  it('goes back and forward one change at a time, in the file too', async () => {
    const { board, disk } = opened()
    board.change(move('salt', 40))
    await board.save()
    board.change(move('gaol', 300))
    await board.save()
    board.undo()
    expect(places(board.now.text)).toEqual({ salt: 40, gaol: 200 })
    await board.save()
    expect(places(disk.text)).toEqual({ salt: 40, gaol: 200 })
    board.undo()
    await board.save()
    expect(disk.text).toBe(BOARD)
    board.undo()
    board.redo()
    board.redo()
    board.redo()
    await board.save()
    expect(places(disk.text)).toEqual({ salt: 40, gaol: 300 })
  })

  it('has nothing to do again after a new change', async () => {
    const { board, disk } = opened()
    board.change(move('salt', 40))
    board.undo()
    board.change(move('gaol', 300))
    board.redo()
    await board.save()
    expect(places(disk.text)).toEqual({ salt: 0, gaol: 300 })
  })

  it('undoes a change that is still being written', async () => {
    const { board, disk, told } = opened()
    board.change(move('salt', 40))
    board.undo()
    expect(await board.save()).toBe(true)
    expect(disk.text).toBe(BOARD)
    board.redo()
    await board.save()
    expect(places(disk.text)).toEqual({ salt: 40, gaol: 200 })
    expect(told).toEqual([])
  })
})

describe('a Story Board another app changes too', () => {
  /** What another app left in the file, which the window hears of a little later. */
  const THEIRS = BOARD.replace('"x":200', '"x":900')

  it('shows what the other app left, and Undo starts again', async () => {
    const { board, disk } = opened()
    board.change(move('salt', 40))
    await board.save()
    board.file((disk.text = THEIRS))
    expect(board.now.text).toBe(THEIRS)
    board.undo()
    expect(await board.save()).toBe(true)
    expect(disk.text).toBe(THEIRS)
    board.change(move('salt', 10))
    board.undo()
    await board.save()
    expect(disk.text).toBe(THEIRS)
  })

  it('keeps a change of the other app that came in between, and makes the DM’s in that version', async () => {
    const { board, disk, told } = opened()
    disk.text = THEIRS
    board.change(move('salt', 40))
    expect(await board.save()).toBe(true)
    expect(disk.text).toBe(THEIRS.replace('"x":0', '"x":40'))
    expect(board.now.text).toBe(disk.text)
    expect(told).toEqual([])
    board.undo()
    await board.save()
    expect(disk.text).toBe(THEIRS)
  })

  it('does so too when it hears of that while it writes', async () => {
    const { board, disk } = opened()
    let write = () => {}
    disk.ready = new Promise((done) => (write = done))
    board.change(move('salt', 40))
    board.change(move('salt', 60))
    board.file((disk.text = THEIRS))
    expect(places(board.now.text)).toEqual({ salt: 60, gaol: 900 })
    write()
    expect(await board.save()).toBe(true)
    expect(places(disk.text)).toEqual({ salt: 60, gaol: 900 })
  })

  it('drops a change of a card the other app took off, and says so', async () => {
    const { board, disk, told } = opened()
    const without = removeCards(BOARD, ['salt']).text
    disk.text = without
    board.change(move('salt', 40))
    expect(await board.save()).toBe(true)
    expect(disk.text).toBe(without)
    expect(board.now.text).toBe(without)
    expect(told).toEqual(['Another app took a card you changed off the Story Board, so that change is gone.'])
  })

  it('is not confused by hearing of its own writing', async () => {
    const { board, disk } = opened()
    board.change(move('salt', 40))
    await board.save()
    board.file(disk.text)
    board.undo()
    await board.save()
    expect(disk.text).toBe(BOARD)
  })
})

describe('a Story Board that can’t be saved', () => {
  it('says why and keeps the change, which goes with the next one', async () => {
    const { board, disk, told } = opened()
    disk.fails = 'the disk is full'
    board.change(move('salt', 40))
    expect(await board.save()).toBe(false)
    expect(told).toEqual(['Act 1 could not be saved: the disk is full. Your changes stay here and are tried again with the next one.'])
    expect(board.now).toMatchObject({ unsaved: true })
    expect(places(board.now.text)).toEqual({ salt: 40, gaol: 200 })
    expect(disk.text).toBe(BOARD)
    disk.fails = null
    board.change(move('gaol', 300))
    expect(await board.save()).toBe(true)
    expect(board.now).toMatchObject({ unsaved: false })
    expect(places(disk.text)).toEqual({ salt: 40, gaol: 300 })
  })

  it('makes the change that stayed in what another app writes meanwhile', async () => {
    const { board, disk } = opened()
    disk.fails = 'the disk is full'
    board.change(move('salt', 40))
    await board.save()
    disk.fails = null
    board.file((disk.text = BOARD.replace('"x":200', '"x":900')))
    expect(await board.save()).toBe(true)
    expect(places(disk.text)).toEqual({ salt: 40, gaol: 900 })
  })

  it('says so when what another app writes undoes an Undo that stayed', async () => {
    const { board, disk, told } = opened()
    board.change(move('salt', 40))
    await board.save()
    disk.fails = 'the disk is full'
    board.undo()
    await board.save()
    disk.fails = null
    board.file((disk.text = disk.text!.replace('"x":200', '"x":900')))
    expect(await board.save()).toBe(true)
    expect(places(board.now.text)).toEqual({ salt: 40, gaol: 900 })
    expect(told.at(-1)).toBe('Another app changed the Story Board before your Undo was saved, so that is gone.')
  })

  it('never writes over a damaged file, and saves once it can be read again', async () => {
    const { board, disk, told } = opened()
    board.file((disk.text = BOARD.slice(0, 90)))
    expect(board.now).toMatchObject({ text: BOARD, file: 'damaged' })
    board.change(move('salt', 40))
    expect(places(board.now.text)).toEqual({ salt: 40, gaol: 200 })
    expect(await board.save()).toBe(false)
    expect(board.now).toMatchObject({ unsaved: true })
    expect(disk.writes).toEqual([])
    expect(new Set(told)).toEqual(new Set(['Act 1 could not be saved: its file is damaged. Your changes stay here and are tried again with the next one.']))
    board.file((disk.text = BOARD))
    expect(board.now).toMatchObject({ file: 'whole' })
    expect(await board.save()).toBe(true)
    expect(places(disk.text)).toEqual({ salt: 40, gaol: 200 })
  })

  it('takes a file another app empties for damaged until it is written anew, and makes the change in that', async () => {
    const { board, disk, told } = opened()
    disk.fails = 'the disk is full'
    board.change(move('salt', 40))
    await board.save()
    disk.fails = null
    board.file((disk.text = ''))
    expect(board.now).toMatchObject({ file: 'damaged', unsaved: true })
    expect(places(board.now.text)).toEqual({ salt: 40, gaol: 200 })
    expect(await board.save()).toBe(false)
    expect(disk.writes).toEqual([])
    board.file((disk.text = BOARD.replace('"x":200', '"x":900')))
    expect(board.now).toMatchObject({ file: 'whole' })
    expect(await board.save()).toBe(true)
    expect(places(disk.text)).toEqual({ salt: 40, gaol: 900 })
    expect(told.filter((message) => message.startsWith('Another app'))).toEqual([])
  })

  it('does so too when it only then finds the file empty, and keeps Undo when the same comes back', async () => {
    const { board, disk } = opened()
    board.change(move('gaol', 300))
    await board.save()
    const left = disk.text
    disk.text = '\n'
    board.change(move('salt', 40))
    expect(await board.save()).toBe(false)
    expect(disk.text).toBe('\n')
    expect(board.now).toMatchObject({ file: 'damaged' })
    board.file((disk.text = left))
    expect(await board.save()).toBe(true)
    board.undo()
    board.undo()
    await board.save()
    expect(disk.text).toBe(BOARD)
  })

  it('leaves a board as it is that was empty when it was opened, or that the DM emptied', async () => {
    const { board, disk, told } = opened('')
    expect(board.now).toMatchObject({ text: '', file: 'whole' })
    const add: BoardChange = () => ({ text: BOARD, gone: false })
    board.change(add)
    await board.save()
    expect(disk.text).toBe(BOARD)
    let write = () => {}
    disk.ready = new Promise((done) => (write = done))
    board.undo()
    // Heard of before the answer to the writing is in, and again after it.
    board.file('')
    expect(board.now).toMatchObject({ text: '', file: 'whole' })
    write()
    expect(await board.save()).toBe(true)
    board.file((disk.text = ''))
    expect(board.now).toMatchObject({ text: '', file: 'whole' })
    board.redo()
    expect(await board.save()).toBe(true)
    expect(disk.text).toBe(BOARD)
    expect(told).toEqual([])
  })

  it('never writes over a file it only then finds damaged', async () => {
    const { board, disk } = opened()
    disk.text = BOARD.slice(0, 90)
    board.change(move('salt', 40))
    expect(await board.save()).toBe(false)
    expect(disk.writes).toEqual([])
    expect(board.now).toMatchObject({ file: 'damaged', unsaved: true })
  })

  it('never makes a file again that is gone, and goes on where it was when that comes back', async () => {
    const { board, disk, told } = opened()
    board.change(move('gaol', 300))
    await board.save()
    const left = disk.text
    disk.text = null
    board.change(move('salt', 40))
    expect(await board.save()).toBe(false)
    expect(told).toEqual(['Act 1 could not be saved: Act 1.canvas is no longer in the Notes folder. Your changes stay here and are tried again with the next one.'])
    board.file(null)
    expect(board.now).toMatchObject({ file: 'gone', unsaved: true })
    expect(await board.save()).toBe(false)
    expect(told.at(-1)).toBe('Act 1 could not be saved: its file is not in the Notes folder any more. Your changes stay here and are tried again with the next one.')
    board.file((disk.text = left))
    expect(await board.save()).toBe(true)
    board.undo()
    board.undo()
    await board.save()
    expect(disk.text).toBe(BOARD)
  })

  it('shows a file that is damaged or gone from the start as that, and nothing can be changed', async () => {
    for (const [text, file] of [['{', 'damaged'], [null, 'gone']] as const) {
      const { board, disk } = opened()
      const other = new BoardChanges('Act 1.canvas', async () => ({ ok: true, value: null }), () => {}, () => {})
      other.file(text)
      other.change(move('salt', 40))
      expect(other.now).toMatchObject({ text: undefined, file })
      expect(await other.save()).toBe(true)
      other.file(BOARD)
      expect(other.now).toMatchObject({ text: BOARD, file: 'whole' })
      expect([board.now.text, disk.text]).toEqual([BOARD, BOARD])
    }
  })
})

it('says that something is not saved from the change itself until it is in the file', async () => {
  const { board, disk, unsaved } = opened()
  expect(unsaved.at(-1)).toBe(false)
  disk.fails = 'the disk is full'
  board.change(move('salt', 40))
  expect(unsaved.at(-1)).toBe(true)
  await board.save()
  expect(unsaved.at(-1)).toBe(true)
  disk.fails = null
  board.change(move('gaol', 300))
  expect(await board.save()).toBe(true)
  expect(unsaved.at(-1)).toBe(false)
})

it('keeps Undo when the file is renamed or moved', async () => {
  const { board, disk } = opened()
  board.change(move('salt', 40))
  await board.save()
  board.path = 'Act one.canvas'
  board.file(null)
  board.file(disk.text)
  board.undo()
  expect(await board.save()).toBe(true)
  expect(disk.text).toBe(BOARD)
})

it('tells who listens of every change, until they stop', async () => {
  const { board } = opened()
  let heard = 0
  const stop = board.onChange(() => heard++)
  board.change(move('salt', 40))
  expect(heard).toBe(1)
  await board.save()
  expect(heard).toBe(1)
  board.file('{')
  expect(heard).toBe(2)
  stop()
  board.undo()
  expect(heard).toBe(2)
})

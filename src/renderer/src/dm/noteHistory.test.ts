import { describe, expect, it } from 'vitest'
import { EMPTY_HISTORY, back, currentNote, forward, moveInHistory, openInHistory, removeFromHistory } from './noteHistory'

const visit = (...paths: string[]) => paths.reduce(openInHistory, EMPTY_HISTORY)

describe('the Notes drawer history', () => {
  it('goes back and forward through the Notes opened', () => {
    const h = visit('A.md', 'B.md', 'C.md')
    expect(currentNote(h)).toBe('C.md')
    expect(currentNote(back(back(h)))).toBe('A.md')
    expect(currentNote(forward(back(back(h))))).toBe('B.md')
    expect(back(visit('A.md'))).toEqual(visit('A.md'))
    expect(forward(h)).toEqual(h)
  })

  it('drops the forward Notes when a new one opens, and does not repeat the open one', () => {
    const h = openInHistory(back(visit('A.md', 'B.md')), 'C.md')
    expect(h).toEqual(visit('A.md', 'C.md'))
    expect(openInHistory(h, 'C.md')).toEqual(h)
  })

  it('follows a rename or move of a Note or folder', () => {
    const h = moveInHistory(visit('NPCs/Bob.md', 'Index.md', 'NPCs/Gilda.md'), 'NPCs', 'People')
    expect(h).toEqual(visit('People/Bob.md', 'Index.md', 'People/Gilda.md'))
    expect(currentNote(moveInHistory(visit('Index.md'), 'Index.md', 'Home.md'))).toBe('Home.md')
  })

  it('forgets a deleted Note or folder', () => {
    expect(removeFromHistory(visit('NPCs/Bob.md', 'Index.md', 'NPCs/Gilda.md'), 'NPCs')).toEqual(visit('Index.md'))
    expect(currentNote(removeFromHistory(visit('Index.md'), 'Index.md'))).toBeNull()
  })
})

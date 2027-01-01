import { describe, expect, it } from 'vitest'
import { noteName, pinLabel } from './notePins'

describe('what a Note Pin reads on the DM Map (#317)', () => {
  const paths = ['Places/The ruined hall.md', 'Old map.png']

  it('its Note’s name, or an image’s file name', () => {
    expect(pinLabel('Places/The ruined hall.md', paths)).toBe('The ruined hall')
    expect(pinLabel('Old map.png', paths)).toBe('Old map.png')
  })

  it('Not found once the Note is in .trash or gone from the Notes folder', () => {
    expect(pinLabel('.trash/The ruined hall.md', paths)).toBe('Not found')
    expect(pinLabel('Gone.md', paths)).toBe('Not found')
  })

  it('its name while the Notes folder is still being listed', () => {
    expect(pinLabel('Gone.md', null)).toBe('Gone')
  })
})

describe('the name a file in the Notes folder is shown by', () => {
  it('a Note’s and a Story Board’s has no ending, any other keeps it', () => {
    expect(['NPCs/Bob.md', 'Story/Chapter 1.canvas', 'Old.CANVAS', 'Old map.png', 'Chapter 1.canvas.md'].map(noteName)).toEqual(['Bob', 'Chapter 1', 'Old', 'Old map.png', 'Chapter 1.canvas'])
  })
})

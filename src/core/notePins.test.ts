import { describe, expect, it } from 'vitest'
import { pinLabel } from './notePins'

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

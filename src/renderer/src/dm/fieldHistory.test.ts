import { describe, expect, it } from 'vitest'
import { fieldHistory, recordTyping, stepFieldHistory } from './fields'

describe('a text field’s own undo history (#139)', () => {
  it('undoes typing step by step back to the value it had on entry, then has nothing left', () => {
    let h = fieldHistory('Gob')
    h = recordTyping(h, 'Gobl')
    h = recordTyping(h, 'Gobli')
    let step = stepFieldHistory(h, 'Gobli', 'undo')
    expect(step?.value).toBe('Gobl')
    step = stepFieldHistory(step!.history, 'Gobl', 'undo')
    expect(step?.value).toBe('Gob')
    expect(stepFieldHistory(step!.history, 'Gob', 'undo')).toBeNull()
  })

  it('redoes what was undone, and new typing drops the redo steps', () => {
    let h = recordTyping(recordTyping(fieldHistory(''), 'a'), 'ab')
    const back = stepFieldHistory(h, 'ab', 'undo')!
    expect(stepFieldHistory(back.history, 'a', 'redo')?.value).toBe('ab')
    h = recordTyping(back.history, 'ax')
    expect(stepFieldHistory(h, 'ax', 'redo')).toBeNull()
    expect(stepFieldHistory(h, 'ax', 'undo')?.value).toBe('a')
  })

  it('starts over from the current value when the field was changed from outside (e.g. a Project undo)', () => {
    const h = recordTyping(fieldHistory('Goblin'), 'Goblin 2')
    expect(stepFieldHistory(h, 'Orc', 'undo')).toBeNull()
  })
})

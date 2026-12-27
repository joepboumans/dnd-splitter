import { describe, expect, it } from 'vitest'
import { lastNoteEditor } from './lastNoteEditor'

describe('the Note editor last worked in (#325)', () => {
  const setup = () => {
    const saved: string[] = []
    const editors = lastNoteEditor()
    const first = () => void saved.push('first')
    const second = () => void saved.push('second')
    return { saved, editors, first, second }
  }

  it('saves nothing before any Note editor was focused', () => {
    const { saved, editors } = setup()
    editors.save()
    expect(saved).toEqual([])
  })

  it('saves the editor focused last, wherever focus went since', () => {
    const { saved, editors, first, second } = setup()
    editors.focused(first)
    editors.focused(second)
    editors.save()
    editors.focused(first)
    editors.save()
    expect(saved).toEqual(['second', 'first'])
  })

  it('forgets an editor once it closes, but not when another one closes', () => {
    const { saved, editors, first, second } = setup()
    editors.focused(first)
    editors.gone(second)
    editors.save()
    editors.gone(first)
    editors.save()
    expect(saved).toEqual(['first'])
  })
})

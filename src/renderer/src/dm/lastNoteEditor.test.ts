import { describe, expect, it } from 'vitest'
import { lastNoteEditor } from './lastNoteEditor'

describe('the Note editor last worked in (#325)', () => {
  const setup = () => {
    const saved: string[] = []
    const editors = lastNoteEditor()
    const drawer = () => void saved.push('drawer')
    const window1 = () => void saved.push('window 1')
    return { saved, editors, drawer, window1 }
  }

  it('saves nothing before any Note editor was focused', () => {
    const { saved, editors } = setup()
    editors.save()
    expect(saved).toEqual([])
  })

  it('saves the editor focused last, wherever focus went since', () => {
    const { saved, editors, drawer, window1 } = setup()
    editors.focused(drawer)
    editors.focused(window1)
    editors.save()
    editors.focused(drawer)
    editors.save()
    expect(saved).toEqual(['window 1', 'drawer'])
  })

  it('forgets an editor once it closes, but not when another one closes', () => {
    const { saved, editors, drawer, window1 } = setup()
    editors.focused(drawer)
    editors.gone(window1)
    editors.save()
    editors.gone(drawer)
    editors.save()
    expect(saved).toEqual(['drawer'])
  })
})

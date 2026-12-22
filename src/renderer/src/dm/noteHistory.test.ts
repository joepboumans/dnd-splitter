import { describe, expect, it } from 'vitest'
import { EMPTY_HISTORY, back, currentNote, forward, moveInHistory, openInHistory, historyStep, oneStepPerClick, removeFromHistory } from './noteHistory'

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

describe('going back and forward through the Notes from the mouse and keyboard', () => {
  it('takes the mouse Back and Forward buttons', () => {
    expect(historyStep({ button: 3 })).toBe(back)
    expect(historyStep({ button: 4 })).toBe(forward)
    expect(historyStep({ button: 0 })).toBeNull()
    expect(historyStep({ button: 2 })).toBeNull()
  })

  it('takes Alt+Left and Alt+Right, not the arrows alone', () => {
    expect(historyStep({ key: 'ArrowLeft', altKey: true })).toBe(back)
    expect(historyStep({ key: 'ArrowRight', altKey: true })).toBe(forward)
    expect(historyStep({ key: 'ArrowLeft', altKey: false })).toBeNull()
    expect(historyStep({ key: 'ArrowUp', altKey: true })).toBeNull()
  })

  it('takes the Windows mouse buttons from the app window only while the pointer was last over the drawer', () => {
    expect(historyStep({ command: 'browser-backward', overDrawer: true })).toBe(back)
    expect(historyStep({ command: 'browser-forward', overDrawer: true })).toBe(forward)
    expect(historyStep({ command: 'browser-backward', overDrawer: false })).toBeNull()
  })
})

describe('one step per mouse Back/Forward click (#313)', () => {
  const gate = () => {
    let t = 0
    const pass = oneStepPerClick(() => t)
    return { pass, wait: (ms: number) => void (t += ms) }
  }

  it('takes the page mouseup and drops the app-command that follows it', () => {
    const { pass, wait } = gate()
    expect(pass('mouse')).toBe(true)
    wait(100)
    expect(pass('command')).toBe(false)
  })

  it('takes the app-command and drops the page mouseup that follows it', () => {
    const { pass, wait } = gate()
    expect(pass('command')).toBe(true)
    wait(100)
    expect(pass('mouse')).toBe(false)
  })

  it('takes every click: a second click of the same kind, and one after 500 ms', () => {
    const { pass, wait } = gate()
    expect(pass('mouse')).toBe(true)
    wait(100)
    expect(pass('mouse')).toBe(true)
    wait(600)
    expect(pass('command')).toBe(true)
    wait(50)
    expect(pass('mouse')).toBe(false)
    wait(50)
    expect(pass('mouse')).toBe(true)
  })
})

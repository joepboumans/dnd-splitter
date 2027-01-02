import { expect, it } from 'vitest'
import { leavesBoard } from './boardKeys'

const press = (key: string, { code = '', ctrlKey = false, metaKey = false, altKey = false } = {}) => leavesBoard({ key, code, ctrlKey, metaKey, altKey })

it('keeps the Map’s keys in a Story Board, and lets go those of the Vault, Search all, a Note’s save and the help', () => {
  for (const key of ['r', 'R', 't', 'n', 'g', 'Enter', ' ', 'Delete', 'Backspace', 'ArrowLeft', 'Tab', '+', '0', '[', 'F7']) expect(press(key), key).toBe(false)
  for (const key of ['z', 'Z', 'y', 'Enter', 'j', 'l']) expect(press(key, { ctrlKey: true }), `Ctrl+${key}`).toBe(false)
  expect(press('l', { altKey: true })).toBe(false)
  for (const key of ['j', 'J', 'l', 'L', '?', 'Escape', 'Shift', 'Control', 'Alt', 'Meta']) expect(press(key), key).toBe(true)
  expect(press(' ', { code: 'Space', ctrlKey: true })).toBe(true)
  for (const mod of ['ctrlKey', 'metaKey']) expect(press('s', { [mod]: true })).toBe(true)
  // With AltGr, as some keyboards type it.
  expect(press('?', { ctrlKey: true, altKey: true })).toBe(true)
})

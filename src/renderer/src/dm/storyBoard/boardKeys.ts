/** The part of a key press this needs. */
type Press = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey'>

/** React Flow listens for these itself, in the page. */
export const MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta'])

/**
 * Whether a key pressed in a Story Board goes on to the DM View: the Vault's J and L, Search all, saving a Note and the help. Any other would
 * be a shortcut of the Map, which the board lies over. Esc is the window's (`WindowFrame`).
 */
export function leavesBoard({ key, code, ctrlKey, metaKey, altKey }: Press): boolean {
  if (key === 'Escape' || key === '?' || MODIFIERS.has(key)) return true
  if (altKey) return false
  const letter = key.toLowerCase()
  return ctrlKey || metaKey ? code === 'Space' || letter === 's' : letter === 'j' || letter === 'l'
}

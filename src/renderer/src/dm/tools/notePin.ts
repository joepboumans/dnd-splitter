// Pin on Map (#399): puts a Note Pin of the Note, image or Story Board picked in the Vault where the DM clicks, once.
import { noteName } from '../../../../core/notePins'
import { emptyPreview, run, type MapTool, type PointerInput, type ToolContext } from './context'

export function notePinTool(ctx: ToolContext): MapTool {
  let pointer: PointerInput | null = null
  /** Clicked: until the DM View leaves this Tool, another click must not pin it again. */
  let pinned = false
  return {
    cursor: 'crosshair',
    // Dragging pans, as everywhere.
    press: () => false,
    move(input) {
      pointer = input
    },
    release() {},
    click({ map }) {
      const path = ctx.pinning()
      if (!path || pinned) return
      pinned = true
      void run(ctx, { type: 'addNotePin', path, ...map }).then(() => ctx.callbacks.onNotePinned())
    },
    cancel() {
      pointer = null
    },
    busy: () => false,
    preview() {
      const path = ctx.pinning()
      return { ...emptyPreview(), label: path && pointer && !pinned ? { text: `Pin ${noteName(path)} here`, at: pointer.map } : null }
    },
  }
}

import { useEffect, useMemo, useRef } from 'react'
import { NoteView } from '../NoteView'
import { useBoard } from './boardHost'
import type { Typing } from './cardTyping'

/** What belongs to the editor or its card and is drawn outside it. */
const ITS_OWN = '.cm-tooltip, .note-table-menu, .board-menu[role=menu], .react-flow__resize-control'

/** Presses keys again that came before the editor was there: a letter is typed in it, any other goes to what has the keyboard by then. */
// shortcut: a Ctrl+V among them pastes nothing, which no page may do by itself; read the clipboard once a DM is that quick.
async function pressAgain(keys: KeyboardEvent[]) {
  for (const key of keys) {
    const letter = key.key.length === 1 && ((!key.ctrlKey && !key.altKey && !key.metaKey) || key.getModifierState('AltGraph'))
    for (const type of ['keydown', 'keyup']) {
      // What the last one did is drawn first, as between two presses of the DM's; no press of theirs comes in between.
      await null
      const at = document.activeElement!
      if (!letter || !at.closest('.cm-content')) at.dispatchEvent(new KeyboardEvent(type, key))
      else if (type === 'keydown') document.execCommand('insertText', false, key.key)
    }
  }
}

/** The editor in the card the DM types in. What is typed is held and saved by the board's window (`CardTyping`); a press outside it, and the keyboard going elsewhere, end it. */
export function TypeInCard({ typed: { card, loads, early } }: { typed: Typing }) {
  const { typing, path, paths, open, create, filesAdded, onError } = useBoard()
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Some presses don't take the keyboard along, such as one with Shift on the board. Once it is elsewhere a press is no reason to try again what could not be saved.
    const onPress = (e: PointerEvent) => {
      const its = (el: Element | null) => box.current!.contains(el) || !!el?.closest(ITS_OWN)
      if (!its(e.target as Element) && !forMenu(e) && its(document.activeElement)) void typing.stop()
    }
    // The card's menu (#527) opens beside the editor too, and is no reason to stop typing.
    const forMenu = (e: MouseEvent) => e.button === 2 && !box.current!.contains(e.target as Node) && box.current!.closest('.board-card')!.contains(e.target as Node)
    // The editor's lists and menus, which hang outside the card, and the card's corners leave it the keyboard.
    const keep = (e: MouseEvent) => ((e.target as Element).closest(ITS_OWN) || forMenu(e)) && e.preventDefault()
    window.addEventListener('pointerdown', onPress, true)
    window.addEventListener('mousedown', keep, true)
    return () => {
      window.removeEventListener('pointerdown', onPress, true)
      window.removeEventListener('mousedown', keep, true)
    }
  }, [typing])
  // The editor in it is there by now, with the cursor.
  useEffect(() => void pressAgain(early.splice(0)), [early])
  const [from, begins] = card.type === 'text' ? [path] : [card.path, card.heading]
  const heading = useMemo(() => (begins ? { name: begins } : undefined), [begins])
  const target = (heading?: string) => (heading ? { name: heading } : undefined)
  return (
    <div
      ref={box}
      // React Flow leaves the mouse, and the keys, to what has these.
      className="board-typing nodrag nokey"
      // It listens for Shift in the whole page, which would begin a box around cards.
      onKeyDown={(e) => e.key === 'Shift' && e.stopPropagation()}
      onBlur={({ currentTarget, relatedTarget }) => {
        // Not when the app's window goes to the back, or for a question about the text itself or the menu of its table.
        if (document.hasFocus() && !currentTarget.contains(relatedTarget) && !relatedTarget?.closest(`[role=alertdialog], ${ITS_OWN}`)) void typing.stop()
      }}
    >
      <NoteView
        key={`${from} ${loads}`}
        inCard
        path={from}
        text={typing.text}
        paths={paths}
        heading={heading}
        onChange={typing.edit}
        onSave={() => void typing.save()}
        onFollowLink={(to, heading) => open(to, { target: target(heading) })}
        onFollowLinkInNew={(to, heading) => open(to, { keep: true, target: target(heading) })}
        onCreateNote={create}
        onFilesAdded={filesAdded}
        onError={onError}
      />
    </div>
  )
}

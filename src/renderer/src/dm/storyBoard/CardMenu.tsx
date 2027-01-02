import { fileKind } from '../../../../core/noteLinks'
import { placeCards, removeCards, type BoardCard } from '../../../../core/storyBoard'
import { useBoard } from './boardHost'
import { useKit } from './boardKit'
import { MenuItem } from './BoardMenu'
import { ONLY_NAME_UNDER } from './Card'

/** How high a card is that shows only its name. */
const ONLY_NAME = 48

/** What is in the menu of a card, or of the `cards` that are picked. Each entry first ends the typing in one, which saves it. */
export function CardEntries({ cards }: { cards: readonly BoardCard[] }) {
  const { changes } = useBoard()
  const kit = useKit()
  const [card] = cards
  const takeOff = async () => (await kit.endTyping()) && changes.change((text) => removeCards(text, cards.map((c) => c.id)))
  return (
    <>
      {cards.length === 1 && card.type === 'file' && <FileEntries card={card} />}
      <MenuItem label="Take off the board" hint={card.type === 'file' ? 'Its file stays in the Notes folder' : undefined} keys="Del" danger run={() => void takeOff()} />
    </>
  )
}

function FileEntries({ card }: { card: Extract<BoardCard, { type: 'file' }> }) {
  const { files, changes, paths, open } = useBoard()
  const kit = useKit()
  const { id, path, heading, height } = card
  const kind = fileKind(path)
  const shows = kind === 'Note' || kind === 'Image'
  // Any other file opens in another app, by a click on its name.
  if (kind === 'File' || (shows ? files.get(path) === null : !paths.includes(path))) return null
  const openIt = async () => (await kit.endTyping()) && open(path, { keep: true, target: heading ? { name: heading } : undefined })
  const onlyName = async () => (await kit.endTyping()) && changes.change((text) => placeCards(text, new Map([[id, { height: ONLY_NAME }]])))
  return (
    <>
      <MenuItem label="Open in its own window" run={() => void openIt()} />
      {kind === 'Note' && <MenuItem label="Show whole Note" hint="Makes the card as tall as its text" run={() => kit.showWhole(card)} />}
      {shows && height >= ONLY_NAME_UNDER && <MenuItem label="Show only the name" run={() => void onlyName()} />}
    </>
  )
}

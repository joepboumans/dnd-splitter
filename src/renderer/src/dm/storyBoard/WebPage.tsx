import { GlobeIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { webAddress } from '../../../../core/noteLinks'
import { useKit, type BoardTool, type Spot } from './boardKit'

/** The address of a web page that `text`, typed or pasted, is as a whole; null for anything else. The page itself is never asked for. */
export const wholeAddress = (text: string) => (/\s/.test(text.trim()) ? null : webAddress(text))

export const WEB_PAGE: BoardTool = {
  name: 'Web page',
  inMenu: 'Web page…',
  icon: GlobeIcon,
  hint: 'Click where the card of a web page goes, then give its address',
  use: (spot, kit) => kit.openMenu({ at: spot.page, label: 'Web page', asks: true, items: <AskAddress spot={spot} /> }),
}

/** Asks for the address of a web page, and puts its card at `spot`. */
function AskAddress({ spot }: { spot: Spot }) {
  const kit = useKit()
  const [text, setText] = useState('')
  const url = wholeAddress(text)
  return (
    <form
      className="board-address"
      onSubmit={(e) => {
        e.preventDefault()
        kit.openMenu(null)
        kit.add({ type: 'link', url: url! }, spot)
      }}
    >
      <input aria-label="Address" placeholder="https://…" value={text} onChange={(e) => setText(e.target.value)} />
      <p className="muted small">It starts with http:// or https://</p>
      {/* While it can't be pressed, Enter does nothing either. */}
      <button className="primary" disabled={!url}>
        Add web page
      </button>
    </form>
  )
}

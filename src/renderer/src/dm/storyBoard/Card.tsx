import { ArrowSquareOutIcon, FileIcon, FileTextIcon, GraphIcon, ImageIcon, type Icon } from '@phosphor-icons/react'
import { NodeResizer, useViewportStore, type Node, type NodeProps } from '@xyflow/react'
import { memo, useLayoutEffect, useRef, type RefObject } from 'react'
import { noteFrom, parseFrontMatter } from '../../../../core/noteEmbeds'
import { fileKind, webAddress, type FileKind } from '../../../../core/noteLinks'
import { placeCards, textCardName, type BoardCard } from '../../../../core/storyBoard'
import { shownName } from '../noteFiles'
import { openOnClick } from '../secondClick'
import { useBoardFiles } from './boardFiles'
import { useBoard } from './boardHost'
import { inColour, isFar } from './boardLooks'
import { CardText } from './CardText'
import type { Typing } from './cardTyping'
import { Sides } from './Sides'
import { TypeInCard } from './TypeInCard'

/** `typed`: the DM types in it. */
export type CardNode = Node<{ card: BoardCard; typed?: Typing }, 'card'>

type CardOf<T extends BoardCard['type']> = Extract<BoardCard, { type: T }>

/** A Note's or image's card lower than this shows only its name. */
export const ONLY_NAME_UNDER = 72

export const KIND_ICONS: Record<FileKind, Icon> = { Note: FileTextIcon, Image: ImageIcon, 'Story Board': GraphIcon, File: FileIcon }

/** A card on a Story Board. It fills the box the file gives it, or the one the DM is making it. */
export const Card = memo(function Card({ id, data: { card, typed }, selected, height }: NodeProps<CardNode>) {
  const far = useViewportStore(isFar) && !typed
  const { changes, typing, focusOn } = useBoard()
  const box = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (focusOn.current !== id) return
    focusOn.current = null
    box.current!.focus({ preventScroll: true })
  }, [focusOn, id])
  return (
    <>
      <Face card={card} far={far} low={height! < ONLY_NAME_UNDER && !typed} typed={typed} box={box} />
      <NodeResizer
        isVisible={selected}
        minWidth={120}
        minHeight={44}
        onResizeEnd={(_e, { x, y, width, height }) => {
          const place = { x, y, width, height }
          if (!typing.place(id, place)) changes.change((text) => placeCards(text, new Map([[id, place]])))
        }}
      />
      <Sides />
    </>
  )
})

interface FaceProps<T extends BoardCard['type'] = BoardCard['type']> {
  card: CardOf<T>
  far: boolean
  /** Too low for more than its name, where it is a Note's or image's. */
  low: boolean
  typed?: Typing
  box: RefObject<HTMLElement>
}

/** What a card shows: not drawn again at each step of a drag. */
export const Face = memo(function Face({ card, ...props }: FaceProps) {
  if (card.type === 'file') return <FileCard card={card} {...props} />
  return card.type === 'text' ? <TextCard card={card} {...props} /> : <WebCard card={card} {...props} />
})

function FileCard({ card, far, low, typed, box }: FaceProps<'file'>) {
  const { path, heading } = card
  const { files, paths, open } = useBoard()
  const { read } = useBoardFiles(files)
  const kind = fileKind(path)
  const shows = kind === 'Note' || kind === 'Image'
  const held = shows ? read(path) : undefined
  const missing = typed ? false : shows ? held === null : !paths.includes(path)
  const onlyName = !shows || missing || low
  const name = shownName(path) + (heading ? ` › ${heading}` : '')
  const KindIcon = KIND_ICONS[kind]
  const label = (
    <>
      {onlyName && !far && <KindIcon size={17} className="board-kind" />}
      <span>{name}</span>
    </>
  )
  return (
    <article ref={box} tabIndex={-1} className={`board-card ${kind === 'Image' && !onlyName ? 'picture' : 'sheet'}${onlyName ? ' only-name' : ''}${missing ? ' missing' : ''}`} aria-label={name} title={missing ? `Not found: ${path}` : undefined} style={inColour(card.colour)}>
      {missing ? (
        <div className="board-name">
          {label}
          <em>Not found</em>
        </div>
      ) : (
        (onlyName || far || kind === 'Note') && (
          <button className="board-name" title={`${path}\nClick to open it, double-click or Ctrl+click to keep it open`} onClick={(e) => openOnClick(e, (how) => open(path, { ...how, target: heading ? { name: heading } : undefined }))}>
            {label}
          </button>
        )
      )}
      {!onlyName && kind === 'Image' && held && <img className="board-image" src={held} alt={name} draggable={false} />}
      {typed ? <TypeInCard typed={typed} /> : !onlyName && kind === 'Note' && !far && held && <NoteText path={path} heading={heading} text={held} />}
    </article>
  )
}

/** A whole Note as its card shows it: without its properties, as an Embed, and without a first heading that says its name again. */
function NoteText({ path, heading, text }: { path: string; heading?: string; text: string }) {
  const body = text.slice(parseFrontMatter(text)?.bodyStart ?? 0)
  const shown = heading ? noteFrom(body, heading) : body.replace(/^\s*# +(.*?)\s*(?:\n|$)/, (line, title: string) => (title === shownName(path) ? '' : line))
  if (shown === null) return <p className="note-embed-note">No heading {heading} in it</p>
  return <CardText markdown={shown} path={path} note />
}

function TextCard({ card, far, typed, box }: FaceProps<'text'>) {
  const { path } = useBoard()
  return (
    <article ref={box} tabIndex={-1} className="board-card text" aria-label="Text" style={inColour(card.colour)}>
      {typed ? (
        <TypeInCard typed={typed} />
      ) : far ? (
        <div className="board-name">
          <span>{textCardName(card.text)}</span>
        </div>
      ) : (
        <CardText markdown={card.text} path={path} />
      )}
    </article>
  )
}

function WebCard({ card, far, box }: FaceProps<'link'>) {
  const { openWebPage } = useBoard()
  const { url } = card
  const address = webAddress(url)
  const site = address ? new URL(address).hostname.replace(/^www\./, '') : url
  return (
    <article ref={box} tabIndex={-1} className="board-card web" aria-label={`Web page ${site}`} style={inColour(card.colour)}>
      <button className="board-name" title={`${url}\nClick to open it in your browser`} onClick={() => openWebPage(url)}>
        <span>{site}</span>
        {!far && <ArrowSquareOutIcon size={13} className="board-kind" />}
      </button>
      {!far && address && <small>{address.replace(/^https?:\/\//, '')}</small>}
    </article>
  )
}

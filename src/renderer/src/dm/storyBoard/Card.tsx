import { ArrowSquareOutIcon, FileIcon, FileTextIcon, GraphIcon, ImageIcon, type Icon } from '@phosphor-icons/react'
import { useViewportStore, type Node, type NodeProps } from '@xyflow/react'
import { memo } from 'react'
import { noteFrom, parseFrontMatter } from '../../../../core/noteEmbeds'
import { fileKind, webAddress, type FileKind } from '../../../../core/noteLinks'
import { textCardName, type BoardCard } from '../../../../core/storyBoard'
import { shownName } from '../noteFiles'
import { openOnClick } from '../secondClick'
import { useBoardFiles } from './boardFiles'
import { useBoard } from './boardHost'
import { inColour, isFar } from './boardLooks'
import { CardText } from './CardText'
import { Sides } from './Sides'

export type CardNode = Node<{ card: BoardCard }, 'card'>

type CardOf<T extends BoardCard['type']> = Extract<BoardCard, { type: T }>

/** A Note's or image's card lower than this shows only its name. */
const ONLY_NAME_UNDER = 72

const ICONS: Record<FileKind, Icon> = { Note: FileTextIcon, Image: ImageIcon, 'Story Board': GraphIcon, File: FileIcon }

/** A card on a Story Board. It fills the box the file gives it. */
export const Card = memo(function Card({ data: { card } }: NodeProps<CardNode>) {
  const far = useViewportStore(isFar)
  return (
    <>
      {card.type === 'file' && <FileCard card={card} far={far} />}
      {card.type === 'text' && <TextCard card={card} far={far} />}
      {card.type === 'link' && <WebCard card={card} far={far} />}
      <Sides />
    </>
  )
})

function FileCard({ card, far }: { card: CardOf<'file'>; far: boolean }) {
  const { path, heading } = card
  const { files, paths, open } = useBoard()
  const { read } = useBoardFiles(files)
  const kind = fileKind(path)
  const shows = kind === 'Note' || kind === 'Image'
  const held = shows ? read(path) : undefined
  const missing = shows ? held === null : !paths.includes(path)
  const onlyName = !shows || missing || card.height < ONLY_NAME_UNDER
  const name = shownName(path) + (heading ? ` › ${heading}` : '')
  const KindIcon = ICONS[kind]
  const label = (
    <>
      {onlyName && !far && <KindIcon size={17} className="board-kind" />}
      <span>{name}</span>
    </>
  )
  return (
    <article className={`board-card ${kind === 'Image' && !onlyName ? 'picture' : 'sheet'}${onlyName ? ' only-name' : ''}${missing ? ' missing' : ''}`} aria-label={name} title={missing ? `Not found: ${path}` : undefined} style={inColour(card.colour)}>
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
      {!onlyName && kind === 'Note' && !far && held && <NoteText path={path} heading={heading} text={held} />}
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

function TextCard({ card, far }: { card: CardOf<'text'>; far: boolean }) {
  const { path } = useBoard()
  return (
    <article className="board-card text" aria-label="Text" style={inColour(card.colour)}>
      {far ? (
        <div className="board-name">
          <span>{textCardName(card.text)}</span>
        </div>
      ) : (
        <CardText markdown={card.text} path={path} />
      )}
    </article>
  )
}

function WebCard({ card, far }: { card: CardOf<'link'>; far: boolean }) {
  const { openWebPage } = useBoard()
  const { url } = card
  const address = webAddress(url)
  const site = address ? new URL(address).hostname.replace(/^www\./, '') : url
  return (
    <article className="board-card web" aria-label={`Web page ${site}`} style={inColour(card.colour)}>
      <button className="board-name" title={`${url}\nClick to open it in your browser`} onClick={() => openWebPage(url)}>
        <span>{site}</span>
        {!far && <ArrowSquareOutIcon size={13} className="board-kind" />}
      </button>
      {!far && address && <small>{address.replace(/^https?:\/\//, '')}</small>}
    </article>
  )
}

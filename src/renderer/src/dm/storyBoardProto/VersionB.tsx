/** PROTOTYPE (#297), B "Names and a reader": small cards with only names, so the lines tell the story; the picked one reads beside the board. */
import { ArrowLeftIcon, ArrowRightIcon, ArrowSquareOutIcon, CursorIcon, FilePlusIcon, FileTextIcon, FrameCornersIcon, GlobeIcon, LineSegmentIcon, MinusIcon, TextTIcon } from '@phosphor-icons/react'
import { Handle, NodeResizer, Position, type EdgeProps, type NodeProps } from '@xyflow/react'
import { createContext, useContext, useEffect, useState, type CSSProperties, type MutableRefObject } from 'react'
import { CARDS, FRAMES, FRAMES_B, hexOf, LINE, PLACES_B } from './demo'
import { FreeBoard, type BoardKit, type Tool } from './FreeBoard'
import { demoLines, frameOf, FrameTitle, StraightLine, useActs, type BoardLine, type CardNode, type FrameNode } from './flow'
import { noteText as useNoteText } from './files'
import { CardIcon, CardImage, nameOfCard, TypeText, useHost, WebBody, withoutName } from './shared'

/** The picked card and those a line joins it to; the others step back. Null while none is picked. */
export const NearContext = createContext<Set<string> | null>(null)
function CardB({ id, data: { card }, selected }: NodeProps<CardNode>) {
  const near = useContext(NearContext)
  return (
    <div className={`sb-chip ${card.kind}${selected ? ' picked' : ''}${near && !near.has(id) ? ' away' : ''}`} style={{ '--c': hexOf(card.colour) } as CSSProperties}>
      <CardIcon kind={card.kind} size={17} />
      <span>{nameOfCard(card)}</span>
      <Handle type="source" position={Position.Right} className="sb-dot" />
    </div>
  )
}
function FrameB({ id, data, selected }: NodeProps<FrameNode>) {
  const acts = useActs()
  return (
    <>
      <NodeResizer isVisible={selected} minWidth={120} minHeight={80} onResizeStart={acts.mark} />
      <FrameTitle id={id} data={data} />
      <div className={`sb-frame soft${selected ? ' picked' : ''}`} style={{ '--c': hexOf(data.colour) } as CSSProperties} />
    </>
  )
}
const nodeTypes = { card: CardB, frame: FrameB }
export const PickedContext = createContext<string | null>(null)
/** A line of another card steps back, with its text. */
function LineB(line: EdgeProps<BoardLine>) {
  const picked = useContext(PickedContext)
  return <StraightLine {...line} away={!!picked && line.source !== picked && line.target !== picked} />
}
const edgeTypes = { line: LineB }
const first = () => ({
  nodes: [...FRAMES.map((f) => frameOf(f.id, FRAMES_B[f.id])), ...Object.entries(CARDS).map(([id, card]): CardNode => ({ id, type: 'card', position: { x: PLACES_B[id][0], y: PLACES_B[id][1] }, data: { card } }))],
  lines: demoLines(),
})
const TOOLS: [Tool, string, typeof CursorIcon][] = [
  ['select', 'Select', CursorIcon], ['line', 'Line: click two cards', LineSegmentIcon], ['text', 'Text', TextTIcon], ['pick', 'Note or image', FileTextIcon],
  ['new', 'New Note', FilePlusIcon], ['frame', 'Frame', FrameCornersIcon], ['url', 'Web page', GlobeIcon],
]
export function Tools({ tool, onTool }: { tool: Tool; onTool: (tool: Tool) => void }) {
  return (
    <div className="sb-tools" role="toolbar" aria-label="Story Board tools">
      {TOOLS.map(([t, name, Icon]) => <button key={t} className="icon toggle" aria-label={name} title={name} aria-pressed={tool === t} onClick={() => onTool(t)}><Icon size={19} /></button>)}
    </div>
  )
}

export function VersionB({ fit }: { fit: MutableRefObject<() => void> }) {
  const [tool, setTool] = useState<Tool>('select')
  const [picked, setPicked] = useState<string | null>(null)
  const [near, setNear] = useState<Set<string> | null>(null)
  return (
    <PickedContext.Provider value={picked}><NearContext.Provider value={near}>
      <FreeBoard name="B" first={first} nodeTypes={nodeTypes} edgeTypes={edgeTypes} sizeFor={() => ({})} fit={fit} tool={tool} onToolDone={() => setTool('select')} onDoubleClickCard={() => document.querySelector<HTMLElement>('.sb-reader .cm-content')?.focus()}>
        {(kit) => (
          <>
            <Follow kit={kit} picked={picked} onPicked={(id, near) => (setPicked(id), setNear(near))} />
            <Tools tool={tool} onTool={setTool} />
            <Reader kit={kit} id={picked} />
          </>
        )}
      </FreeBoard>
    </NearContext.Provider></PickedContext.Provider>
  )
}
/** Tells the cards which is picked, and which are near it. */
export function Follow({ kit, picked, onPicked }: { kit: BoardKit; picked: string | null; onPicked: (id: string | null, near: Set<string> | null) => void }) {
  const only = kit.picked.length === 1 && kit.picked[0].type === 'card' ? kit.picked[0].id : null
  if (only !== picked) queueMicrotask(() => onPicked(only, only ? new Set([only, ...kit.board.lines.flatMap((l) => (l.source === only ? [l.target] : l.target === only ? [l.source] : []))]) : null))
  return null
}
function Reader({ kit, id }: { kit: BoardKit; id: string | null }) {
  const { openNote } = useHost()
  const node = kit.board.nodes.find((n) => n.id === id) as CardNode | undefined
  const path = node?.data.card.kind === 'note' ? node.data.card.path! : null
  const [text] = useNoteText(path)
  const open = !!node
  // The reader takes its width off the board: a card that was there comes back into view.
  useEffect(() => {
    // Once the click is over: React Flow stops a move while the button goes up.
    const check = () => {
      const [card, board] = [`.react-flow__node[data-id="${id}"]`, '.sb-B .react-flow'].map((q) => document.querySelector(q)?.getBoundingClientRect())
      if (open && card && board && card.right > board.right) kit.show(id!)
    }
    window.addEventListener('click', check, { once: true })
    return () => window.removeEventListener('click', check)
  }, [open, id])
  if (!node) return null
  const { card } = node.data
  const name = (id: string) => nameOfCard((kit.board.nodes.find((n) => n.id === id) as CardNode).data.card)
  const lines = kit.board.lines.filter((l) => l.source === id || l.target === id)
  return (
    <aside className="sb-reader" aria-label="Reader">
      <header style={{ '--c': hexOf(card.colour) } as CSSProperties}>
        <CardIcon kind={card.kind} size={17} />
        {/* A Note that starts with its own name says it itself. */}
        {card.kind === 'text' || (path && text && withoutName(text, path) !== text) ? <span className="muted">{path ? `${path.split('/').slice(0, -1).join(' / ')} /` : 'Text'}</span> : <h3>{nameOfCard(card)}</h3>}
        {card.path && <button className="icon" aria-label="Open in its own window" title="Open in its own window" onClick={() => openNote(card.path!)}><ArrowSquareOutIcon size={16} /></button>}
      </header>
      <div className="sb-reader-text">
        {card.kind === 'image' ? <CardImage path={card.path!} /> : card.kind === 'web' ? <WebBody url={card.url!} /> : <TypeText key={id} card={card} focus={kit.acts.typing === id} onText={(text) => kit.acts.setCard(id!, { ...card, text })} done={() => kit.acts.setTyping(null)} />}
      </div>
      {/* Where the story goes from here: each row is a line, and brings you to the other card. */}
      {lines.length > 0 && (
        <nav className="sb-follow" aria-label="Lines">
          {lines.map((l) => {
            const out = l.source === id
            const Way = !l.data!.arrow ? MinusIcon : out ? ArrowRightIcon : ArrowLeftIcon
            return (
              <button key={l.id} onClick={() => kit.show(out ? l.target : l.source)}>
                <Way size={15} style={{ color: hexOf(l.data!.colour) ?? LINE }} />
                <span>{!out && <strong>{name(l.source)}</strong>}{l.data!.text && <em>{l.data!.text}</em>}{out && <strong>{name(l.target)}</strong>}</span>
              </button>
            )
          })}
        </nav>
      )}
    </aside>
  )
}

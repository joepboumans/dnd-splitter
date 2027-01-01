/** PROTOTYPE (#297): a board where everything lies where the DM puts it, for versions A and B. */
import { Background, ConnectionMode, ReactFlow, ReactFlowProvider, useReactFlow, type EdgeTypes, type NodeTypes, type Viewport } from '@xyflow/react'
import '@xyflow/react/dist/base.css'
import { useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent, type MutableRefObject, type ReactNode } from 'react'
import { type Card, type Colour } from './demo'
import { ActsContext, around, cardsIn, isSmall, newId, sizeOf, withArrows, type Board, type BoardActs, type BoardNode, type CardNode } from './flow'
import { AskUrl, cardOfPath, Colours, isWeb, Item, Menu, newNote, PickNote, useHost, useKept } from './shared'

export type Tool = 'select' | 'text' | 'pick' | 'new' | 'url' | 'frame' | 'line'
export interface BoardKit {
  board: Board
  acts: BoardActs
  add: (card: Card, at: { x: number; y: number }, type?: boolean) => string
  picked: BoardNode[]
  pick: (id: string) => void
  /** Brings a card into sight. */
  show: (id: string) => void
}
interface Props {
  name: string
  first: () => Board
  nodeTypes: NodeTypes
  edgeTypes: EdgeTypes
  /** The size a new card gets; none for one as large as its name. */
  sizeFor: (card: Card) => { width?: number; height?: number }
  fit: MutableRefObject<() => void>
  tool?: Tool
  onToolDone?: () => void
  /** Makes a card as tall as its text. */
  onWhole?: (id: string, kit: BoardKit) => void
  /** Makes a card so small that it shows only its name. */
  onName?: (id: string, kit: BoardKit) => void
  onDoubleClickCard?: (node: CardNode, kit: BoardKit) => void
  /** What a click on a card does besides picking it. */
  children?: (kit: BoardKit) => ReactNode
}
/** A Frame's title stands above it. */
const FIT = { padding: { top: '52px', right: '24px', bottom: '44px', left: '64px' } } as const
const views = new Map<string, Viewport>()
type MenuAt = { at: { x: number; y: number }; on: { x: number; y: number }; id?: string; what: 'board' | 'card' | 'line' | 'pick' | 'url'; then?: string }

export const FreeBoard = (p: Props) => <ReactFlowProvider><Inner key={p.name} {...p} /></ReactFlowProvider>

function Inner({ name, first, nodeTypes, edgeTypes, sizeFor, fit, tool = 'select', onToolDone, onWhole, onName, onDoubleClickCard, children }: Props) {
  const host = useHost()
  const flow = useReactFlow<BoardNode>()
  const { now, set, mark, undo, redo } = useKept<Board>(name, first)
  const [typing, setTyping] = useState<string | null>(null)
  const [menu, setMenu] = useState<MenuAt | null>(null)
  const [far, setFar] = useState(false)
  const [lineFrom, setLineFrom] = useState<string | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const last = useRef({ x: 0, y: 0 })
  const taken = useRef<{ frame: string; from: { x: number; y: number }; cards: { id: string; at: { x: number; y: number } }[] }[]>([])
  const follow = ({ zoom }: Viewport) => {
    root.current?.style.setProperty('--k', String(1 / zoom))
    setFar(zoom < 0.5)
  }
  fit.current = () => void flow.fitView({ ...FIT, duration: 180 })
  useEffect(() => setLineFrom(null), [tool])
  // Done typing, or with the menu: the keys are the board's again.
  useEffect(() => void (!typing && !menu && document.activeElement === document.body && root.current?.focus({ preventScroll: true })), [typing, menu])

  const nodes = (change: (nodes: BoardNode[]) => BoardNode[]) => set((b) => ({ ...b, nodes: change(b.nodes) }))
  const change = (id: string, to: (n: BoardNode) => BoardNode) => nodes((ns) => ns.map((n) => (n.id === id ? to(n) : n)))
  const acts: BoardActs = {
    typing, far, mark,
    setTyping: (id) => (id && mark(), setTyping(id)),
    setCard: (id, card) => change(id, (n) => ({ ...n, data: { ...n.data, card } }) as BoardNode),
    setFrame: (id, title) => change(id, (n) => ({ ...n, data: { ...n.data, title } }) as BoardNode),
    setHeight: (id, height, width = 0) => change(id, (n) => ({ ...n, height, width: Math.max(n.width ?? 0, width) || undefined })),
    setLine: (id, text) => set((b) => ({ ...b, lines: b.lines.map((l) => (l.id === id ? { ...l, data: { ...l.data!, text } } : l)) })),
  }
  const pickOnly = (id: string) => nodes((ns) => ns.map((n) => ({ ...n, selected: n.id === id })))
  /** Adds a card with its middle at `at`. */
  const add: BoardKit['add'] = (card, at, type = false) => {
    mark()
    const id = newId()
    const size = sizeFor(card)
    const node: CardNode = { id, type: 'card', position: { x: at.x - (size.width ?? 90) / 2, y: at.y - (size.height ?? 44) / 2 }, ...size, data: { card }, selected: true }
    set((b) => ({ ...b, nodes: [...b.nodes.map((n) => ({ ...n, selected: false })), node] }))
    if (type) setTyping(id)
    return id
  }
  const connect = (from: string, to: string, sides: { sourceHandle?: string | null; targetHandle?: string | null } = {}) =>
    set((b) => ({ ...b, lines: [...b.lines, { id: newId(), type: 'line', source: from, target: to, ...sides, data: { text: '', arrow: true } }] }))
  const frameAt = (at: { x: number; y: number }) => {
    mark()
    const chosen = now.nodes.filter((n) => n.selected && n.type === 'card')
    const [x, y, width, height] = chosen.length ? around(chosen) : [at.x - 160, at.y - 110, 320, 220]
    const id = newId()
    set((b) => ({ ...b, nodes: [{ id, type: 'frame', position: { x, y }, width, height, zIndex: -1, dragHandle: '.sb-frame-title', data: { title: 'New Frame' } }, ...b.nodes] }))
    setTyping(id)
  }
  const remove = () => {
    const gone = new Set(now.nodes.filter((n) => n.selected).map((n) => n.id))
    if (!gone.size && !now.lines.some((l) => l.selected)) return
    mark()
    set((b) => ({ nodes: b.nodes.filter((n) => !gone.has(n.id)), lines: b.lines.filter((l) => !l.selected && !gone.has(l.source) && !gone.has(l.target)) }))
  }
  const paint = (colour?: Colour) => {
    mark()
    set((b) => ({
      nodes: b.nodes.map((n) => (!n.selected ? n : n.type === 'card' ? { ...n, data: { card: { ...n.data.card, colour } } } : { ...n, data: { ...n.data, colour } })) as BoardNode[],
      lines: b.lines.map((l) => (l.selected ? { ...l, data: { ...l.data!, colour } } : l)),
    }))
  }
  const addNew = async (at: { x: number; y: number }) => {
    const path = await newNote(host)
    if (path) add({ kind: 'note', path }, at, true)
  }
  const picked = now.nodes.filter((n) => n.selected)
  const kit: BoardKit = {
    board: now, acts, add, picked, pick: pickOnly,
    show: (id) => {
      pickOnly(id)
      const n = now.nodes.find((n) => n.id === id)
      if (n) void flow.setCenter(n.position.x + sizeOf(n).w / 2, n.position.y + sizeOf(n).h / 2, { zoom: flow.getZoom(), duration: 250 })
    },
  }
  const middle = () => {
    const r = root.current!.getBoundingClientRect()
    return flow.screenToFlowPosition({ x: r.x + r.width / 2, y: r.y + r.height / 2 })
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input, .cm-editor')) return
    const ctrl = e.ctrlKey || e.metaKey
    const key = e.key.toLowerCase()
    const did =
      (ctrl && key === 'z' && (e.shiftKey ? redo() : undo(), true)) ||
      (ctrl && key === 'y' && (redo(), true)) ||
      (ctrl && key === 'a' && (nodes((ns) => ns.map((n) => ({ ...n, selected: n.type === 'card' }))), true)) ||
      ((key === 'delete' || key === 'backspace') && (remove(), true)) ||
      (key === 'enter' && picked.length === 1 && (picked[0].type === 'card' ? onDoubleClickCard?.(picked[0], kit) : setTyping(picked[0].id), true)) ||
      (key === 'escape' && (picked.length || now.lines.some((l) => l.selected) || tool !== 'select') && (onToolDone?.(), setLineFrom(null), set((b) => ({ nodes: b.nodes.map((n) => ({ ...n, selected: false })), lines: b.lines.map((l) => ({ ...l, selected: false })) })), true))
    if (!did) return
    e.preventDefault()
    e.stopPropagation()
  }
  const onDrop = (e: DragEvent) => {
    const path = e.dataTransfer.getData('text/plain')
    if (!host.paths.includes(path)) return
    e.preventDefault()
    e.stopPropagation()
    add(cardOfPath(path), flow.screenToFlowPosition({ x: e.clientX, y: e.clientY }))
  }
  /** A click on an empty spot with a tool in hand. */
  const place = (e: { clientX: number; clientY: number }) => {
    const at = { x: e.clientX, y: e.clientY }
    const on = flow.screenToFlowPosition(at)
    if (tool === 'text') add({ kind: 'text', text: '' }, on, true)
    else if (tool === 'new') void addNew(on)
    else if (tool === 'frame') frameAt(on)
    else if (tool === 'pick' || tool === 'url') setMenu({ at, on, what: tool })
    else return
    onToolDone?.()
  }
  const lines = useMemo(() => withArrows(now.lines), [now.lines])
  const openMenu = (e: { preventDefault: () => void; clientX: number; clientY: number }, what: MenuAt['what'], id?: string) => {
    e.preventDefault()
    const at = { x: e.clientX, y: e.clientY }
    setMenu({ at, on: flow.screenToFlowPosition(at), what, id })
  }
  const close = () => setMenu(null)
  const then = (run: () => void) => () => (close(), run())
  const target = menu?.id ? now.nodes.find((n) => n.id === menu.id) : undefined
  const targetLine = menu?.id ? now.lines.find((l) => l.id === menu.id) : undefined

  return (
    <ActsContext.Provider value={acts}>
      <div
        ref={root}
        className={`sb-board sb-${name}${far ? ' sb-far' : ''}${tool !== 'select' ? ' sb-placing' : ''}`}
        style={{ '--k': 1 } as CSSProperties}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        onDragOver={(e) => e.dataTransfer.types.includes('text/plain') && (e.preventDefault(), e.stopPropagation())}
        onDrop={onDrop}
        onPaste={(e) => {
          const text = e.clipboardData.getData('text/plain')
          if (!(e.target as HTMLElement).closest('input, .cm-editor') && isWeb(text)) add({ kind: 'web', url: text.trim() }, middle())
        }}
        onPointerMove={(e) => void (last.current = { x: e.clientX, y: e.clientY })}
      >
        <ReactFlow<BoardNode>
          nodes={now.nodes}
          edges={lines}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={(c) => nodes((ns) => c.applyTo(ns))}
          onEdgesChange={(c) => set((b) => ({ ...b, lines: c.applyTo(b.lines) as Board['lines'] }))}
          connectionMode={ConnectionMode.Loose}
          connectionRadius={34}
          onConnect={(c) => c.source !== c.target && (mark(), connect(c.source, c.target, { sourceHandle: c.sourceHandle, targetHandle: c.targetHandle }))}
          onConnectEnd={(_, end) => {
            // Let go on an empty spot: a new text card there, already joined.
            if (end.toNode || !end.fromNode) return
            const from = end.fromNode.id
            // Anywhere on a card will do, not only its dots.
            const over = document.elementFromPoint(last.current.x, last.current.y)?.closest<HTMLElement>('.react-flow__node-card')?.dataset.id
            if (over) return void (over !== from && (mark(), connect(from, over, { sourceHandle: end.fromHandle?.id })))
            const id = add({ kind: 'text', text: '' }, flow.screenToFlowPosition(last.current), true)
            connect(from, id, { sourceHandle: end.fromHandle?.id })
          }}
          onNodeDragStart={(_, node, all) => {
            mark()
            taken.current = [...new Set([node, ...all])].filter((n) => n.type === 'frame').map((f) => ({ frame: f.id, from: f.position, cards: cardsIn(now.nodes, f).map((n) => ({ id: n.id, at: n.position })) }))
          }}
          onNodeDrag={(_, node) => {
            const t = taken.current.find((t) => t.frame === node.id)
            if (t) nodes((ns) => ns.map((n) => {
              const c = t.cards.find((c) => c.id === n.id)
              return c ? { ...n, position: { x: c.at.x + node.position.x - t.from.x, y: c.at.y + node.position.y - t.from.y } } : n
            }))
          }}
          onSelectionDragStart={mark}
          onNodeClick={(_, n) => {
            if (tool !== 'line' || n.type !== 'card') return
            if (!lineFrom) return setLineFrom(n.id)
            if (lineFrom !== n.id) {
              mark()
              connect(lineFrom, n.id)
            }
            setLineFrom(null)
            onToolDone?.()
          }}
          onNodeDoubleClick={(_, n) => n.type === 'card' && onDoubleClickCard?.(n, kit)}
          onEdgeDoubleClick={(_, l) => acts.setTyping(l.id)}
          onNodeContextMenu={(e, n) => (!n.selected && pickOnly(n.id), openMenu(e, 'card', n.id))}
          onSelectionContextMenu={(e) => openMenu(e, 'card')}
          onEdgeContextMenu={(e, l) => (set((b) => ({ nodes: b.nodes.map((n) => ({ ...n, selected: false })), lines: b.lines.map((x) => ({ ...x, selected: x.id === l.id })) })), openMenu(e, 'line', l.id))}
          onPaneContextMenu={(e) => openMenu(e, 'board')}
          onPaneClick={place}
          onDoubleClick={(e) => (e.target as HTMLElement).classList.contains('react-flow__pane') && tool === 'select' && add({ kind: 'text', text: '' }, flow.screenToFlowPosition({ x: e.clientX, y: e.clientY }), true)}
          zoomOnDoubleClick={false}
          deleteKeyCode={null}
          minZoom={0.25}
          maxZoom={2}
          nodeDragThreshold={3}
          elevateNodesOnSelect={false}
          defaultViewport={views.get(name)}
          fitView={!views.has(name)}
          fitViewOptions={FIT}
          onInit={(i) => follow(i.getViewport())}
          onMove={(_, v) => (follow(v), views.set(name, v))}
          proOptions={{ hideAttribution: true }}
        >
          <Background gap={24} size={1.4} color="var(--line)" />
        </ReactFlow>
        {children?.(kit)}
      </div>
      {menu && (
        <Menu at={menu.at} onClose={close}>
          {menu.what === 'pick' ? (
            <PickNote onPick={(p) => (close(), add(cardOfPath(p), menu.on))} />
          ) : menu.what === 'url' ? (
            <AskUrl onPick={(url) => (close(), add({ kind: 'web', url }, menu.on))} />
          ) : menu.what === 'board' ? (
            <>
              <Item hint="Double-click" onPick={then(() => add({ kind: 'text', text: '' }, menu.on, true))}>Text</Item>
              <Item onPick={() => setMenu({ ...menu, what: 'pick' })}>Note or image…</Item>
              <Item onPick={then(() => void addNew(menu.on))}>New Note</Item>
              <Item onPick={then(() => frameAt(menu.on))}>Frame</Item>
              <Item onPick={() => setMenu({ ...menu, what: 'url' })}>Web page…</Item>
            </>
          ) : menu.what === 'line' && targetLine ? (
            <>
              <Colours now={targetLine.data!.colour} onPick={(c) => (close(), paint(c))} />
              <Item hint="Double-click" onPick={then(() => acts.setTyping(targetLine.id))}>Text on the line</Item>
              <Item onPick={then(() => (mark(), set((b) => ({ ...b, lines: b.lines.map((l) => (l.id === targetLine.id ? { ...l, data: { ...l.data!, arrow: !l.data!.arrow } } : l)) }))))}>{targetLine.data!.arrow ? 'No arrow' : 'Arrow'}</Item>
              <Item danger hint="Del" onPick={then(remove)}>Delete</Item>
            </>
          ) : (
            <>
              <Colours now={target?.type === 'card' ? target.data.card.colour : target?.type === 'frame' ? target.data.colour : undefined} onPick={(c) => (close(), paint(c))} />
              {picked.length < 2 && target?.type === 'card' && target.data.card.path && <Item onPick={then(() => host.openNote(target.data.card.path!))}>Open in its own window</Item>}
              {picked.length < 2 && target?.type === 'card' && onWhole && (['note', 'text'].includes(target.data.card.kind) || (onName && isSmall(target))) && <Item onPick={then(() => (mark(), onWhole(target.id, kit)))}>Show {target.data.card.kind === 'image' ? 'the image' : target.data.card.kind === 'note' ? 'whole Note' : 'whole text'}</Item>}
              {picked.length < 2 && target?.type === 'card' && onName && target.data.card.path && !isSmall(target) && <Item onPick={then(() => (mark(), onName(target.id, kit)))}>Show only the name</Item>}
              {target?.type !== 'frame' && <Item onPick={then(() => frameAt(menu.on))}>Frame around {picked.length > 1 ? 'them' : 'it'}</Item>}
              <Item danger hint="Del" onPick={then(remove)}>{target?.type === 'frame' && picked.length < 2 ? 'Delete the Frame, keep its cards' : 'Take off the board'}</Item>
            </>
          )}
        </Menu>
      )}
    </ActsContext.Provider>
  )
}

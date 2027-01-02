import { Background, ConnectionMode, ReactFlow, ReactFlowProvider, SelectionMode, useOptionsStore, useReactFlow, useReactFlowStoreApi, useViewportStore } from '@xyflow/react'
import '@xyflow/react/base.css'
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent, type MouseEvent, type Ref } from 'react'
import { fileKind, type FileKind } from '../../../../core/noteLinks'
import { addCards, placeCards, removeCards, type BoardCard, type StoryBoard } from '../../../../core/storyBoard'
import type { Point, Rect } from '../../../../core/types'
import type { BoardView } from '../../../../core/windowArrangement'
import { undoKey } from '../fields'
import { useBoard } from './boardHost'
import { MODIFIERS } from './boardKeys'
import { KitContext, type BoardKit, type NewCard, type OpenMenu, type Spot } from './boardKit'
import { isFar } from './boardLooks'
import { BoardMenu } from './BoardMenu'
import { edgesOf, useBoardNodes, type BoardNode } from './boardNodes'
import { SELECT, SpotEntries, ToolColumn } from './boardTools'
import { Card, ONLY_NAME_UNDER, type CardNode } from './Card'
import { CardEntries } from './CardMenu'
import type { TypedCard, Typing } from './cardTyping'
import { Frame } from './Frame'
import { Line, type LineEdge } from './Line'
import { wholeAddress } from './WebPage'
import { WholeCard } from './WholeCard'

// The one file that React Flow is loaded with, and only when a board opens (StoryBoardWindow.tsx): import it nowhere else but in what this draws.

const nodeTypes = { card: Card, frame: Frame }
const edgeTypes = { line: Line }
/** What the tool column takes of the board's left side, with room beside it (styles.css). */
const COLUMN = 64
/** The whole board clear of the tool column and with room for the Frames' titles above it, never larger than it is. */
const SHOW_ALL = { padding: { top: '52px', right: '24px', bottom: '44px', left: `${COLUMN}px` }, maxZoom: 1 } as const
/** How far an arrow key moves a card: half the distance between the board's dots. */
const STEP = 12
const ARROWS: Partial<Record<string, Point>> = { ArrowLeft: { x: -STEP, y: 0 }, ArrowRight: { x: STEP, y: 0 }, ArrowUp: { x: 0, y: -STEP }, ArrowDown: { x: 0, y: STEP } }

/** How wide the card of a file is at first. */
const NEW_WIDTH = 260
/** How high it is: a Story Board's shows only its name. */
const NEW_HEIGHTS: Record<FileKind, number> = { Note: 220, Image: 180, 'Story Board': 60, File: 60 }
/** How large a new card is. */
const newSize = (holds: NewCard) => (holds.type === 'file' ? { width: NEW_WIDTH, height: NEW_HEIGHTS[fileKind(holds.path)] } : { width: 220, height: 64 })

/** What the board's window asks of it. */
export interface BoardActs {
  showAll: () => void
  /** A key pressed anywhere in the window. */
  onKey: (e: KeyboardEvent<HTMLElement>) => void
  /** A right-click anywhere in the window, or the Menu key or Shift+F10 pressed in it. */
  onContextMenu: (e: MouseEvent<HTMLElement>) => void
  /** Ends the typing in a card, or else puts the tool away and lets go of what is picked; false when there is none of these. */
  onEsc: () => boolean
}

interface BoardProps {
  id: string
  /** With the card the DM types in, also where the file doesn't have it. */
  board: StoryBoard
  /** Where it was left; without that the whole board is in view at first. */
  view: BoardView | undefined
  /** The DM moved or zoomed it, or asked for the whole board. */
  onView: (view: BoardView) => void
  typed: Typing | null
  /** The Note, image or Story Board the DM drags from the Vault. */
  dropped: string | null
  acts: Ref<BoardActs>
}

/** A Story Board, drawn: it can be moved and zoomed, and its cards arranged (#525). */
export default function Board(props: BoardProps) {
  return (
    <ReactFlowProvider>
      <Canvas {...props} />
    </ReactFlowProvider>
  )
}

function Canvas({ id, board, view, onView, typed, dropped, acts }: BoardProps) {
  const boardHost = useBoard()
  const { files, changes, typing, focusOn, open, editedInWindow } = boardHost
  const flow = useReactFlow<BoardNode, LineEdge>()
  const far = useViewportStore(isFar)
  const host = useRef<HTMLDivElement>(null)
  const { nodes, setNodes, onNodesChange } = useBoardNodes(board)
  const lines = useMemo(() => edgesOf(board), [board])

  const [tool, setTool] = useState(SELECT)
  const [menu, setMenu] = useState<OpenMenu | null>(null)
  /** The card that is being measured, to show all of its text. */
  const [whole, setWhole] = useState<BoardCard | null>(null)
  const typedId = typed?.card.id
  const picked = nodes.filter((n) => n.selected)
  /** Cards are being picked by a box drawn around them. */
  const boxing = useOptionsStore((s) => s.userSelectionActive)
  /** The one card that is picked: what it isn't joined to fades (styles.css). */
  const followed = picked.length === 1 && !boxing ? picked[0].id : null
  const joined = useMemo(() => new Set(board.lines.flatMap(({ from, to }) => (from.id === followed ? [to.id] : to.id === followed ? [from.id] : []))), [board, followed])
  const drawnNodes = useMemo(
    () =>
      nodes.map((n): BoardNode => {
        // Drawn when it is out of view too, as a picked one is.
        if (n.id === typed?.card.id) return { ...n, zIndex: 1, dragging: true, className: 'joined', data: { card: typed.card, typed } } as CardNode
        // On top, and drawn when it is out of view too, as React Flow does for what is being dragged: it has the keyboard. Not for the box, which would hold on to it.
        if (n.selected) return { ...n, zIndex: 1, dragging: !boxing, className: 'joined' }
        return joined.has(n.id) ? { ...n, className: 'joined' } : n
      }),
    [nodes, joined, boxing, typed],
  )
  const drawnLines = useMemo(() => lines.map((l) => (followed && (l.source === followed || l.target === followed) ? { ...l, className: 'joined', data: { ...l.data!, joined: true } } : l)), [lines, followed])

  const pick = useCallback((ids: string[]) => setNodes((nodes) => nodes.map((n) => (!!n.selected === ids.includes(n.id) ? n : ({ ...n, selected: !n.selected } as BoardNode)))), [setNodes])
  const place = useCallback((moved: BoardNode[]) => changes.change((text) => placeCards(text, new Map(moved.map((n) => [n.id, n.position])))), [changes])

  const latest = useRef(nodes)
  latest.current = nodes
  /** An arrow key is down: where it leaves the cards is one change, once it is let go of. */
  const nudging = useRef(false)
  const endNudge = useCallback(() => {
    if (!nudging.current) return
    nudging.current = false
    place(latest.current.filter((n) => n.selected))
  }, [place])
  useEffect(() => {
    const ends = ['keyup', 'pointerdown', 'blur']
    ends.forEach((end) => window.addEventListener(end, endNudge, true))
    return () => {
      ends.forEach((end) => window.removeEventListener(end, endNudge, true))
      endNudge()
    }
  }, [endNudge])

  /** Moves the board when this isn't whole in sight, clear of the tool column, or is not at `zoom` yet. */
  const bringInSight = ({ x, y, width, height }: Rect, zoom = flow.getZoom()) => {
    const [from, to] = [flow.flowToScreenPosition({ x, y }), flow.flowToScreenPosition({ x: x + width, y: y + height })]
    const view = host.current!.getBoundingClientRect()
    if (zoom !== flow.getZoom() || from.x < view.left + COLUMN || from.y < view.top || to.x > view.right || to.y > view.bottom) void flow.setCenter(x + width / 2, y + height / 2, { zoom })
  }
  const drawnCard = (id: string) => host.current!.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(id)}"] .board-card`)

  const first = useRef<HTMLSpanElement>(null)
  const last = useRef<HTMLSpanElement>(null)
  /** Picks a card and gives it the keyboard, moving the board when it isn't whole in sight. */
  const goTo = (card: BoardCard) => {
    endNudge()
    pick([card.id])
    const { position, width, height } = nodes.find((n) => n.id === card.id)!
    bringInSight({ ...position, width: width!, height: height! })
    const drawn = drawnCard(card.id)
    if (drawn) drawn.focus({ preventScroll: true })
    else focusOn.current = card.id
  }
  /** Tab goes through the cards in the file's order, drawn or not. Past the last one the browser goes on from there. */
  const onTab = (e: KeyboardEvent) => {
    const at = board.cards.findIndex((c) => c.id === document.activeElement?.closest<HTMLElement>('.react-flow__node')?.dataset.id)
    if (at < 0) return
    const next = board.cards[at + (e.shiftKey ? -1 : 1)]
    if (!next) return (e.shiftKey ? first : last).current!.focus()
    e.preventDefault()
    goTo(next)
  }
  /** Before the first card or after the last one: who comes in by it goes to that card. */
  const edge = (ref: typeof first, card: BoardCard | undefined) =>
    card && <span ref={ref} tabIndex={0} onFocus={(e: FocusEvent) => !host.current!.contains(e.relatedTarget) && goTo(card)} />

  /** Too small to read, it comes at its full size. */
  const bringToType = (card: Rect) => bringInSight(card, isFar({ transform: [0, 0, flow.getZoom()] }) ? 1 : undefined)
  /** Types in a card (#526). An image or other file opens in its own window, and so does a Note with unsaved edits there. */
  const typeIn = (card: BoardCard) => {
    // What could not be saved is still there.
    if (card.id === typedId) return drawnCard(card.id)?.querySelector<HTMLElement>('.cm-content')?.focus()
    if (card.type === 'link') return
    if (card.type === 'file') {
      if (fileKind(card.path) !== 'Note') return open(card.path, { keep: true })
      if (editedInWindow(card.path) || files.get(card.path) === null) return
      if (card.height < ONLY_NAME_UNDER) {
        const size = { width: Math.max(card.width, NEW_WIDTH), height: NEW_HEIGHTS.Note }
        changes.change((text) => placeCards(text, new Map([[card.id, size]])))
        card = { ...card, ...size }
      }
    }
    bringToType(card)
    void typing.start(card)
  }
  useEffect(() => void (typedId && pick([typedId])), [typedId, pick])
  /** The last card that was put on the board without pointing at a spot. */
  const [added, setAdded] = useState<string>()
  useEffect(() => void (added && pick([added])), [added, pick])

  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    // The editor's own, Ctrl+Z too, also when it does nothing with them. But a Tab it has no use for goes to the next card.
    if ((e.target as HTMLElement).closest('.board-typing') && (e.key !== 'Tab' || e.defaultPrevented)) return
    // Not for the board: the card the DM went for is about to have its editor. Shift and the like do nothing by themselves.
    if (!MODIFIERS.has(e.key) && typing.hold(e.nativeEvent)) return (e.preventDefault(), e.stopPropagation())
    const step = undoKey(e.nativeEvent)
    const by = ARROWS[e.key]
    if (step) {
      e.preventDefault()
      endNudge()
      changes[step]()
    } else if (e.key === 'Tab') onTab(e)
    else if (e.key === 'Delete' && picked.length) {
      const ids = picked.map((n) => n.id)
      nudging.current = false
      changes.change((text) => removeCards(text, ids))
    } else if (e.key === 'Enter' && picked.length === 1 && !(e.target as HTMLElement).closest('button')) {
      e.preventDefault()
      typeIn(board.cards.find((c) => c.id === picked[0].id)!)
    } else if (by && picked.length && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault()
      nudging.current = true
      setNodes((nodes) => nodes.map((n) => (n.selected ? ({ ...n, position: { x: n.position.x + by.x, y: n.position.y + by.y } } as BoardNode) : n)))
    }
  }
  const endTyping = () => {
    // The card has the keyboard then, so the next key is the board's.
    if (typed) drawnCard(typed.card.id)?.focus({ preventScroll: true })
    return typing.stop()
  }
  const onEsc = () => {
    if (typed) {
      void endTyping()
      return true
    }
    // Not while the mouse has hold of a card: where it is let go is still to come.
    if (nodes.some((n) => n.dragging || n.resizing)) return true
    endNudge()
    pick([])
    setTool(SELECT)
    return picked.length > 0 || tool !== SELECT
  }
  const giveKeyboard = useCallback(() => {
    // None once the board is closed.
    const win = host.current?.closest<HTMLElement>('.item-window')
    if (!win?.contains(document.activeElement)) win?.focus({ preventScroll: true })
  }, [])
  const spotAt = (page: Point): Spot => ({ on: flow.screenToFlowPosition(page), page })
  const spotOf = ({ clientX, clientY }: { clientX: number; clientY: number }) => spotAt({ x: clientX, y: clientY })
  /** The middle of what shows, for who has no mouse to point with. */
  const inSight = (): Spot => {
    const { x, y, width, height } = host.current!.getBoundingClientRect()
    return { ...spotAt({ x: x + width / 2, y: y + height / 2 }), near: true }
  }
  /** The middle of a card on the page, or else where the board shows nearest to it. */
  const onCard = (id: string): Point => {
    const [card, view] = [drawnCard(id)!, host.current!].map((el) => el.getBoundingClientRect())
    return { x: Math.min(Math.max(card.x + card.width / 2, view.left), view.right), y: Math.min(Math.max(card.y + card.height / 2, view.top), view.bottom) }
  }
  // The same object at each draw, for what reads it by its context.
  const kit = useRef({} as BoardKit).current
  Object.assign(kit, {
    host: boardHost,
    openMenu: setMenu,
    newCard: (holds, { on, near }) => {
      const { width, height } = newSize(holds)
      const card = { id: newId(), ...holds, x: on.x - width / 2, y: on.y - height / 2, width, height }
      for (let over; near && (over = board.cards.find((c) => c.x < card.x + width && card.x < c.x + c.width && c.y < card.y + height && card.y < c.y + c.height)); ) card.y = over.y + over.height + STEP
      return card
    },
    add: (holds, spot) => {
      const card = kit.newCard(holds, spot)
      changes.change((text) => addCards(text, [card]))
      if (spot.near) {
        bringInSight(card)
        focusOn.current = card.id
        setAdded(card.id)
      }
      return card
    },
    typeIn,
    typeInNew: (making) =>
      void typing.start(
        making.then((card) => {
          // The board may be closed by now.
          if (card && host.current) bringToType(card)
          return card as TypedCard | null
        }),
      ),
    endTyping,
    // With what is typed in it so far, which goes on after.
    showWhole: async (card) => (await typing.save()) && setWhole(card),
  } satisfies BoardKit)
  const onContextMenu = (e: MouseEvent<HTMLElement>) => {
    // Something on the board had one of its own.
    if (e.defaultPrevented || nodes.some((n) => n.dragging || n.resizing)) return
    // No button: it was a key.
    const byKeys = e.button < 0
    const at = e.target as HTMLElement
    if (!byKeys && !at.closest('.react-flow')) return
    setTool(SELECT)
    const id = at.closest<HTMLElement>('.react-flow__node-card')?.dataset.id
    const were = picked.map((n) => n.id)
    // Of one of those that are picked it is about them all.
    const ids = byKeys || were.includes(id!) ? were : id ? [id] : []
    pick(ids)
    const spot = byKeys ? inSight() : spotOf(e)
    const cards = board.cards.filter((c) => ids.includes(c.id))
    if (!cards.length) return setMenu({ at: spot.page, label: 'Story Board menu', byKeys, items: <SpotEntries spot={spot} /> })
    setMenu({ at: byKeys ? onCard(cards[0].id) : spot.page, label: 'Card menu', byKeys, items: <CardEntries cards={cards} /> })
  }
  useEffect(() => {
    // The browser gives it to where text was last selected, which can be anywhere: what has the keyboard says whether it is for the board.
    const onPaste = (e: ClipboardEvent) => {
      const at = document.activeElement!
      const url = host.current!.closest('.item-window')!.contains(at) && !at.closest('input, .cm-editor') && wholeAddress(e.clipboardData!.getData('text/plain'))
      if (!url) return
      e.preventDefault()
      kit.add({ type: 'link', url }, inSight())
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  })
  useImperativeHandle(acts, () => ({ showAll: () => void flow.fitView(SHOW_ALL), onKey, onContextMenu, onEsc }))
  /** The last click was the tool's: a double-click that began with it is no double-click on what lies there. */
  const byTool = useRef(false)
  /** A box was drawn around cards since the last press: the click at its end is no tool's. */
  const boxed = useRef(false)

  // Names keep their size on the screen from afar: only then, as each change of `--k` has every card styled and drawn again.
  const { viewportStore } = useReactFlowStoreApi()
  const k = useRef(0)
  const sizeNames = useCallback(() => {
    const view = viewportStore.getState()
    const next = isFar(view) ? 1 / view.transform[2] : 1
    const off = next / k.current
    // So in a move they may be a quarter off, or zooming isn't smooth (storyBoardSpeed.spec.ts). Its end puts them right.
    if (off === 1 || (host.current!.hasAttribute('data-moving') && off > 0.8 && off < 1.25)) return
    host.current!.style.setProperty('--k', String((k.current = next)))
  }, [viewportStore])
  useLayoutEffect(() => {
    sizeNames()
    return viewportStore.subscribe(sizeNames)
  }, [viewportStore, sizeNames])
  // The spot in the middle stays there when the board gets another size: full screen, a corner dragged, a smaller DM View (#530).
  const [start] = useState(view)
  // As it was left is drawn for a board of no size, with the spot at its top left corner, so its first size brings that to the middle.
  const size = useRef(start && { width: 0, height: 0 })
  useEffect(() => {
    // Not anew when `flow` is another object, as it is once the board can be moved.
    size.current ??= viewportStore.getState()
    const keepSpot = () => {
      const { width, height, transform: [x, y, zoom] } = viewportStore.getState()
      const was = size.current!
      if (width === was.width && height === was.height) return
      const by = { x: (width - was.width) / 2, y: (height - was.height) / 2 }
      size.current = { width, height }
      void flow.setViewport({ x: x + by.x, y: y + by.y, zoom })
    }
    keepSpot()
    return viewportStore.subscribe(keepSpot)
  }, [viewportStore, flow, start])
  const setMoving = (moving: boolean) => {
    host.current!.toggleAttribute('data-moving', moving)
    sizeNames()
  }
  return (
    <KitContext.Provider value={kit}>
      <div
        ref={host}
        className={`board-canvas${far ? ' far' : ''}${followed ? ' following' : ''}${tool === SELECT ? '' : ' with-tool'}`}
        // React Flow keeps a press with Shift, which draws a box, from giving the window the keyboard.
        onPointerDownCapture={(e) => {
          boxed.current = false
          if (e.shiftKey) giveKeyboard()
        }}
        // Over the text of a picked card the wheel scrolls that, where there is more of it than shows; with Ctrl it always zooms.
        onWheelCapture={(e) => {
          const text = (e.target as HTMLElement).closest('.react-flow__node.selected .board-text, .board-typing .item-window-body')
          if (!e.ctrlKey && text && text.scrollHeight > text.clientHeight) e.stopPropagation()
        }}
        // With a tool in hand a click anywhere on the board is that tool's, on a card and the links in it too.
        onClickCapture={(e) => {
          const its = !!tool.use && !boxed.current && !!(e.target as HTMLElement).closest('.react-flow')
          if (e.detail < 2) byTool.current = its
          if (!its) return
          e.preventDefault()
          e.stopPropagation()
          setTool(SELECT)
          pick([])
          giveKeyboard()
          tool.use!(spotOf(e), kit)
        }}
        onDoubleClick={(e) => {
          const on = e.target as HTMLElement
          // A name or a link has opened what it names.
          if (byTool.current || on.closest('button, a, .board-typing')) return
          const id = on.closest<HTMLElement>('.react-flow__node')?.dataset.id
          if (id) typeIn(board.cards.find((c) => c.id === id)!)
          else if (on.matches('.react-flow__pane')) typeIn(kit.newCard({ type: 'text', text: '' }, spotOf(e)))
        }}
        onDragOver={(e) => {
          if (!dropped) return
          e.preventDefault()
          // Or the Map, which the window floats over, would take it too.
          e.stopPropagation()
          e.dataTransfer.dropEffect = 'move'
        }}
        onDrop={(e) => {
          if (!dropped) return
          e.preventDefault()
          e.stopPropagation()
          kit.add({ type: 'file', path: dropped }, spotOf(e))
          // From the Vault's tree, whose own Undo would take the next Ctrl+Z.
          giveKeyboard()
        }}
      >
        {edge(first, board.cards[0])}
        <ReactFlow
          id={id}
          nodes={drawnNodes}
          edges={drawnLines}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          // What is out of view isn't drawn. Each card and Frame says where its lines leave it (`boardNodes.ts`), for the lines to one that isn't.
          onlyRenderVisibleElements
          // A side is where a line starts as well as where one ends.
          connectionMode={ConnectionMode.Loose}
          zIndexMode="manual"
          fitView={!start}
          defaultViewport={start && { x: -start.x * start.zoom, y: -start.y * start.zoom, zoom: start.zoom }}
          fitViewOptions={SHOW_ALL}
          minZoom={0.1}
          maxZoom={2}
          zoomOnDoubleClick={false}
          onMoveStart={() => setMoving(true)}
          onMoveEnd={() => {
            setMoving(false)
            const { width, height, transform: [x, y, zoom] } = viewportStore.getState()
            // In hundredths: working it out again gives the same spot, so a board that only got another size is not moved.
            const spot = (size: number, from: number) => Math.round(((size / 2 - from) / zoom) * 100) / 100
            onView({ x: spot(width, x), y: spot(height, y), zoom })
          }}
          // Less is a click with an unsteady hand.
          nodeDragThreshold={3}
          paneDragThreshold={3}
          onNodeDragStop={(_e, _node, moved) => place(moved)}
          // Of several that are picked React Flow would keep them all.
          onNodeClick={(_e, { id }) => pick([id])}
          selectionKeyCode="Shift"
          selectionMode={SelectionMode.Partial}
          onSelectionStart={() => void (boxed.current = true)}
          nodesConnectable={false}
          nodesFocusable={false}
          edgesFocusable={false}
          disableKeyboardA11y
          // These would listen in the whole app.
          deleteKeyCode={null}
          multiSelectionKeyCode={null}
          panActivationKeyCode={null}
          zoomActivationKeyCode={null}
          proOptions={{ hideAttribution: true }}
        >
          <Background gap={24} size={1.4} color="var(--line)" />
        </ReactFlow>
        {edge(last, board.cards.at(-1))}
        <ToolColumn tool={tool} onTool={setTool} />
        {whole && (
          <WholeCard
            key={whole.id}
            card={whole}
            onHeight={(height) => {
              setWhole(null)
              const place = { height: Math.max(ONLY_NAME_UNDER, height) }
              if (!typing.place(whole.id, place)) changes.change((text) => placeCards(text, new Map([[whole.id, place]])))
            }}
          />
        )}
        {menu && <BoardMenu menu={menu} onClose={() => setMenu(null)} giveKeyboard={giveKeyboard} />}
      </div>
    </KitContext.Provider>
  )
}

/** A card's id as Obsidian makes them: 16 hex digits. */
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => byte.toString(16).padStart(2, '0')).join('')

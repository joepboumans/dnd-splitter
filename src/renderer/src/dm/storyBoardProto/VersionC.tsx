/** PROTOTYPE (#297), C "Chapters": each Frame is a column in story order, and the board keeps itself tidy. Cards unfold where they are. */
import { CaretDownIcon, CaretUpIcon, PlusIcon } from '@phosphor-icons/react'
import { Fragment, useLayoutEffect, useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent, type MutableRefObject, type PointerEvent, type WheelEvent } from 'react'
import { isImagePath } from '../../../../core/noteLinks'
import { CARDS, FRAMES, hexOf, LINE, LINES, type Card, type Colour, type Line } from './demo'
import { LineInput, newId } from './flow'
import { AskUrl, CardBody, CardIcon, cardOfPath, Colours, isWeb, Item, Menu, nameOfCard, newNote, PickNote, TypeText, useHost, useKept } from './shared'

interface Column { id: string; title: string; colour?: Colour; cards: string[] }
interface Chapters { columns: Column[]; cards: Record<string, Card>; lines: Line[]; open: string[] }
const first = (): Chapters => ({
  columns: [
    { ...FRAMES[0], cards: ['ilse', 'favour', 'ferry'] },
    { ...FRAMES[1], cards: ['bram', 'watch', 'keepers'] },
    { ...FRAMES[2], cards: ['witch', 'bell', 'tide', 'tables'] },
  ],
  cards: CARDS, lines: LINES, open: ['ferry'],
})
const MOVED = 'application/x-story-card'
const view = { zoom: 1 }
interface Drawn { id: string; d: string; x: number; y: number }
type MenuC = { at: { x: number; y: number }; what: 'card' | 'line' | 'column' | 'add' | 'pick' | 'url'; id: string }

export function VersionC({ fit }: { fit: MutableRefObject<() => void> }) {
  const host = useHost()
  const { now, set, mark, undo, redo } = useKept<Chapters>('C', first)
  const [picked, setPicked] = useState<string | null>(null)
  const [typing, setTyping] = useState<string | null>(null)
  const [menu, setMenu] = useState<MenuC | null>(null)
  const [drop, setDrop] = useState<{ column: string; at: number } | null>(null)
  const [drawn, setDrawn] = useState<Drawn[]>([])
  const [pull, setPull] = useState<{ from: string; x: number; y: number } | null>(null)
  const [zoom, setZoom] = useState(view.zoom)
  const scroller = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const [tray, setTray] = useState(true)
  const [query, setQuery] = useState('')
  const zoomTo = (z: number) => setZoom((view.zoom = Math.max(0.3, Math.min(1.5, z))))
  fit.current = () => {
    const [s, c] = [scroller.current!, sheet.current!]
    const r = c.getBoundingClientRect()
    const ends = [...c.querySelectorAll('.sb-column, .sb-add.chapter')].map((e) => e.getBoundingClientRect())
    const [w, h] = [Math.max(...ends.map((e) => e.right)) - r.left, Math.max(...ends.map((e) => e.bottom)) - r.top]
    zoomTo(Math.min((s.clientWidth - 24) / (w / zoom), (s.clientHeight - 24) / (h / zoom), 1))
  }
  const placeOf = (id: string) => {
    const c = now.columns.findIndex((c) => c.cards.includes(id))
    return { c, r: now.columns[c]?.cards.indexOf(id) ?? -1 }
  }
  /** Lines between a card and the one right under it run through the gap between them. */
  const under = (id: string, next?: string) => now.lines.find((l) => (l.from === id && l.to === next) || (l.to === id && l.from === next))

  // The lines follow the cards, wherever those end up.
  const measure = () => {
    const el = sheet.current
    if (!el) return
    const base = el.getBoundingClientRect()
    const box = (id: string) => {
      const r = el.querySelector(`[data-card="${id}"]`)?.getBoundingClientRect()
      return r && { l: (r.left - base.left) / zoom, r: (r.right - base.left) / zoom, t: (r.top - base.top) / zoom, b: (r.bottom - base.top) / zoom }
    }
    const ends = new Map<string, { line: string; to: number }[]>()
    const sides = now.lines.map((l) => {
      const [a, b] = [placeOf(l.from), placeOf(l.to)]
      const near = a.c === b.c && Math.abs(a.r - b.r) === 1
      const side = a.c < b.c ? ['r', 'l'] : a.c > b.c ? ['l', 'r'] : ['l', 'l']
      if (!near) for (const [id, s, other] of [[l.from, side[0], l.to], [l.to, side[1], l.from]]) ends.set(id + s, [...(ends.get(id + s) ?? []), { line: l.id, to: box(other)?.t ?? 0 }])
      return { l, near, side }
    })
    const yOf = (id: string, s: string, line: string, b: { t: number; b: number }) => {
      const all = (ends.get(id + s) ?? []).sort((x, y) => x.to - y.to)
      return b.t + (Math.min(b.b - b.t, 96) * (all.findIndex((e) => e.line === line) + 1)) / (all.length + 1)
    }
    const next = sides.flatMap(({ l, near, side }): Drawn[] => {
      const [a, b] = [box(l.from), box(l.to)]
      if (!a || !b) return []
      if (near) {
        const [x, y1, y2] = [a.l + 30, a.t < b.t ? a.b : a.t, a.t < b.t ? b.t - 3 : b.b + 3]
        return [{ id: l.id, d: `M${x} ${y1}V${y2}`, x: x + 12, y: (y1 + y2) / 2 }]
      }
      const [x1, y1] = [side[0] === 'r' ? a.r : a.l, yOf(l.from, side[0], l.id, a)]
      const [x2, y2] = [side[1] === 'r' ? b.r + 3 : b.l - 3, yOf(l.to, side[1], l.id, b)]
      const out = side[0] === 'r' ? 1 : -1
      const same = side[0] === side[1]
      const reach = same ? 46 : Math.max(50, Math.abs(x2 - x1) / 2)
      const c = [x1 + out * reach, x2 + (same ? out : -out) * reach]
      // Its text stands in the gap next to where it leaves, never behind a column it crosses.
      const at = (t: number) => ({ x: (1 - t) ** 3 * x1 + 3 * (1 - t) ** 2 * t * c[0] + 3 * (1 - t) * t * t * c[1] + t ** 3 * x2, y: (1 - t) ** 3 * y1 + 3 * (1 - t) ** 2 * t * y1 + 3 * (1 - t) * t * t * y2 + t ** 3 * y2 })
      let t = 0.5
      if (!same && Math.abs(x2 - x1) > 260) for (t = 0; t < 1 && Math.abs(at(t).x - x1) < 84; t += 0.01);
      return [{ id: l.id, d: `M${x1} ${y1}C${c[0]} ${y1} ${c[1]} ${y2} ${x2} ${y2}`, ...at(t) }]
    })
    setDrawn((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next))
  }
  const latest = useRef(measure)
  latest.current = measure
  useLayoutEffect(() => measure())
  useLayoutEffect(() => {
    const seen = new ResizeObserver(() => latest.current())
    seen.observe(sheet.current!)
    for (const card of sheet.current!.querySelectorAll('[data-card]')) seen.observe(card)
    return () => seen.disconnect()
  }, [now.columns])

  const setCard = (id: string, card: Card) => set((s) => ({ ...s, cards: { ...s.cards, [id]: card } }))
  const setColumn = (id: string, to: Partial<Column>) => set((s) => ({ ...s, columns: s.columns.map((c) => (c.id === id ? { ...c, ...to } : c)) }))
  const toggle = (id: string, open = !now.open.includes(id)) => set((s) => ({ ...s, open: open ? [...new Set([...s.open, id])] : s.open.filter((o) => o !== id) }))
  const put = (id: string, column: string, at: number) =>
    set((s) => ({
      ...s,
      columns: s.columns.map((c) => {
        const was = c.cards.indexOf(id)
        const cards = c.cards.filter((x) => x !== id)
        if (c.id === column) cards.splice(was >= 0 && was < at ? at - 1 : at, 0, id)
        return { ...c, cards }
      }),
    }))
  const add = (card: Card, column: string, at = Infinity, type = false) => {
    mark()
    const id = newId()
    setCard(id, card)
    put(id, column, at)
    setPicked(id)
    if (!type) return
    toggle(id, true)
    setTyping(id)
  }
  const remove = (id: string) => {
    mark()
    set((s) => ({ ...s, lines: s.lines.filter((l) => l.id !== id && l.from !== id && l.to !== id), columns: s.columns.map((c) => ({ ...c, cards: c.cards.filter((x) => x !== id) })) }))
    setPicked(null)
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input, .cm-editor')) return
    const [ctrl, key] = [e.ctrlKey || e.metaKey, e.key.toLowerCase()]
    const did =
      (ctrl && key === 'z' && (e.shiftKey ? redo() : undo(), true)) ||
      (ctrl && key === 'y' && (redo(), true)) ||
      ((key === 'delete' || key === 'backspace') && !!picked && (remove(picked), true)) ||
      (key === 'enter' && !!picked && !!now.cards[picked] && (toggle(picked), true)) ||
      (key === 'escape' && !!picked && (setPicked(null), true))
    if (!did) return
    e.preventDefault()
    e.stopPropagation()
  }
  const over = (e: DragEvent, column: string) => {
    if (!e.dataTransfer.types.includes('text/plain') && !e.dataTransfer.types.includes(MOVED)) return
    e.preventDefault()
    e.stopPropagation()
    const rows = [...e.currentTarget.querySelectorAll('[data-card]')]
    const at = rows.findIndex((r) => e.clientY < r.getBoundingClientRect().top + r.getBoundingClientRect().height / 2)
    setDrop({ column, at: at < 0 ? rows.length : at })
  }
  const dropped = (e: DragEvent, column: string) => {
    e.preventDefault()
    e.stopPropagation()
    const [id, path] = [e.dataTransfer.getData(MOVED), e.dataTransfer.getData('text/plain')]
    if (id) {
      mark()
      put(id, column, drop?.at ?? Infinity)
    } else if (host.paths.includes(path)) add(cardOfPath(path), column, drop?.at)
    setDrop(null)
  }
  /** From a card's dot to another card: a line. */
  const draw = (e: PointerEvent, from: string) => {
    e.preventDefault()
    e.stopPropagation()
    const move = (ev: globalThis.PointerEvent) => {
      const base = sheet.current!.getBoundingClientRect()
      setPull({ from, x: (ev.clientX - base.left) / zoom, y: (ev.clientY - base.top) / zoom })
    }
    const up = (ev: globalThis.PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      setPull(null)
      const to = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>('[data-card]')?.dataset.card
      if (!to || to === from) return
      mark()
      const id = newId()
      set((s) => ({ ...s, lines: [...s.lines, { id, from, to, text: '', arrow: true }] }))
      setTyping(id)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  const openMenu = (e: { preventDefault: () => void; stopPropagation: () => void; clientX: number; clientY: number }, what: MenuC['what'], id: string) => (e.preventDefault(), e.stopPropagation(), setMenu({ at: { x: e.clientX, y: e.clientY }, what, id }))
  const close = () => setMenu(null)
  const then = (run: () => void) => () => (close(), run())
  const lineById = (id: string) => now.lines.find((l) => l.id === id)!
  const used = new Set(now.columns.flatMap((c) => c.cards.map((id) => now.cards[id].path)))
  const unused = host.paths.filter((p) => (/\.md$/i.test(p) || isImagePath(p)) && !used.has(p) && p.toLowerCase().includes(query.toLowerCase()))
  const from = pull && sheet.current?.querySelector(`[data-card="${pull.from}"]`)?.getBoundingClientRect()
  const base = sheet.current?.getBoundingClientRect()

  return (
    <div
      className={`sb-board sb-C${zoom < 0.5 ? ' sb-far' : ''}`}
      style={{ '--k': 1 / zoom } as CSSProperties}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onPaste={(e) => {
        const text = e.clipboardData.getData('text/plain')
        if (!(e.target as HTMLElement).closest('input, .cm-editor') && isWeb(text)) add({ kind: 'web', url: text.trim() }, now.columns.find((c) => picked && c.cards.includes(picked))?.id ?? now.columns[0].id)
      }}
    >
      <aside className={`sb-tray${tray ? '' : ' shut'}`}>
        <button className="sb-tray-head" aria-expanded={tray} onClick={() => setTray(!tray)}>{tray ? 'Not on the board' : `${unused.length}`}{tray && <small>{unused.length}</small>}</button>
        {tray && <input type="search" placeholder="Search" aria-label="Search the Notes not on the board" value={query} onChange={(e) => setQuery(e.target.value)} />}
        {tray && <ul>{unused.map((p) => <li key={p} draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', p)} onDoubleClick={() => host.openNote(p)} title="Drag it into a chapter"><CardIcon kind={isImagePath(p) ? 'image' : 'note'} />{nameOfCard({ kind: 'note', path: p })}</li>)}</ul>}
      </aside>
      <div
        className="sb-scroll"
        ref={scroller}
        onWheel={(e: WheelEvent) => e.ctrlKey && zoomTo(zoom * Math.exp(-e.deltaY * 0.0015))}
        onPointerDown={(e) => {
          if (!(e.target as HTMLElement).closest('[data-card], button, input, .sb-line-text, .sb-column-head')) setPicked(null)
        }}
      >
        <div className="sb-sheet" ref={sheet} style={{ zoom }}>
          <svg className="sb-lines" aria-hidden>
            <defs>{[LINE, ...['1', '2', '3', '4', '5', '6'].map((c) => hexOf(c as Colour)!)].map((c) => <marker key={c} id={`arrow-${c.slice(1)}`} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 10 5 0 10z" fill={c} /></marker>)}</defs>
            {drawn.map(({ id, d }) => {
              const l = now.lines.find((l) => l.id === id)
              if (!l) return null
              const c = hexOf(l.colour) ?? LINE
              return (
                <Fragment key={id}>
                  <path d={d} stroke={c} strokeWidth={picked === id ? 3.5 : 2.25} markerEnd={l.arrow ? `url(#arrow-${c.slice(1)})` : undefined} />
                  <path className="hit" d={d} onClick={() => setPicked(id)} onDoubleClick={() => (mark(), setTyping(id))} onContextMenu={(e) => (setPicked(id), openMenu(e, 'line', id))} />
                </Fragment>
              )
            })}
            {pull && from && base && <path d={`M${(from.right - base.left) / zoom} ${(from.top + from.height / 2 - base.top) / zoom}L${pull.x} ${pull.y}`} stroke="var(--accent)" strokeWidth="2.25" strokeDasharray="6 4" />}
          </svg>
          {now.columns.map((c, at) => (
            <section key={c.id} className="sb-column" style={{ '--c': hexOf(c.colour) ?? LINE } as CSSProperties} aria-label={c.title} onDragOver={(e) => over(e, c.id)} onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDrop(null)} onDrop={(e) => dropped(e, c.id)}>
              <div className="sb-column-head" onDoubleClick={() => (mark(), setTyping(c.id))} onContextMenu={(e) => openMenu(e, 'column', c.id)} title="Double-click to rename it, right-click for its colour and place">
                <span className="sb-number">{at + 1}</span>
                {typing === c.id ? <LineInput text={c.title} onDone={(t) => (setColumn(c.id, { title: t || c.title }), setTyping(null))} /> : <h3>{c.title}</h3>}
              </div>
              {c.cards.map((id, i) => {
                const card = now.cards[id]
                const isOpen = now.open.includes(id)
                const can = card.kind === 'note' || card.kind === 'image'
                return (
                  <Fragment key={id}>
                    {drop?.column === c.id && drop.at === i && <div className="sb-drop" />}
                    <article
                      data-card={id}
                      className={`sb-row ${card.kind}${isOpen ? ' open' : ''}${picked === id ? ' picked' : ''}${under(id, c.cards[i + 1]) ? ' joined' : ''}`}
                      style={{ '--c': hexOf(card.colour) ?? 'initial' } as CSSProperties}
                      draggable={typing !== id}
                      onDragStart={(e) => (e.dataTransfer.setData(MOVED, id), (e.dataTransfer.effectAllowed = 'move'))}
                      onClick={() => setPicked(id)}
                      onDoubleClick={() => (card.kind === 'image' || card.kind === 'web' ? toggle(id) : (mark(), toggle(id, true), setTyping(id)))}
                      onContextMenu={(e) => (setPicked(id), openMenu(e, 'card', id))}
                    >
                      {can && (
                        <header>
                          <CardIcon kind={card.kind} />
                          <button className="sb-name" onClick={() => host.openNote(card.path!)} title="Open it in its own window">{nameOfCard(card)}</button>
                          <button className="icon sb-unfold" aria-label={isOpen ? 'Fold' : 'Unfold'} title={isOpen ? 'Fold' : 'Unfold: read the whole Note here'} aria-expanded={isOpen} onClick={() => toggle(id)}>{isOpen ? <CaretUpIcon size={14} /> : <CaretDownIcon size={14} />}</button>
                        </header>
                      )}
                      {!can && <span className="sb-far-name">{nameOfCard(card)}</span>}
                      {typing === id ? <TypeText card={card} onText={(text) => setCard(id, { ...card, text })} done={() => setTyping(null)} /> : <div className="sb-body"><CardBody card={card} /></div>}
                      <span className="sb-dot" title="Drag to another card for a line" draggable={false} onPointerDown={(e) => draw(e, id)} />
                    </article>
                  </Fragment>
                )
              })}
              {drop?.column === c.id && drop.at >= c.cards.length && <div className="sb-drop" />}
              <button className="sb-add" onClick={(e) => openMenu(e, 'add', c.id)}><PlusIcon size={14} /> Add</button>
            </section>
          ))}
          <button className="sb-add chapter" onClick={() => (mark(), set((s) => ({ ...s, columns: [...s.columns, { id: newId(), title: 'New Frame', cards: [] }] })))}><PlusIcon size={14} /> Frame</button>
          {drawn.map(({ id, x, y }) => {
            const l = now.lines.find((l) => l.id === id)
            const near = l && placeOf(l.from).c === placeOf(l.to).c && Math.abs(placeOf(l.from).r - placeOf(l.to).r) === 1
            if (!l || (!l.text && typing !== id)) return null
            return (
              <div key={id} className={`sb-line-text${near ? ' beside' : ''}${picked === id ? ' picked' : ''}`} style={{ left: x, top: y, color: hexOf(l.colour) }} onClick={() => setPicked(id)} onDoubleClick={() => (mark(), setTyping(id))} onContextMenu={(e) => (setPicked(id), openMenu(e, 'line', id))}>
                {typing === id ? <LineInput text={l.text} onDone={(text) => (set((s) => ({ ...s, lines: s.lines.map((x) => (x.id === id ? { ...x, text } : x)) })), setTyping(null))} /> : l.text}
              </div>
            )
          })}
        </div>
      </div>
      {menu && (
        <Menu at={menu.at} onClose={close}>
          {menu.what === 'pick' ? <PickNote onPick={(p) => (close(), add(cardOfPath(p), menu.id))} />
          : menu.what === 'url' ? <AskUrl onPick={(url) => (close(), add({ kind: 'web', url }, menu.id))} />
          : menu.what === 'add' ? (
            <>
              <Item onPick={then(() => add({ kind: 'text', text: '' }, menu.id, Infinity, true))}>Text</Item>
              <Item onPick={() => setMenu({ ...menu, what: 'pick' })}>Note or image…</Item>
              <Item onPick={then(() => void newNote(host).then((path) => path && add({ kind: 'note', path }, menu.id, Infinity, true)))}>New Note</Item>
              <Item onPick={() => setMenu({ ...menu, what: 'url' })}>Web page…</Item>
            </>
          ) : menu.what === 'column' ? (
            <>
              <Colours now={now.columns.find((c) => c.id === menu.id)?.colour} onPick={(colour) => (close(), mark(), setColumn(menu.id, { colour }))} />
              <Item hint="Double-click" onPick={then(() => setTyping(menu.id))}>Rename</Item>
              {([['Move left', -1], ['Move right', 1]] as const).map(([name, by]) => {
                const i = now.columns.findIndex((c) => c.id === menu.id)
                return now.columns[i + by] && <Item key={name} onPick={then(() => (mark(), set((s) => {
                  const columns = [...s.columns]
                  columns.splice(i + by, 0, ...columns.splice(i, 1))
                  return { ...s, columns }
                })))}>{name}</Item>
              })}
            </>
          ) : menu.what === 'line' ? (
            <>
              <Colours now={lineById(menu.id).colour} onPick={(colour) => (close(), mark(), set((s) => ({ ...s, lines: s.lines.map((l) => (l.id === menu.id ? { ...l, colour } : l)) })))} />
              <Item hint="Double-click" onPick={then(() => (mark(), setTyping(menu.id)))}>Text on the line</Item>
              <Item onPick={then(() => (mark(), set((s) => ({ ...s, lines: s.lines.map((l) => (l.id === menu.id ? { ...l, arrow: !l.arrow } : l)) }))))}>{lineById(menu.id).arrow ? 'No arrow' : 'Arrow'}</Item>
              <Item danger hint="Del" onPick={then(() => remove(menu.id))}>Delete</Item>
            </>
          ) : (
            <>
              <Colours now={now.cards[menu.id].colour} onPick={(colour) => (close(), mark(), setCard(menu.id, { ...now.cards[menu.id], colour }))} />
              {now.cards[menu.id].path && <Item onPick={then(() => host.openNote(now.cards[menu.id].path!))}>Open in its own window</Item>}
              <Item onPick={then(() => toggle(menu.id))}>{now.open.includes(menu.id) ? 'Fold' : 'Unfold'}</Item>
              <Item danger hint="Del" onPick={then(() => remove(menu.id))}>Take off the board</Item>
            </>
          )}
        </Menu>
      )}
    </div>
  )
}

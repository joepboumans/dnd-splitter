// PROTOTYPE (notes live preview, after #272/#293): what should taking Notes look like? One Obsidian-style live-preview
// editor in three layouts, switched from the pink bar at the bottom: A side drawer page, B wide pane with tree, C floating window.
// Throwaway: lives on branch prototype/notes-live-preview, never merged. Notes are in memory; nothing is saved.
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { EditorView, keymap } from '@codemirror/view'
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, ExternalLink, FileText, FolderOpen, PanelLeft, Pin, Presentation, X } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { DmScreenModel } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import demoMapUrl from '../../../../prototypes/demo-map.png'
import { livePreview } from './NotesLivePreviewPrototype.livePreview'
import './NotesLivePreviewPrototype.css'

const VARIANTS = [
  { key: 'A', name: 'Drawer page' },
  { key: 'B', name: 'Wide pane + tree' },
  { key: 'C', name: 'Floating window' },
] as const
type Key = (typeof VARIANTS)[number]['key']

const SESSION = 'Sessions/Session 12 - The Sunken Crypt.md'
const MIRELA = 'NPCs/Mirela the Ferrywoman.md'
const SAMPLE: Record<string, string> = {
  [SESSION]: `Session 12, after the party crossed the **Blackwater** with *Mirela's* help. See [[Mirela the Ferrywoman]] for her prices, and [[Old Bell Tower]] for a Note that does not exist yet.

# Act I: The crossing

## Read aloud

> The water here is still and black. Something below the surface **glows** faintly, like a lantern held under ice.

> [!note] Secret door
> The east wall of the crypt hides a door. DC 15 Perception, or **automatic** if they read the inscription.

> [!warning]
> The undead wake when the bell rings. Keep the pressure on.

# Act II: The crypt

## To do this session

- [ ] Give the party the *Bell of Sorrows* handout
- [x] Roll the ferry crossing encounter
- [ ] Ask who keeps watch at night

### Encounter order

1. Drowned sentries (2 × Ghoul)
2. The crypt keeper, ~~alone~~ with two wights
3. Treasure: \`3d6 × 10 gp\` and the **Moonlit Key**

Initiative macro:

\`\`\`text
/r 1d20 + DEX
/r 2d6 + 3 slashing
\`\`\`

---

The crypt, as the players will see it:

![[demo-map.png]]

More lore in [the wiki](https://example.org/sunken-crypt) and a plain image too: ![Crypt map](demo-map.png)
`,
  [MIRELA]: `A weathered half-elf who poles the **only** boat across the Blackwater.

- Price: 5 sp a head, *double* after dark
- Knows the crypt's old name
- Owes a favour to the party since [[Session 12 - The Sunken Crypt]]

> [!tip] Roleplay
> Speaks slowly, never names the dead.
`,
  'Places/Blackwater.md': 'A slow, dark river. Nothing lives in it that should.\n',
}
const IMAGES: Record<string, string> = { 'demo-map.png': demoMapUrl }
const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/, '')
const pathOf = (target: string, notes: Record<string, string>) => Object.keys(notes).find((p) => nameOf(p).toLowerCase() === target.toLowerCase())

export function NotesLivePreviewPrototype({ model, dispatch }: { model: DmScreenModel | null; dispatch: Dispatch }) {
  const [variant, setVariant] = useState<Key>(() => (localStorage.getItem('proto-notes-live') as Key) ?? 'A')
  const [open, setOpen] = useState(true)
  const [notes, setNotes] = useState(SAMPLE)
  const [hist, setHist] = useState({ list: [SESSION], at: 0 })
  const [flash, setFlash] = useState<string | null>(null)
  useEffect(() => localStorage.setItem('proto-notes-live', variant), [variant])
  useEffect(() => {
    if (!flash) return
    const t = setTimeout(() => setFlash(null), 2000)
    return () => clearTimeout(t)
  }, [flash])
  const step = (d: number) => {
    const i = VARIANTS.findIndex((v) => v.key === variant)
    setVariant(VARIANTS[(i + d + VARIANTS.length) % VARIANTS.length].key)
    setOpen(true)
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('input, textarea, [contenteditable]')) return
      if (e.altKey && e.key === 'ArrowLeft') step(-1)
      if (e.altKey && e.key === 'ArrowRight') step(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  const loadSample = async () => {
    const bytes = new Uint8Array(await (await fetch(demoMapUrl)).arrayBuffer())
    await dispatch({ type: 'importImageMap', bytes, name: 'Sample: Forest ruins' })
    await dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 40, offsetX: 0, offsetY: 0 } })
  }
  const current = hist.list[hist.at]
  const go = (path: string) => setHist((h) => ({ list: [...h.list.slice(0, h.at + 1), path], at: h.at + 1 }))
  const openTarget = (target: string) => {
    if (/^https?:/.test(target)) return setFlash(`Would open ${target} in the browser`)
    const path = pathOf(target, notes)
    if (path) go(path)
    else setFlash(`No Note "${target}" yet: would offer to create it`)
  }
  const page: PageProps = {
    path: current,
    text: notes[current],
    onChange: (text) => setNotes((n) => ({ ...n, [current]: text })),
    onOpen: openTarget,
    exists: (t) => !!pathOf(t, notes),
    canBack: hist.at > 0,
    canForward: hist.at < hist.list.length - 1,
    onBack: () => setHist((h) => ({ ...h, at: Math.max(0, h.at - 1) })),
    onForward: () => setHist((h) => ({ ...h, at: Math.min(h.list.length - 1, h.at + 1) })),
    onClose: () => setOpen(false),
    onStub: setFlash,
    mapName: model?.map ? 'Sample: Forest ruins' : null,
  }
  const tree = <Tree notes={notes} current={current} onPick={go} />
  const cur = VARIANTS.find((v) => v.key === variant)!
  return (
    <>
      {open && variant === 'A' && <DrawerPage page={page} tree={tree} />}
      {open && variant === 'B' && <WidePane page={page} tree={tree} />}
      {open && variant === 'C' && <FloatingWindow page={page} tree={tree} />}
      {flash && <div className="proto-flash">{flash}</div>}
      <div className="proto-switcher" role="toolbar" aria-label="Prototype variants">
        <button onClick={() => step(-1)} aria-label="Previous variant"><ChevronLeft size={16} /></button>
        <span>PROTOTYPE {cur.key} ({cur.name})</span>
        <button onClick={() => step(1)} aria-label="Next variant"><ChevronRight size={16} /></button>
        {!open && <button onClick={() => setOpen(true)}>Open Note</button>}
        {!model?.map && <button onClick={() => void loadSample()}>Load sample Map</button>}
      </div>
    </>
  )
}

interface PageProps {
  path: string
  text: string
  onChange: (text: string) => void
  onOpen: (target: string) => void
  exists: (target: string) => boolean
  canBack: boolean
  canForward: boolean
  onBack: () => void
  onForward: () => void
  onClose: () => void
  onStub: (message: string) => void
  mapName: string | null
}

/** The one live-preview editor every variant shares; remounts per Note. */
function LiveEditor({ path, text, onChange, onOpen, exists }: Pick<PageProps, 'path' | 'text' | 'onChange' | 'onOpen' | 'exists'>) {
  const host = useRef<HTMLDivElement>(null)
  const latest = useRef({ onChange, onOpen, exists })
  latest.current = { onChange, onOpen, exists }
  useEffect(() => {
    const view = new EditorView({
      doc: text,
      parent: host.current!,
      extensions: [
        history(),
        keymap.of([...defaultKeymap, ...historyKeymap]),
        livePreview({
          open: (t) => latest.current.onOpen(t),
          imageUrl: (name) => IMAGES[name] ?? null,
          exists: (t) => latest.current.exists(t),
        }),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ 'aria-label': 'Note text' }),
        EditorView.updateListener.of((u) => u.docChanged && latest.current.onChange(u.state.doc.toString())),
      ],
    })
    return () => view.destroy()
    // Loaded once per Note path.
  }, [path])
  return <div className="proto-live" ref={host} />
}

function Toolbar({ page, children }: { page: PageProps; children?: React.ReactNode }) {
  const [pinned, setPinned] = useState(false)
  return (
    <div className="proto-note-toolbar">
      {children}
      <button className="icon" disabled={!page.canBack} onClick={page.onBack} aria-label="Back" title="Back"><ArrowLeft size={16} /></button>
      <button className="icon" disabled={!page.canForward} onClick={page.onForward} aria-label="Forward" title="Forward"><ArrowRight size={16} /></button>
      <span className="proto-crumb" title={page.path}>{page.path.replace(/\.md$/, '').split('/').join(' / ')}</span>
      <button className="toggle icon" aria-pressed={pinned} disabled={!page.mapName} onClick={() => setPinned(!pinned)} aria-label="Pin to this Map" title={page.mapName ? `Pin to ${page.mapName}` : 'Open a Map to pin'}><Pin size={16} /></button>
      <button className="icon" onClick={() => page.onStub('Would send this Note to the Player Screen as a Handout')} aria-label="Show to players" title="Show to players"><Presentation size={16} /></button>
      <button className="icon" onClick={() => page.onStub('Would open this Note in Obsidian')} aria-label="Open in Obsidian" title="Open in Obsidian"><ExternalLink size={16} /></button>
      <button className="icon" onClick={page.onClose} aria-label="Close" title="Close"><X size={16} /></button>
    </div>
  )
}

function NoteBody({ page }: { page: PageProps }) {
  return (
    <div className="proto-note-scroll">
      <div className="proto-note-column">
        <div className="proto-note-title">{page.path.slice(page.path.lastIndexOf('/') + 1).replace(/\.md$/, '')}</div>
        <LiveEditor key={page.path} {...page} />
      </div>
    </div>
  )
}

function Tree({ notes, current, onPick }: { notes: Record<string, string>; current: string; onPick: (path: string) => void }) {
  const folders = [...new Set(Object.keys(notes).map((p) => p.slice(0, p.lastIndexOf('/'))))].sort()
  return (
    <nav className="proto-tree" aria-label="Notes">
      {folders.map((f) => (
        <div key={f}>
          <div className="proto-tree-folder"><FolderOpen size={14} /> {f}</div>
          {Object.keys(notes).filter((p) => p.startsWith(f + '/')).sort().map((p) => (
            <button key={p} className={`proto-tree-note${p === current ? ' current' : ''}`} onClick={() => onPick(p)}><FileText size={14} /> {nameOf(p)}</button>
          ))}
        </div>
      ))}
    </nav>
  )
}

/** A: the existing side drawer, as a proper note page. The tree folds down above the page. */
function DrawerPage({ page, tree }: { page: PageProps; tree: React.ReactNode }) {
  const [showTree, setShowTree] = useState(false)
  return (
    <aside className="proto-notes proto-a">
      <Toolbar page={page}>
        <button className="toggle icon" aria-pressed={showTree} onClick={() => setShowTree(!showTree)} aria-label="Show the Notes tree" title="Notes tree"><PanelLeft size={16} /></button>
      </Toolbar>
      {showTree && <div className="proto-a-tree">{tree}</div>}
      <NoteBody page={page} />
    </aside>
  )
}

/** B: a wide pane, resizable from its left edge, with a collapsible tree on its left and a centred text column. */
function WidePane({ page, tree }: { page: PageProps; tree: React.ReactNode }) {
  const [width, setWidth] = useState(() => Math.round(window.innerWidth / 2))
  const [showTree, setShowTree] = useState(true)
  const drag = (e: ReactPointerEvent) => {
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    el.onpointermove = (m) => setWidth(Math.min(window.innerWidth - 200, Math.max(420, window.innerWidth - m.clientX)))
    el.onpointerup = () => (el.onpointermove = null)
  }
  return (
    <aside className="proto-notes proto-b" style={{ width }}>
      <div className="proto-b-grip" onPointerDown={drag} title="Drag to resize" />
      {showTree && <div className="proto-b-tree">{tree}</div>}
      <div className="proto-b-main">
        <Toolbar page={page}>
          <button className="toggle icon" aria-pressed={showTree} onClick={() => setShowTree(!showTree)} aria-label="Show the Notes tree" title="Notes tree"><PanelLeft size={16} /></button>
        </Toolbar>
        <NoteBody page={page} />
      </div>
    </aside>
  )
}

/** C: a floating window over the Map: drag its title bar, resize from the corner, its own tree toggle. */
function FloatingWindow({ page, tree }: { page: PageProps; tree: React.ReactNode }) {
  const [pos, setPos] = useState({ x: Math.round(window.innerWidth * 0.42), y: 80 })
  const [showTree, setShowTree] = useState(false)
  const drag = (e: ReactPointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return
    const el = e.currentTarget as HTMLElement
    const start = { x: e.clientX - pos.x, y: e.clientY - pos.y }
    el.setPointerCapture(e.pointerId)
    el.onpointermove = (m) => setPos({ x: m.clientX - start.x, y: Math.max(0, m.clientY - start.y) })
    el.onpointerup = () => (el.onpointermove = null)
  }
  return (
    <div className="proto-notes proto-c" style={{ left: pos.x, top: pos.y }}>
      <div className="proto-c-bar" onPointerDown={drag}>
        <Toolbar page={page}>
          <button className="toggle icon" aria-pressed={showTree} onClick={() => setShowTree(!showTree)} aria-label="Show the Notes tree" title="Notes tree"><PanelLeft size={16} /></button>
        </Toolbar>
      </div>
      <div className="proto-c-body">
        {showTree && <div className="proto-c-tree">{tree}</div>}
        <NoteBody page={page} />
      </div>
    </div>
  )
}

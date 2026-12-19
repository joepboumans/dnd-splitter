// PROTOTYPE (notes live preview, after #272/#293): what should taking Notes look like? A Typora-style live-preview editor
// in a wide docked pane (tree folds away while you type) that pops out into a floating window over the Map and docks back.
// Throwaway: lives on branch prototype/notes-live-preview, never merged. Notes are in memory; nothing is saved.
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { EditorView, keymap } from '@codemirror/view'
import { ArrowLeft, ArrowRight, ExternalLink, FileText, FolderOpen, PanelLeft, PanelRight, PictureInPicture2, Pin, Presentation, X } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { DmScreenModel } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import demoMapUrl from '../../../../prototypes/demo-map.png'
import { livePreview } from './NotesLivePreviewPrototype.livePreview'
import './NotesLivePreviewPrototype.css'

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
  const [open, setOpen] = useState(true)
  const [notes, setNotes] = useState(SAMPLE)
  const [hist, setHist] = useState({ list: [SESSION], at: 0 })
  const [flash, setFlash] = useState<string | null>(null)
  // Docked/floating, the float rectangle and the docked width live here, in memory, so closing and reopening keeps them.
  const [layout, setLayout] = useState<Layout>(() => ({
    floating: false,
    width: Math.round(window.innerWidth / 2),
    float: { x: Math.round(window.innerWidth * 0.4), y: 80, w: 640, h: Math.round(window.innerHeight * 0.7) },
  }))
  useEffect(() => {
    if (!flash) return
    const t = setTimeout(() => setFlash(null), 2000)
    return () => clearTimeout(t)
  }, [flash])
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
  return (
    <>
      {open && <NotesPane page={page} layout={layout} setLayout={setLayout} tree={(onPick) => <Tree notes={notes} current={current} onPick={(p) => { go(p); onPick() }} />} />}
      {flash && <div className="proto-flash">{flash}</div>}
      <div className="proto-switcher" role="toolbar" aria-label="Prototype">
        <span>PROTOTYPE: Notes</span>
        {!open && <button onClick={() => setOpen(true)}>Open Note</button>}
        {!model?.map && <button onClick={() => void loadSample()}>Load sample Map</button>}
      </div>
    </>
  )
}

interface Layout {
  floating: boolean
  width: number
  float: { x: number; y: number; w: number; h: number }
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
    <>
      <button className="icon" disabled={!page.canBack} onClick={page.onBack} aria-label="Back" title="Back"><ArrowLeft size={16} /></button>
      <button className="icon" disabled={!page.canForward} onClick={page.onForward} aria-label="Forward" title="Forward"><ArrowRight size={16} /></button>
      <span className="proto-crumb" title={page.path}>{page.path.replace(/\.md$/, '').split('/').join(' / ')}</span>
      <button className="toggle icon" aria-pressed={pinned} disabled={!page.mapName} onClick={() => setPinned(!pinned)} aria-label="Pin to this Map" title={page.mapName ? `Pin to ${page.mapName}` : 'Open a Map to pin'}><Pin size={16} /></button>
      <button className="icon" onClick={() => page.onStub('Would send this Note to the Player Screen as a Handout')} aria-label="Show to players" title="Show to players"><Presentation size={16} /></button>
      <button className="icon" onClick={() => page.onStub('Would open this Note in Obsidian')} aria-label="Open in Obsidian" title="Open in Obsidian"><ExternalLink size={16} /></button>
      {children}
      <button className="icon" onClick={page.onClose} aria-label="Close" title="Close"><X size={16} /></button>
    </>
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

const EDGE = 32 // px from the right edge where dropping a floating window docks it

/** The Notes pane: docked wide on the right (drag the left edge), or floating over the Map (drag the bar, resize the corner).
 * The tree folds away once you click into the text or pick a Note; the tree button brings it back. */
function NotesPane({ page, layout, setLayout, tree }: { page: PageProps; layout: Layout; setLayout: (f: (l: Layout) => Layout) => void; tree: (onPick: () => void) => React.ReactNode }) {
  const [showTree, setShowTree] = useState(true)
  const [dockHint, setDockHint] = useState(false)
  const box = useRef<HTMLElement>(null)
  const { floating, float } = layout
  // CSS resize does the corner; keep the size it lands on.
  useEffect(() => {
    if (!floating || !box.current) return
    const el = box.current
    const ro = new ResizeObserver(() => setLayout((l) => ({ ...l, float: { ...l.float, w: el.offsetWidth, h: el.offsetHeight } })))
    ro.observe(el)
    return () => ro.disconnect()
  }, [floating])
  const resizeDocked = (e: ReactPointerEvent) => {
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    el.onpointermove = (m) => setLayout((l) => ({ ...l, width: Math.min(window.innerWidth - 200, Math.max(420, window.innerWidth - m.clientX)) }))
    el.onpointerup = () => (el.onpointermove = null)
  }
  const moveFloat = (e: ReactPointerEvent) => {
    if (!floating || (e.target as HTMLElement).closest('button')) return
    const el = e.currentTarget as HTMLElement
    const start = { x: e.clientX - float.x, y: e.clientY - float.y }
    el.setPointerCapture(e.pointerId)
    el.onpointermove = (m) => {
      setDockHint(m.clientX >= window.innerWidth - EDGE)
      setLayout((l) => ({ ...l, float: { ...l.float, x: m.clientX - start.x, y: Math.max(0, m.clientY - start.y) } }))
    }
    el.onpointerup = (u) => {
      el.onpointermove = null
      setDockHint(false)
      if (u.clientX >= window.innerWidth - EDGE) setLayout((l) => ({ ...l, floating: false }))
    }
  }
  const style = floating ? { left: float.x, top: float.y, width: float.w, height: float.h } : { width: layout.width }
  return (
    <>
      {dockHint && <div className="proto-dock-hint" style={{ width: layout.width }}>Drop to dock</div>}
      <aside ref={box} className={`proto-notes ${floating ? 'proto-floating' : 'proto-docked'}`} style={style}>
        {!floating && <div className="proto-grip" onPointerDown={resizeDocked} title="Drag to resize" />}
        {showTree && <div className="proto-tree-col">{tree(() => setShowTree(false))}</div>}
        <div className="proto-main" onClickCapture={(e) => (e.target as HTMLElement).closest('.proto-live') && setShowTree(false)}>
          <div className="proto-note-toolbar" onPointerDown={moveFloat}>
            <button className="toggle icon" aria-pressed={showTree} onClick={() => setShowTree(!showTree)} aria-label="Show the Notes tree" title="Notes tree"><PanelLeft size={16} /></button>
            <Toolbar page={page}>
              {floating
                ? <button className="icon" onClick={() => setLayout((l) => ({ ...l, floating: false }))} aria-label="Dock to the side" title="Dock to the side (or drag to the right edge)"><PanelRight size={16} /></button>
                : <button className="icon" onClick={() => setLayout((l) => ({ ...l, floating: true }))} aria-label="Pop out" title="Pop out over the Map"><PictureInPicture2 size={16} /></button>}
            </Toolbar>
          </div>
          <NoteBody page={page} />
        </div>
      </aside>
    </>
  )
}

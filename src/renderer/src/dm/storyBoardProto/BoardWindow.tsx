/**
 * PROTOTYPE (#297): the Story Board in the real DM View, in an Item window: three versions, and D, chosen from them; the bar at the bottom or F8 switches.
 * A Open Notes: whole Notes on a free board, read and typed in where they lie (what the questions so far decided).
 * B Names: small cards with only names; the picked one reads beside the board, with its lines to follow.
 * C Chapters: Frames are columns in story order, which keep themselves tidy; cards unfold where they are.
 * D Chosen: A, where a small card shows only its name, with B's tool column and its fading. This is what the spec describes.
 * Nothing on the board is saved. Never merged.
 */
import { ArrowsInIcon, ArrowsOutIcon, CornersOutIcon, VaultIcon, XIcon } from '@phosphor-icons/react'
import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import type { DmViewModel } from '../../../../core/types'
import { FloatingBox } from '../FloatingBox'
import { useFloatingRoom } from '../floatingRoom'
import { focusItemWindow, placeItemWindow, type ItemWindow } from '../itemWindowList'
import type { ItemWindowsState } from '../ItemWindows'
import type { NotesList } from '../useNotesList'
import { readAgain } from './files'
import { HostContext } from './shared'
import { buildTable } from './table'
import { VersionA } from './VersionA'
import { VersionB } from './VersionB'
import { VersionC } from './VersionC'
import { VersionD } from './VersionD'
import './board.css'

const VERSIONS = { A: ['Open Notes', VersionA], B: ['Names and a reader', VersionB], C: ['Chapters', VersionC], D: ['Chosen', VersionD] } as const
type Version = keyof typeof VERSIONS
const KEYS = Object.keys(VERSIONS) as Version[]
const SAVED = 'story-board-proto'
let version = (localStorage.getItem(SAVED) as Version | null) ?? 'D'
const told = new Set<() => void>()
const pick = (v: Version) => (localStorage.setItem(SAVED, (version = v)), told.forEach((t) => t()))
function useVersion() {
  const [, draw] = useReducer((n: number) => n + 1, 0)
  useEffect(() => (told.add(draw), () => void told.delete(draw)), [])
  return version
}
Object.assign(window, { pickStoryBoard: pick })

export function BoardWindow({ win, path, notes, state, onError }: { win: ItemWindow; path: string; notes: NotesList; state: ItemWindowsState; onError: (message: string) => void }) {
  const box = useRef<HTMLElement>(null)
  const fit = useRef(() => {})
  const [full, setFull] = useState(false)
  const room = useFloatingRoom(false)
  const Board = VERSIONS[useVersion()][1]
  const paths = notes.paths
  const host = useMemo(() => ({ paths: paths ?? [], openNote: (p: string, keep = false) => state.open({ path: p }, { keep }), refresh: notes.refresh, say: onError }), [paths, state.open, notes.refresh, onError])
  const all = { x: 0, y: 0, width: innerWidth, height: innerHeight }
  useEffect(() => {
    const t = setTimeout(() => fit.current(), 60)
    return () => clearTimeout(t)
  }, [full])
  return (
    <FloatingBox
      box={box}
      className={`item-window plain-bar story-board${full ? ' full' : ''}`}
      label="Story Board"
      place={full ? { x: 0, y: 0, w: all.width, h: all.height } : { ...win.at, w: win.size.width, h: win.size.height }}
      least={{ w: 420, h: 300 }}
      room={full ? all : room}
      // Full screen it stays under the Vault and the Notes opened from it.
      z={full ? 0 : win.z}
      onUsed={() => !full && state.setWindows((ws, othersZ) => focusItemWindow(ws, win.id, othersZ))}
      onPlace={({ x, y, w, h }) => !full && state.setWindows((ws) => placeItemWindow(ws, win.id, { x, y }, { width: w, height: h }))}
      onPointerEnter={readAgain}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          if (full) setFull(false)
          else void state.close(win.id)
          return
        }
        // The Map's keys do nothing from here; the Vault, Search all and the help still open.
        if (!['l', 'j', '?', 'Shift', 'Control', 'Alt', 'Meta', 'F8'].includes(e.key) && !(e.ctrlKey && e.code === 'Space')) e.stopPropagation()
      }}
      barTitle="Drag to move, double-click for full screen"
      onBarDoubleClick={() => setFull(!full)}
      bar={
        <>
          <span className="item-window-name"><span>{path.split('/').slice(-2, -1)} /</span><strong className="item-window-title">{path.split('/').pop()!.replace(/\.canvas$/, '')}</strong></span>
          <span className="floating-bar-fill" />
          <button className="icon" aria-label="Show all" title="Show all: the whole board" onClick={() => fit.current()}><CornersOutIcon size={16} /></button>
          {full && <button className="icon" aria-label="Vault" title="Vault (L)" onClick={() => state.vault.toggle('Note')}><VaultIcon size={16} /></button>}
          <button className="icon" aria-label={full ? 'Leave full screen' : 'Full screen'} title={full ? 'Leave full screen (Esc)' : 'Full screen'} onClick={() => setFull(!full)}>{full ? <ArrowsInIcon size={16} /> : <ArrowsOutIcon size={16} />}</button>
          <button className="icon" aria-label="Close" title="Close" onClick={() => void state.close(win.id)}><XIcon size={16} /></button>
        </>
      }
    >
      <HostContext.Provider value={host}>{paths && <Board fit={fit} />}</HostContext.Provider>
    </FloatingBox>
  )
}

/** Switches version, and builds the demo in an empty Project. */
export function VersionBar({ model, onBuilt }: { model: DmViewModel | null; onBuilt: () => void }) {
  const now = useVersion()
  const built = useRef(false)
  const [message, setMessage] = useState('')
  useEffect(() => {
    if (!model || model.map || built.current) return
    built.current = true
    setMessage('Building the demo…')
    void buildTable(model).then(() => (setMessage(''), onBuilt()), (e) => setMessage(String(e)))
  }, [model, onBuilt])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'F8') return
      e.preventDefault()
      pick(KEYS[(KEYS.indexOf(version) + (e.shiftKey ? KEYS.length - 1 : 1)) % KEYS.length])
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
  return (
    <div className="sb-versions" role="group" aria-label="Story Board prototype">
      {KEYS.map((v) => <button key={v} aria-pressed={v === now} onClick={() => pick(v)}>{v} {VERSIONS[v][0]}</button>)}
      <span>F8</span>
      {message && <span role="status">{message}</span>}
    </div>
  )
}

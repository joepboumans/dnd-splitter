import { CaretDownIcon, CaretUpIcon, CastleTurretIcon, DotsSixIcon, MapPinIcon, SkullIcon, SparkleIcon, StackIcon, TagIcon, XIcon, type Icon } from '@phosphor-icons/react'
import { memo, useCallback, useDeferredValue, useMemo, useRef, type DragEvent, type MouseEvent } from 'react'
import type { LibraryEntry, LibraryKind } from '../../../core/libraryRefs'
import type { LibraryView } from '../../../shared/api'
import { FloatingBox } from './FloatingBox'
import { useFloatingRoom } from './floatingRoom'
import type { VaultState } from './ItemWindows'
import { DOUBLE_CLICK_MS } from './MapView'
import { isPlaceable, type PlaceableEntry } from './noteMatch'
import { SkippedEntries } from './SkippedEntries'
import { pastDragThreshold } from './tools/context'
import { SECTION_NAMES, VAULT_BAR, VAULT_LEAST, VAULT_SECTIONS, vaultGroups, type VaultRow, type VaultSection } from './vaultSections'

const ICONS: Record<VaultSection, Icon> = { All: StackIcon, 'Stat Block': SkullIcon, Spell: SparkleIcon, 'Lair Actions': CastleTurretIcon, Condition: TagIcon }

interface RowActions {
  /** A click opens the item in the Reading window; a double click or Ctrl+click in one that is kept open. */
  onOpen: (entry: LibraryEntry, how: { keep: boolean }) => void
  /** Starts placing it, as Place in the Library drawer does. */
  onPlace: (entry: PlaceableEntry) => void
  /** The Stat Block (its id) whose row the DM drags, or null once that ends. */
  onDrag: (statBlockId: string | null) => void
}

/** A dragged row carries its Stat Block's id as this, so nothing but the Map takes it (a Note's row carries text). */
const DRAG_TYPE = 'application/x-dnd-splitter-stat-block'

/**
 * The Vault (GLOSSARY, #396): a narrow window over the Map that lists what the DM keeps, a section for each kind. It moves
 * by its header, resizes by its corner, folds to its title bar (#400), and is stacked with the Item windows its rows open.
 */
export function Vault({ vault, entries, library, onPlace, onDrag }: {
  vault: VaultState
  /** Every item of the Library. */
  entries: readonly LibraryEntry[]
  /** Those entries' Library: what of it can't be read. Null until it was read. */
  library: LibraryView | null
} & Omit<RowActions, 'onOpen'>) {
  const { folded, openItem } = vault
  const place = vault.box!
  const onOpen = useCallback<RowActions['onOpen']>((entry, how) => openItem({ kind: entry.kind, id: entry.id }, how), [openItem])
  const Caret = folded ? CaretDownIcon : CaretUpIcon
  const box = useRef<HTMLElement>(null)
  // The section's button answers at once, and its rows, maybe hundreds, follow without holding up a frame.
  const listed = useDeferredValue(vault.section)
  // It first opens where the Library drawer does: beside whatever is open there, or it would hide that.
  const beside = useFloatingRoom(true)
  // Folded it goes no lower than the whole Vault can at its smallest: its bar would get under the Hotbar and the Send box.
  const room = folded ? { ...beside, height: beside.height - (VAULT_LEAST.h - VAULT_BAR) } : beside
  return (
    <FloatingBox
      box={box}
      className={`vault${folded ? ' folded' : ''}`}
      label="Vault"
      place={folded ? { ...place, h: VAULT_BAR } : place}
      least={folded ? { ...VAULT_LEAST, h: VAULT_BAR } : VAULT_LEAST}
      room={room}
      z={vault.z}
      onUsed={vault.toFront}
      onPlace={(box) => vault.change({ box: folded ? { ...box, h: place.h } : box })}
      barTitle="Drag to move"
      bar={
        <>
          <DotsSixIcon size={16} className="muted" />
          <strong className="vault-title">Vault</strong>
          <button
            className="icon"
            aria-label={folded ? 'Unfold the Vault' : 'Fold the Vault'}
            aria-expanded={!folded}
            title={folded ? 'Unfold the Vault (L)' : 'Fold the Vault to this bar'}
            onClick={() => vault.change({ folded: !folded })}
          >
            <Caret size={16} />
          </button>
          <button className="icon" aria-label="Close Vault" title="Close the Vault (L)" onClick={() => vault.change({ open: false })}>
            <XIcon size={16} />
          </button>
        </>
      }
    >
      <div className="vault-sections" role="group" aria-label="Sections">
        {VAULT_SECTIONS.map((section) => {
          const Icon = ICONS[section]
          const name = SECTION_NAMES[section]
          return (
            <button key={section} className={`icon${section === vault.section ? ' active' : ''}`} aria-label={name} aria-pressed={section === vault.section} title={name} onClick={() => vault.change({ section })}>
              <Icon size={18} />
            </button>
          )
        })}
      </div>
      {library?.error && <p className="small error vault-error">{library.error}</p>}
      <Rows key={listed} entries={entries} library={library} section={listed} onOpen={onOpen} onPlace={onPlace} onDrag={onDrag} />
    </FloatingBox>
  )
}

/** The entries of a kind that could not be read. A Custom Condition that can't be is not reported anywhere. */
function Skipped({ kind, library }: { kind: LibraryKind; library: LibraryView }) {
  switch (kind) {
    case 'Stat Block':
      return <SkippedEntries errors={library.entryErrors} one="Stat Block" />
    case 'Spell':
      return <SkippedEntries errors={library.spellErrors} one="Spell" />
    case 'Lair Actions':
      return <SkippedEntries errors={library.lairActionErrors} one="Lair Actions" many="Lair Actions" />
    case 'Condition':
      return null
  }
}

/** The rows of a section, each kind under its heading. Apart from the window, so moving that never draws hundreds of them again. */
const Rows = memo(function Rows({ entries, library, section, ...actions }: { entries: readonly LibraryEntry[]; library: LibraryView | null; section: VaultSection } & RowActions) {
  const groups = useMemo(() => vaultGroups(entries, section), [entries, section])
  return (
    <div className="vault-rows">
      {groups.map(({ kind, rows }) => (
        <section key={kind} aria-label={SECTION_NAMES[kind]}>
          <h3>
            {SECTION_NAMES[kind]} <span>{rows.length}</span>
          </h3>
          {library && <Skipped kind={kind} library={library} />}
          {rows.length === 0 && library && !library.error && <p className="muted small">None yet. Make or import some in the Library.</p>}
          <ul className="list vault-list">
            {rows.map((row) => (
              <Row key={row.entry.id} row={row} {...actions} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
})

/**
 * The second click of a double click on a row, taken wherever it lands: at the first the Vault may have folded, or the item's window
 * opened over the row, and what is there now must not get it. Until the pointer moves or it is too late.
 */
function awaitSecondClick(e: MouseEvent, onSecond: () => void) {
  const from = { x: e.clientX, y: e.clientY }
  const over = new AbortController()
  const stop = () => over.abort()
  const timer = setTimeout(stop, DOUBLE_CLICK_MS)
  const listen = <K extends keyof WindowEventMap>(type: K, on: (e: WindowEventMap[K]) => void) => window.addEventListener(type, on, { signal: over.signal, capture: true })
  let pressed = false
  listen('pointermove', (m) => !pressed && pastDragThreshold(from, { x: m.clientX, y: m.clientY }) && stop())
  listen('pointerdown', (d) => {
    if (d.button !== 0) return stop()
    pressed = true
    clearTimeout(timer)
  })
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick'] as const)
    listen(type, (taken) => {
      if (!pressed) return
      taken.preventDefault()
      taken.stopPropagation()
    })
  // The click and the double click follow at once.
  listen('pointerup', () => pressed && (onSecond(), setTimeout(stop)))
  listen('pointercancel', stop)
}

function Row({ row: { entry, title, about, builtIn }, onOpen, onPlace, onDrag }: { row: VaultRow } & RowActions) {
  const Icon = ICONS[entry.kind]
  const drags = entry.kind === 'Stat Block'
  const startDrag = (e: DragEvent) => {
    e.dataTransfer.setData(DRAG_TYPE, entry.id)
    e.dataTransfer.effectAllowed = 'copy'
    // Fading the Vault at once would end the drag: clicks then go through the row being dragged.
    setTimeout(() => onDrag(entry.id))
  }
  return (
    <li draggable={drags} onDragStart={drags ? startDrag : undefined} onDragEnd={drags ? () => onDrag(null) : undefined}>
      <Icon size={14} className="muted" aria-hidden />
      <button
        className="vault-row"
        aria-label={`Open ${title}`}
        title={`${title}\n${about}\nClick to open it, double-click or Ctrl+click to keep it open${drags ? '. Drag it onto the Map to place one Token' : ''}`}
        onClick={(e) => {
          const keep = e.ctrlKey || e.metaKey
          if (!keep && e.detail > 0) awaitSecondClick(e, () => onOpen(entry, { keep: true }))
          onOpen(entry, { keep })
        }}
      >
        <span className="name">{title}</span>
        {builtIn && <span className="built-in">Built-in</span>}
        <span className="about muted small">{about}</span>
      </button>
      {isPlaceable(entry) && (
        <button
          className="icon small"
          aria-label={`Place ${title}`}
          title={`Place ${title}\nThen click the Map${drags ? ': each click places a Token (Shift: Off-Grid). Esc stops.' : '. Esc cancels.'}`}
          onClick={() => onPlace(entry)}
        >
          <MapPinIcon size={14} />
        </button>
      )}
    </li>
  )
}

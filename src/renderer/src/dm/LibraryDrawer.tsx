import { ArrowsClockwiseIcon, CopyIcon, FolderOpenIcon, MapPinIcon, PencilSimpleIcon, PlusIcon, WarningIcon, XIcon } from '@phosphor-icons/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { activeFilterCount, filterStatBlocks, searchStatBlocks, type LibraryFilters, type Spell } from '../../../core/library'
import type { SpellFilters } from '../../../core/spells'
import type { DmViewModel } from '../../../core/types'
import type { Dispatch, LibraryResponse, LibraryStatBlockView, LibraryView } from '../../../shared/api'
import { api } from '../api'
import { ConfirmDeleteButton } from './ConfirmDeleteButton'
import { LibraryConditionsTab } from './LibraryConditionsTab'
import { LibraryLairActionsTab } from './LibraryLairActionsTab'
import { LibrarySpellsTab } from './LibrarySpellsTab'
import { LibraryTexturesTab } from './LibraryTexturesTab'
import { StatBlockEditor } from './StatBlockEditor'
import { FeatureTemplatesSection } from './FeatureTemplates'
import { LibraryFiltersPanel } from './LibraryFiltersPanel'
import { LibraryTransfer } from './LibraryTransfer'
import { SIZE_NAMES, StatBlockView } from './StatBlockView'
import { prepareTokenImage } from './tokenImage'
import { IconTick } from './IconTick'

const folderName = (folder: string) => folder.split(/[\\/]/).filter(Boolean).pop() ?? folder

/** The Library drawer's tabs (ADR-0031); it reopens on the last one used until the app restarts. */
export type LibraryTab = 'statBlocks' | 'spells' | 'lairActions' | 'conditions' | 'textures'
const TABS: { tab: LibraryTab; label: string }[] = [
  { tab: 'statBlocks', label: 'Stat Blocks' },
  { tab: 'spells', label: 'Spells' },
  { tab: 'lairActions', label: 'Lair Actions' },
  { tab: 'conditions', label: 'Conditions' },
  { tab: 'textures', label: 'Textures' },
]

/**
 * The Library (ADR-0011) in a drawer on the right of the DM View, over the right panel (ADR-0015), so placed Tokens
 * show up in the Combat Tracker as they land, with Reload and the choice of folder. Its tabs (ADR-0031): the Stat
 * Blocks, where Place starts placing Tokens of one on the Map; every Spell, where Place starts placing one; the Lair
 * Actions, which Add to Lair copies into the Project; the Conditions, with their Condition Icons (ADR-0032); and the
 * damage types' Marker Textures (#286).
 */
export function LibraryDrawer({
  onClose,
  tab,
  onTabChange,
  filters,
  onFiltersChange,
  spellFilters,
  onSpellFiltersChange,
  recentSpells,
  casterName,
  onPlaceSpell,
  dispatch,
  fiveEIcons,
  damageTypeTextures,
  onPlace,
  onLibraryChange,
  onDirtyChange,
  placingId,
  width,
  reveal,
  shared,
}: {
  onClose: () => void
  tab: LibraryTab
  onTabChange: (tab: LibraryTab) => void
  /** The Spells filters, held by the DM View like the Library filters (ADR-0031). */
  spellFilters: SpellFilters
  onSpellFiltersChange: (filters: SpellFilters) => void
  recentSpells: readonly string[]
  /** Who a Spell placed now is cast from; null when it follows the mouse. */
  casterName: string | null
  onPlaceSpell: (spell: Spell) => void
  dispatch: Dispatch
  fiveEIcons: DmViewModel['fiveEIcons']
  damageTypeTextures: DmViewModel['markerTextures']['damageTypes']
  /** The Library filters, held by the DM View so they survive closing the drawer (ADR-0023). */
  filters: LibraryFilters
  onFiltersChange: (filters: LibraryFilters) => void
  /** Each Library the drawer loads or changes, so Spells added, edited or deleted here are searched at once (ADR-0022). */
  onLibraryChange: (library: LibraryView) => void
  /** Whether the editor open in the drawer has unsaved edits, which closing the drawer would lose. */
  onDirtyChange: (dirty: boolean) => void
  onPlace: (statBlock: LibraryStatBlockView) => void
  placingId: string | null
  /** How wide the DM dragged the drawer (ADR-0014). */
  width: number
  /** An item a Library reference opened (#327), shown on its tab; a new object each time. */
  reveal?: { kind: string; id: string; name: string } | null
  /** The Library as last changed anywhere, such as in a Note window (#337), shown at once. */
  shared?: LibraryView | null
}) {
  const [library, setLibrary] = useState<LibraryView | null>(null)
  useEffect(() => void (shared && setLibrary(shared)), [shared])
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  useEffect(() => {
    if (reveal?.kind !== 'Stat Block') return
    setQuery('')
    setSelectedId(reveal.id)
  }, [reveal])
  /** The Stat Blocks ticked for export, or null when the DM is not choosing. */
  const [chosen, setChosen] = useState<Set<string> | null>(null)
  /** Token Images that could not be prepared since the last Reload, and why. */
  const [imageFailures, setImageFailures] = useState<Record<string, string>>({})
  /** The Stat Block being edited, 'new' while creating one, or null. */
  const [editing, setEditing] = useState<string | null>(null)
  /** Bumped on every Reload, so an older Reload's image preparing stops. */
  const loadRound = useRef(0)
  useEffect(() => {
    if (library) onLibraryChange(library)
  }, [library, onLibraryChange])

  const prepareImages = useCallback(async (view: LibraryView, round: number) => {
    for (const statBlock of view.statBlocks.filter((s) => s.imageState === 'pending')) {
      if (loadRound.current !== round) return
      try {
        const source = await api.libraryImageSource(statBlock.id)
        if (!source.ok) throw new Error(source.error)
        const stored = await api.storeLibraryImage(statBlock.id, await prepareTokenImage(source.bytes))
        if (!stored.ok) throw new Error(stored.error)
        if (loadRound.current === round) setLibrary(stored.library)
      } catch (failure) {
        if (loadRound.current === round) setImageFailures((f) => ({ ...f, [statBlock.id]: (failure as Error).message }))
      }
    }
  }, [])

  const show = useCallback(
    (response: LibraryResponse) => {
      if (!response.ok) {
        setError(response.error)
        return
      }
      const round = ++loadRound.current
      setError(null)
      setImageFailures({})
      setLibrary(response.library)
      void prepareImages(response.library, round)
    },
    [prepareImages],
  )

  const reload = useCallback(() => api.loadLibrary().then(show), [show])
  useEffect(() => {
    void reload()
  }, [reload])

  const statBlocks = library ? filterStatBlocks(searchStatBlocks(library.statBlocks, query), filters) : []
  const filtered = query.trim() !== '' || activeFilterCount(filters) > 0
  const selected = library?.statBlocks.find((s) => s.id === selectedId) ?? null

  /** Shows the Library after a change and selects the Stat Block it made or changed. */
  const afterEdit = (changed: LibraryView, id: string | null) => {
    setEditing(null)
    setSelectedId(id)
    show({ ok: true, library: changed })
  }

  const duplicate = async (id: string) => {
    const response = await api.library({ type: 'duplicateStatBlock', statBlockId: id })
    if (response.ok) afterEdit(response.library, response.id)
    else setError(response.error)
  }

  const remove = async (id: string) => {
    const response = await api.library({ type: 'deleteStatBlock', statBlockId: id })
    if (response.ok) afterEdit(response.library, null)
    else setError(response.error)
  }

  if (library && !library.error && editing) {
    const statBlock = editing !== 'new' ? (library.statBlocks.find((s) => s.id === editing) ?? null) : null
    return (
      <aside className="library-drawer" tabIndex={-1} aria-label="Library" style={{ width }}>
        <header className="panel-title">
          <h2>Library</h2>
          <button className="icon small" onClick={onClose} title="Close the Library (L)" aria-label="Close Library">
            <XIcon size={14} />
          </button>
        </header>
        <div className="library-body">
          <StatBlockEditor
            key={editing}
            statBlock={statBlock}
            library={library}
            onLibraryChange={(changed) => show({ ok: true, library: changed })}
            onSaved={afterEdit}
            onCancel={() => setEditing(null)}
            onDirtyChange={onDirtyChange}
          />
        </div>
      </aside>
    )
  }

  return (
    <aside className="library-drawer" tabIndex={-1} aria-label="Library" style={{ width }}>
      <header className="panel-title">
        <h2>{`Library${library ? ` (${library.statBlocks.length})` : ''}`}</h2>
        <button className="icon small" onClick={onClose} title="Close the Library (L)" aria-label="Close Library">
          <XIcon size={14} />
        </button>
      </header>
      <div className="library-body">
        <div className="row">
          <span className="muted small library-folder" title={library?.folder}>
            {library ? folderName(library.folder) : 'Loading…'}
          </span>
          {library && !library.error && tab === 'statBlocks' && (
            <button className="icon" aria-label="New Stat Block" onClick={() => setEditing('new')} title="New Stat Block">
              <PlusIcon size={16} />
            </button>
          )}
          <button className="icon" aria-label="Reload Library" onClick={() => void reload()} title={`Reload\nRead library.json again after editing it`}>
            <ArrowsClockwiseIcon size={16} />
          </button>
          <button
            className="icon"
            aria-label="Choose Library folder"
            onClick={() => void api.chooseLibraryFolder().then(show)}
            title="Choose another Library folder"
          >
            <FolderOpenIcon size={16} />
          </button>
        </div>
        {error && <p className="small error">{error}</p>}
        {library?.error && <p className="small error">{library.error}</p>}
        {library && !library.error && (
          <div className="segmented library-tabs" role="tablist" aria-label="Library tabs">
            {TABS.map((t) => (
              <button key={t.tab} role="tab" aria-selected={t.tab === tab} className={t.tab === tab ? 'active' : ''} onClick={() => onTabChange(t.tab)}>
                {t.label}
              </button>
            ))}
          </div>
        )}
        {library && !library.error && tab === 'spells' && (
          <LibrarySpellsTab
            library={library}
            filters={spellFilters}
            onFiltersChange={onSpellFiltersChange}
            recentSpells={recentSpells}
            casterName={casterName}
            onPlace={onPlaceSpell}
            onChanged={(changed) => show({ ok: true, library: changed })}
            onError={setError}
            onDirtyChange={onDirtyChange}
            reveal={reveal?.kind === 'Spell' ? reveal : null}
          />
        )}
        {library && !library.error && tab === 'lairActions' && (
          <LibraryLairActionsTab library={library} reveal={reveal?.kind === 'Lair Actions' ? reveal : null} dispatch={dispatch} onDirtyChange={onDirtyChange} onChanged={(changed) => show({ ok: true, library: changed })} onError={setError} />
        )}
        {library && !library.error && tab === 'conditions' && (
          <LibraryConditionsTab library={library} reveal={reveal?.kind === 'Condition' ? reveal : null} fiveEIcons={fiveEIcons} onChanged={(changed) => show({ ok: true, library: changed })} onError={setError} />
        )}
        {library && !library.error && tab === 'textures' && <LibraryTexturesTab textures={damageTypeTextures} keptUploads={library.keptUploads} onDirtyChange={onDirtyChange} onChanged={(changed) => show({ ok: true, library: changed })} onError={setError} />}
        {library && !library.error && tab === 'statBlocks' && (
          <>
            <input type="search" placeholder="Search by name or type" aria-label="Search the Library" value={query} onChange={(e) => setQuery(e.target.value)} />
            <LibraryFiltersPanel statBlocks={library.statBlocks} filters={filters} onChange={onFiltersChange} />
            {library.statBlocks.length === 0 && <p className="muted small">No Stat Blocks yet. Make one with +, import some, or add them to library.json in this folder and Reload.</p>}
            {filtered && library.statBlocks.length > 0 && (
              <p className="muted small">{`${statBlocks.length} of ${library.statBlocks.length}`}</p>
            )}
            <ul className="list library-list">
              {statBlocks.map((statBlock) => {
                const warning = imageWarning(statBlock, imageFailures[statBlock.id])
                const picked = !!chosen?.has(statBlock.id)
                return (
                  <li key={statBlock.id} className={statBlock.id === selectedId ? 'selected' : picked ? 'picked' : undefined}>
                    <button
                      className={`icon small${statBlock.id === placingId ? ' active' : ''}`}
                      aria-label={`Place ${statBlock.name}`}
                      aria-pressed={statBlock.id === placingId}
                      onClick={() => onPlace(statBlock)}
                      title={`Place ${statBlock.name}\nThen click the Map: each click places a Token (Shift: Off-Grid). Esc stops.`}
                    >
                      <MapPinIcon size={14} />
                    </button>
                    {chosen && (
                      <button
                        className="toggle icon small"
                        aria-label={`Export ${statBlock.name}`}
                        aria-pressed={picked}
                        onClick={() => {
                          const next = new Set(chosen)
                          if (!next.delete(statBlock.id)) next.add(statBlock.id)
                          setChosen(next)
                        }}
                      >
                        <IconTick ticked={picked} />
                      </button>
                    )}
                    <span className="token-swatch" style={{ background: statBlock.colour ?? 'var(--muted)' }} />
                    <span className="name" onClick={() => setSelectedId(statBlock.id === selectedId ? null : statBlock.id)} title="Click to see the Stat Block">
                      {statBlock.name}
                    </span>
                    {warning && (
                      <span className="error" title={warning} aria-label={warning}>
                        <WarningIcon size={14} />
                      </span>
                    )}
                    <span className="muted small stats">
                      {SIZE_NAMES[statBlock.size]} · AC {statBlock.ac} · HP {statBlock.hp}
                    </span>
                  </li>
                )
              })}
            </ul>
            <LibraryTransfer onImported={(view) => show({ ok: true, library: view })} chosen={chosen} onChoose={setChosen} shownIds={statBlocks.map((s) => s.id)} />
            <FeatureTemplatesSection library={library} onDirtyChange={onDirtyChange} onChanged={(changed) => show({ ok: true, library: changed })} />
          </>
        )}
        {library && tab === 'statBlocks' && library.entryErrors.length > 0 && (
          <details className="small">
            <summary className="error">
              {library.entryErrors.length} entr{library.entryErrors.length === 1 ? 'y' : 'ies'} skipped
            </summary>
            <ul className="list compact">
              {library.entryErrors.map((e) => (
                <li key={e.index}>
                  <span>{e.label}</span>
                  <span className="muted">{e.message}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
        {selected && tab === 'statBlocks' && (
          <StatBlockDetails
            statBlock={selected}
            warning={imageWarning(selected, imageFailures[selected.id])}
            onEdit={() => setEditing(selected.id)}
            onDuplicate={() => void duplicate(selected.id)}
            onDelete={() => void remove(selected.id)}
          />
        )}
      </div>
    </aside>
  )
}

function imageWarning(statBlock: LibraryStatBlockView, failure: string | undefined): string | null {
  if (failure) return `Token Image not ready: ${failure}. Reload tries again.`
  if (statBlock.imageState === 'missing') return `Token Image ${statBlock.image} is not in the Library folder`
  return null
}

/** A Stat Block's card with Edit (and Duplicate and Delete in the drawer); a Note window (#337) shows it too. */
export function StatBlockDetails({
  statBlock,
  warning,
  onEdit,
  onDuplicate,
  onDelete,
}: {
  statBlock: LibraryStatBlockView
  warning: string | null
  onEdit: () => void
  onDuplicate?: () => void
  onDelete?: () => void
}) {
  const imageUrl = useTokenImageUrl(statBlock)
  return (
    <div className="library-details">
      <div className="row">
        <button onClick={onEdit} aria-label={`Edit ${statBlock.name}`} title="Edit this Stat Block">
          <PencilSimpleIcon size={14} /> Edit
        </button>
        {onDuplicate && (
          <button onClick={onDuplicate} aria-label={`Duplicate ${statBlock.name}`} title="Add a copy to make a variant">
            <CopyIcon size={14} /> Duplicate
          </button>
        )}
        {onDelete && <ConfirmDeleteButton key={statBlock.id} name={statBlock.name} title="Remove it from the Library; Tokens already placed keep their own copy" onDelete={onDelete} />}
      </div>
      <StatBlockView statBlock={statBlock} imageUrl={imageUrl} />
      {warning && <p className="small error">{warning}</p>}
    </div>
  )
}

/** An object URL for a ready Token Image, released when it changes or the details close. */
function useTokenImageUrl(statBlock: LibraryStatBlockView): string | null {
  const [url, setUrl] = useState<string | null>(null)
  const ready = statBlock.imageState === 'ready'
  useEffect(() => {
    if (!ready) return
    let objectUrl: string | null = null
    let cancelled = false
    void api.libraryImage(statBlock.id).then((response) => {
      if (cancelled || !response.ok) return
      objectUrl = URL.createObjectURL(new Blob([response.bytes as BlobPart], { type: 'image/webp' }))
      setUrl(objectUrl)
    })
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
      setUrl(null)
    }
  }, [statBlock.id, statBlock.image, ready])
  return url
}

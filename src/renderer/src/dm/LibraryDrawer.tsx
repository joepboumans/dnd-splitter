import { AlertTriangle, Copy, FolderOpen, MapPin, Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { damageColour } from '../../../core/areaEffects'
import { activeFilterCount, filterStatBlocks, searchStatBlocks, type LibraryFilters, type Spell } from '../../../core/library'
import { searchSpells, spellTitle } from '../../../core/spells'
import type { LibraryResponse, LibraryStatBlockView, LibraryView } from '../../../shared/api'
import { api } from '../api'
import { SpellEditor } from './SpellEditor'
import { spellSummary } from './spellSearch'
import { StatBlockEditor } from './StatBlockEditor'
import { FeatureTemplatesSection } from './FeatureTemplates'
import { LibraryFiltersPanel } from './LibraryFiltersPanel'
import { LibraryTransfer } from './LibraryTransfer'
import { SIZE_NAMES, StatBlockView } from './StatBlockView'
import { prepareTokenImage } from './tokenImage'

const folderName = (folder: string) => folder.split(/[\\/]/).filter(Boolean).pop() ?? folder

/**
 * The Library (ADR-0011) in a drawer on the right of the DM Screen, over the right panel (ADR-0015), so placed Tokens
 * show up in the Combat Tracker as they land: its Stat Blocks, searchable, with Reload and the
 * choice of folder. Place starts placing Tokens of a Stat Block on the Map.
 */
export function LibraryDrawer({
  onClose,
  filters,
  onFiltersChange,
  onPlace,
  onLibraryChange,
  placingId,
  width,
}: {
  onClose: () => void
  /** The Library filters, held by the DM Screen so they survive closing the drawer (ADR-0023). */
  filters: LibraryFilters
  onFiltersChange: (filters: LibraryFilters) => void
  /** Each Library the drawer loads or changes, so Spells added, edited or deleted here are searched at once (ADR-0022). */
  onLibraryChange: (library: LibraryView) => void
  onPlace: (statBlock: LibraryStatBlockView) => void
  placingId: string | null
  /** How wide the DM dragged the drawer (ADR-0014). */
  width: number
}) {
  const [library, setLibrary] = useState<LibraryView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  /** The Stat Blocks ticked for export, or null when the DM is not choosing. */
  const [chosen, setChosen] = useState<Set<string> | null>(null)
  /** Token Images that could not be prepared since the last Reload, and why. */
  const [imageFailures, setImageFailures] = useState<Record<string, string>>({})
  /** The Stat Block being edited, 'new' while creating one, or null. */
  const [editing, setEditing] = useState<string | null>(null)
  /** The Spell being edited, 'new' while creating one, or null (ADR-0022). */
  const [editingSpell, setEditingSpell] = useState<string | null>(null)
  const [selectedSpellId, setSelectedSpellId] = useState<string | null>(null)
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
  const spells = library ? searchSpells(library.spells, query) : []
  const selectedSpell = library?.spells.find((s) => s.id === selectedSpellId) ?? null

  /** Shows the Library after a change and selects the Stat Block it made or changed. */
  const afterEdit = (changed: LibraryView, id: string | null) => {
    setEditing(null)
    setSelectedId(id)
    show({ ok: true, library: changed })
  }

  const duplicate = async (id: string) => {
    const response = await api.duplicateStatBlock(id)
    if (response.ok) afterEdit(response.library, response.id)
    else setError(response.error)
  }

  const remove = async (id: string) => {
    const response = await api.deleteStatBlock(id)
    if (response.ok) afterEdit(response.library, null)
    else setError(response.error)
  }

  /** Shows the Library after a Spell change and selects the Spell it made or changed. */
  const afterSpellEdit = (changed: LibraryView, id: string | null) => {
    setEditingSpell(null)
    setSelectedSpellId(id)
    show({ ok: true, library: changed })
  }

  const removeSpell = async (id: string) => {
    const response = await api.deleteSpell(id)
    if (response.ok) afterSpellEdit(response.library, null)
    else setError(response.error)
  }

  if (library && !library.error && (editing || editingSpell)) {
    const statBlock = editing && editing !== 'new' ? (library.statBlocks.find((s) => s.id === editing) ?? null) : null
    const spell = editingSpell && editingSpell !== 'new' ? (library.spells.find((s) => s.id === editingSpell) ?? null) : null
    return (
      <aside className="library-drawer" aria-label="Library" style={{ width }}>
        <header className="panel-title">
          <h2>Library</h2>
          <button className="small" onClick={onClose} title="Close the Library (L)" aria-label="Close Library">
            <X size={14} />
          </button>
        </header>
        <div className="library-body">
          {editing ? (
            <StatBlockEditor
              key={editing}
              statBlock={statBlock}
              library={library}
              onLibraryChange={(changed) => show({ ok: true, library: changed })}
              onSaved={afterEdit}
              onCancel={() => setEditing(null)}
            />
          ) : (
            <SpellEditor key={editingSpell} spell={spell} onSaved={afterSpellEdit} onCancel={() => setEditingSpell(null)} />
          )}
        </div>
      </aside>
    )
  }

  return (
    <aside className="library-drawer" aria-label="Library" style={{ width }}>
      <header className="panel-title">
        <h2>{`Library${library ? ` (${library.statBlocks.length})` : ''}`}</h2>
        <button className="small" onClick={onClose} title="Close the Library (L)" aria-label="Close Library">
          <X size={14} />
        </button>
      </header>
      <div className="library-body">
        <div className="row">
          <span className="muted small library-folder" title={library?.folder}>
            {library ? folderName(library.folder) : 'Loading…'}
          </span>
          {library && !library.error && (
            <button className="icon" aria-label="New Stat Block" onClick={() => setEditing('new')} title="New Stat Block">
              <Plus size={16} />
            </button>
          )}
          <button className="icon" aria-label="Reload Library" onClick={() => void reload()} title={`Reload\nRead library.json again after editing it`}>
            <RefreshCw size={16} />
          </button>
          <button
            className="icon"
            aria-label="Choose Library folder"
            onClick={() => void api.chooseLibraryFolder().then(show)}
            title="Choose another Library folder"
          >
            <FolderOpen size={16} />
          </button>
        </div>
        {error && <p className="small error">{error}</p>}
        {library?.error && <p className="small error">{library.error}</p>}
        {library && !library.error && (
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
                return (
                  <li key={statBlock.id} className={statBlock.id === selectedId ? 'selected' : undefined}>
                    <button
                      className={`icon small${statBlock.id === placingId ? ' active' : ''}`}
                      aria-label={`Place ${statBlock.name}`}
                      aria-pressed={statBlock.id === placingId}
                      onClick={() => onPlace(statBlock)}
                      title={`Place ${statBlock.name}\nThen click the Map: each click places a Token (Shift: Off-Grid). Esc stops.`}
                    >
                      <MapPin size={14} />
                    </button>
                    {chosen && (
                      <input
                        type="checkbox"
                        aria-label={`Export ${statBlock.name}`}
                        checked={chosen.has(statBlock.id)}
                        onChange={(e) => {
                          const next = new Set(chosen)
                          if (e.target.checked) next.add(statBlock.id)
                          else next.delete(statBlock.id)
                          setChosen(next)
                        }}
                      />
                    )}
                    <span className="token-swatch" style={{ background: statBlock.colour ?? 'var(--muted)' }} />
                    <span className="name" onClick={() => setSelectedId(statBlock.id === selectedId ? null : statBlock.id)} title="Click to see the Stat Block">
                      {statBlock.name}
                    </span>
                    {warning && (
                      <span className="error" title={warning} aria-label={warning}>
                        <AlertTriangle size={14} />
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
            <section className="library-spells" aria-label="Spells">
              <div className="row">
                <h3>{`Spells (${library.spells.length})`}</h3>
                <button className="icon" aria-label="New Spell" onClick={() => setEditingSpell('new')} title="New Spell">
                  <Plus size={16} />
                </button>
              </div>
              {library.spells.length === 0 && <p className="muted small">No Spells of your own yet. Make one with + to find it in the Spell search.</p>}
              <ul className="list library-spell-list">
                {spells.map((spell) => (
                  <li key={spell.id} className={spell.id === selectedSpellId ? 'selected' : undefined}>
                    <span className="token-swatch" style={{ background: damageColour(spell.damageType) }} />
                    <span className="name" onClick={() => setSelectedSpellId(spell.id === selectedSpellId ? null : spell.id)} title="Click to see the Spell">
                      {spellTitle(spell, library.spells)}
                    </span>
                    <span className="muted small">{spellSummary(spell)}</span>
                  </li>
                ))}
              </ul>
            </section>
            <FeatureTemplatesSection library={library} onChanged={(changed) => show({ ok: true, library: changed })} />
          </>
        )}
        {library && library.entryErrors.length > 0 && (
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
        {library && library.spellErrors.length > 0 && (
          <details className="small">
            <summary className="error">
              {library.spellErrors.length} Spell{library.spellErrors.length === 1 ? '' : 's'} skipped
            </summary>
            <ul className="list compact">
              {library.spellErrors.map((e) => (
                <li key={e.index}>
                  <span>{e.label}</span>
                  <span className="muted">{e.message}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
        {selectedSpell && (
          <SpellDetails spell={selectedSpell} onEdit={() => setEditingSpell(selectedSpell.id)} onDelete={() => void removeSpell(selectedSpell.id)} />
        )}
        {selected && (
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

function SpellDetails({ spell, onEdit, onDelete }: { spell: Spell; onEdit: () => void; onDelete: () => void }) {
  const [confirmDelete, setConfirmDelete] = useState(false)
  useEffect(() => setConfirmDelete(false), [spell.id])
  return (
    <div className="library-details" aria-label={`${spell.name} Spell`}>
      <div className="row">
        <button onClick={onEdit} aria-label={`Edit ${spell.name}`} title="Edit this Spell">
          <Pencil size={14} /> Edit
        </button>
        {confirmDelete ? (
          <>
            <button className="danger" onClick={onDelete}>
              Delete {spell.name}
            </button>
            <button onClick={() => setConfirmDelete(false)}>Keep</button>
          </>
        ) : (
          <button
            className="danger icon"
            onClick={() => setConfirmDelete(true)}
            aria-label={`Delete ${spell.name}`}
            title="Remove it from the Library; Effect Markers already placed keep their own copy"
          >
            <Trash2 size={14} />
          </button>
        )}
      </div>
      <h3>{spell.name}</h3>
      {spell.source && <p className="muted small">{spell.source}</p>}
      <p className="small">
        {spellSummary(spell)}
        {spell.duration ? ` · ${spell.duration}` : ''}
        {spell.concentration ? ' · Concentration' : ''}
      </p>
      {spell.text && <p className="small spell-text">{spell.text}</p>}
    </div>
  )
}

function imageWarning(statBlock: LibraryStatBlockView, failure: string | undefined): string | null {
  if (failure) return `Token Image not ready: ${failure}. Reload tries again.`
  if (statBlock.imageState === 'missing') return `Token Image ${statBlock.image} is not in the Library folder`
  return null
}

function StatBlockDetails({
  statBlock,
  warning,
  onEdit,
  onDuplicate,
  onDelete,
}: {
  statBlock: LibraryStatBlockView
  warning: string | null
  onEdit: () => void
  onDuplicate: () => void
  onDelete: () => void
}) {
  const imageUrl = useTokenImageUrl(statBlock)
  const [confirmDelete, setConfirmDelete] = useState(false)
  useEffect(() => setConfirmDelete(false), [statBlock.id])
  return (
    <div className="library-details">
      <div className="row">
        <button onClick={onEdit} aria-label={`Edit ${statBlock.name}`} title="Edit this Stat Block">
          <Pencil size={14} /> Edit
        </button>
        <button onClick={onDuplicate} aria-label={`Duplicate ${statBlock.name}`} title="Add a copy to make a variant">
          <Copy size={14} /> Duplicate
        </button>
        {confirmDelete ? (
          <>
            <button className="danger" onClick={onDelete}>
              Delete {statBlock.name}
            </button>
            <button onClick={() => setConfirmDelete(false)}>Keep</button>
          </>
        ) : (
          <button
            className="danger icon"
            onClick={() => setConfirmDelete(true)}
            aria-label={`Delete ${statBlock.name}`}
            title="Remove it from the Library; Tokens already placed keep their own copy"
          >
            <Trash2 size={14} />
          </button>
        )}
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

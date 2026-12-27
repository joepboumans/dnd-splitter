import { useMemo, useRef, useState, type ReactNode } from 'react'
import { spellCatalogue, type DamageType } from '../../../core/areaEffects'
import type { FiveECondition } from '../../../core/conditions'
import { capitalise } from '../../../core/library'
import { libraryEntries } from '../../../core/libraryRefs'
import type { LibraryCommand, LibraryResponse, LibraryView } from '../../../shared/api'
import { api } from '../api'
import { ConditionDetails, ConditionEditor } from './ConditionCard'
import { FeatureTemplateDetails, FeatureTemplateEditor } from './FeatureTemplateCard'
import { closeDeletedItem, newItemName, showSavedItem, unsavedItem, type ItemWindow, type LibraryItem } from './itemWindowList'
import type { ItemWindowsState } from './ItemWindows'
import { LairActionsDetails, LairActionsEditor } from './LairActionsCard'
import { MarkerTextureCard } from './MarkerTextureCard'
import { SpellDetails } from './SpellDetails'
import { SpellEditor } from './SpellEditor'
import { StatBlockDetails, imageWarning } from './StatBlockDetails'
import { StatBlockEditor } from './StatBlockEditor'
import { WindowFrame, useUnsaved } from './WindowFrame'
import { leaveUnsaved, type Ask } from './dialogs'
import type { LibraryShelf } from './useLibrary'

/** What `item` is called; undefined when it is not in the Library. */
function nameOf(library: LibraryView, item: LibraryItem): string | undefined {
  if (item.kind === 'Marker Texture') return capitalise(item.id!)
  if (item.kind === 'Feature Template') return library.featureTemplates.find((t) => String(t.index) === item.id)?.name
  return libraryEntries(library).find((e) => e.kind === item.kind && e.id === item.id)?.name
}

/**
 * An Item window showing one item of the Library (#337): its card, and Edit for its editor; Save writes to the Library
 * (placed Tokens keep their copy), Cancel or Esc goes back to the card. A new item (#398) is only its editor, until Save
 * makes it this window's item; Cancel closes that.
 */
export function LibraryWindowBox({ win, item, shelf, ask, state }: { win: ItemWindow; item: LibraryItem; shelf: LibraryShelf; ask: Ask; state: ItemWindowsState }) {
  const { library, onChange, onError } = shelf
  const isNew = item.id === null
  const found = useMemo(() => (library && !isNew ? nameOf(library, item) : undefined), [library, isNew, item])
  /** The folder of the Library whose item is being edited, or null. */
  const [editingIn, setEditingIn] = useState<string | null>(null)
  // Another Library was chosen: its item with the same id is not the one in the editor, so back to the card.
  if (editingIn !== null && library && library.folder !== editingIn) setEditingIn(null)
  const editing = editingIn !== null
  /** What the DM typed, picked or changed with a button is not saved yet. */
  const [dirty, setDirty] = useState(false)
  useUnsaved(state.unsaved, win.id, dirty, null)
  const { setWindows } = state
  const back = () => {
    setDirty(false)
    if (isNew) setWindows((ws) => ws.filter((w) => w.id !== win.id))
    else setEditingIn(null)
  }
  /** After a Save: the Library changed, and the item may have a new id (`showSavedItem`). */
  const saved = (changed: LibraryView, id: string) => {
    onChange(changed)
    setWindows((ws) => showSavedItem(ws, win.id, id))
    setDirty(false)
    setEditingIn(null)
  }
  const changed = (r: LibraryResponse) => (r.ok ? onChange(r.library) : onError(r.error))
  const remove = async (command: LibraryCommand) => {
    const r = await api.library(command)
    changed(r)
    if (r.ok) setWindows((ws) => closeDeletedItem(ws, item))
  }
  const duplicate = async (statBlockId: string) => {
    const r = await api.library({ type: 'duplicateStatBlock', statBlockId })
    changed(r)
    if (r.ok && r.id) state.open({ kind: 'Stat Block', id: r.id }, {})
  }
  const edit = () => library && setEditingIn(library.folder)
  const editor = { onCancel: back, onSaved: saved, onDirtyChange: setDirty }

  function body(library: LibraryView): ReactNode {
    const { id } = item
    const shows = isNew || editing ? 'editor' : 'card'
    switch (item.kind) {
      case 'Stat Block': {
        const statBlock = library.statBlocks.find((s) => s.id === id) ?? null
        if (shows === 'editor') return <StatBlockEditor statBlock={statBlock} library={library} onLibraryChange={onChange} {...editor} />
        return statBlock && <StatBlockDetails statBlock={statBlock} warning={imageWarning(statBlock, shelf.imageFailures[statBlock.id])} onEdit={edit} onDuplicate={() => void duplicate(statBlock.id)} onDelete={() => void remove({ type: 'deleteStatBlock', statBlockId: statBlock.id })} />
      }
      case 'Spell': {
        const spell = spellCatalogue(library.spells).find((s) => s.id === id) ?? null
        if (shows === 'editor') return <SpellEditor spell={spell} builtIn={spell?.kind === 'srd'} {...editor} />
        return spell && <SpellDetails spell={spell} onEdit={edit} onDelete={() => void remove({ type: 'deleteSpell', spellId: spell.id })} />
      }
      case 'Lair Actions': {
        const entry = library.lairActions.find((l) => l.id === id) ?? null
        if (shows === 'editor') return <LairActionsEditor entry={entry} {...editor} />
        return entry && <LairActionsDetails entry={entry} onAddToLair={shelf.onAddToLair} onEdit={edit} onDelete={() => void remove({ type: 'deleteLairActions', id: entry.id })} />
      }
      case 'Condition': {
        const custom = library.customConditions.find((c) => c.name === id) ?? null
        if (shows === 'editor') return <ConditionEditor condition={custom} {...editor} />
        if (custom) return <ConditionDetails name={custom.name} target={{ kind: 'custom', name: custom.name }} icon={custom.icon} custom={custom} onChanged={changed} onEdit={edit} onDelete={() => void remove({ type: 'deleteCustomCondition', name: custom.name })} />
        const condition = id as FiveECondition
        return <ConditionDetails name={found!} target={{ kind: '5e', condition }} icon={shelf.fiveEIcons[condition]} custom={null} onChanged={changed} onEdit={edit} onDelete={() => {}} />
      }
      case 'Feature Template': {
        const template = library.featureTemplates.find((t) => String(t.index) === id) ?? null
        if (shows === 'editor') return <FeatureTemplateEditor template={template} {...editor} />
        return template && <FeatureTemplateDetails template={template} onEdit={edit} onDelete={() => void remove({ type: 'deleteFeatureTemplate', index: template.index })} />
      }
      case 'Marker Texture': {
        const type = id as DamageType
        // Another Library: a sheet picked for the last one goes.
        return <MarkerTextureCard key={library.folder} type={type} chosen={shelf.damageTypeTextures[type]} kept={!!library.keptUploads[type]} onChanged={onChange} onError={onError} onDirtyChange={setDirty} />
      }
      default:
        return item.kind satisfies never
    }
  }

  const name = isNew ? newItemName(item.kind) : (found ?? item.id!)
  const itemBox = useRef<HTMLElement>(null)
  return (
    <WindowFrame
      win={win}
      state={state}
      name={name}
      title={isNew ? name : `${name} (${item.kind})`}
      dirty={dirty}
      box={itemBox}
      // Esc: in Edit, back to the card; on the card or for a new item, close as the X does.
      onEsc={() => {
        if (!editing) return false
        void (async () => (!dirty || (await leaveUnsaved(ask, unsavedItem(item.kind)))) && back())()
        return true
      }}
      actions={
        <>
          {!isNew && <span className="muted small item-window-kind">{item.kind}</span>}
          <span className="floating-bar-fill" />
        </>
      }
    >
      <div className="item-window-body library-item">{library && (isNew || found !== undefined) ? body(library) : <p className="muted small">Not in the Library any more.</p>}</div>
    </WindowFrame>
  )
}

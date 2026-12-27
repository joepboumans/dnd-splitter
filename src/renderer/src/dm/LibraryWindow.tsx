import { useRef, useState, type ReactNode } from 'react'
import { spellCatalogue, type DamageType } from '../../../core/areaEffects'
import type { FiveECondition } from '../../../core/conditions'
import { capitalise } from '../../../core/library'
import { nameOfFeatureTemplateId } from '../../../core/libraryFeatureTemplates'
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
  if (item.kind === 'Feature Template') return library.featureTemplates.find((t) => t.id === item.id)?.name
  return libraryEntries(library).find((e) => e.kind === item.kind && e.id === item.id)?.name
}

/** Whether the Library's own file has `item`, to write over; a built-in Spell it has not. While it can't be read nothing tells, and a Save says so. */
function isThere(library: LibraryView, { kind, id }: LibraryItem): boolean {
  if (id === null) return false
  if (library.error) return true
  switch (kind) {
    case 'Stat Block':
      return library.statBlocks.some((s) => s.id === id)
    case 'Spell':
      return library.spells.some((s) => s.id === id)
    case 'Lair Actions':
      return library.lairActions.some((l) => l.id === id)
    case 'Condition':
      return library.customConditions.some((c) => c.name === id)
    case 'Feature Template':
      return library.featureTemplates.some((t) => t.id === id)
    case 'Marker Texture':
      return true
  }
}

/**
 * An Item window showing one item of the Library (#337): its card, and Edit for its editor; Save writes to the Library
 * (placed Tokens keep their copy), Cancel or Esc goes back to the card. The editor stays, with what the DM typed, when
 * library.json is read again without the item or can't be read: Save then puts it back, or says why not. A new item (#398) is only its editor, until Save
 * makes it this window's item; Cancel closes that.
 */
export function LibraryWindowBox({ win, item, shelf, ask, state }: { win: ItemWindow; item: LibraryItem; shelf: LibraryShelf; ask: Ask; state: ItemWindowsState }) {
  const { library, onChange, onError } = shelf
  const isNew = item.id === null
  /** The Library as it was when the DM started to edit the item, which has what the editor started from; null on the card. */
  const [editingIn, setEditingIn] = useState<LibraryView | null>(null)
  // Another Library was chosen: its item with the same id is not the one in the editor, so back to the card.
  if (editingIn && library && library.folder !== editingIn.folder) setEditingIn(null)
  const editing = editingIn !== null
  const shown = editingIn ?? library
  const found = shown && !isNew ? nameOf(shown, item) : undefined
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
  /** After a Save that did only a part: the item is there, and its editor stays. */
  const savedInPart = (changed: LibraryView, id: string) => {
    onChange(changed)
    setWindows((ws) => showSavedItem(ws, win.id, id))
    setEditingIn(changed)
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
  const edit = () => setEditingIn(library)
  const editor = { update: library && isThere(library, item) ? item.id : null, onCancel: back, onSaved: saved, onDirtyChange: setDirty }

  /** The card or the editor of the item as it is in `shown`; `library` is the Library now. */
  function body(shown: LibraryView, library: LibraryView): ReactNode {
    const { id } = item
    const shows = isNew || editing ? 'editor' : 'card'
    switch (item.kind) {
      case 'Stat Block': {
        const statBlock = shown.statBlocks.find((s) => s.id === id) ?? null
        if (shows === 'editor') return <StatBlockEditor statBlock={statBlock} library={library} onLibraryChange={onChange} onSavedInPart={savedInPart} {...editor} />
        return statBlock && <StatBlockDetails statBlock={statBlock} warning={imageWarning(statBlock, shelf.imageFailures[statBlock.id])} onEdit={edit} onDuplicate={() => void duplicate(statBlock.id)} onDelete={() => void remove({ type: 'deleteStatBlock', statBlockId: statBlock.id })} />
      }
      case 'Spell': {
        const spell = spellCatalogue(shown.spells).find((s) => s.id === id) ?? null
        if (shows === 'editor') return <SpellEditor spell={spell} builtIn={spell?.kind === 'srd'} {...editor} />
        return spell && <SpellDetails spell={spell} onEdit={edit} onDelete={() => void remove({ type: 'deleteSpell', spellId: spell.id })} />
      }
      case 'Lair Actions': {
        const entry = shown.lairActions.find((l) => l.id === id) ?? null
        if (shows === 'editor') return <LairActionsEditor entry={entry} {...editor} />
        return entry && <LairActionsDetails entry={entry} onAddToLair={shelf.onAddToLair} onEdit={edit} onDelete={() => void remove({ type: 'deleteLairActions', id: entry.id })} />
      }
      case 'Condition': {
        const custom = shown.customConditions.find((c) => c.name === id) ?? null
        if (shows === 'editor') return <ConditionEditor condition={custom} saved={library.customConditions} {...editor} />
        if (custom) return <ConditionDetails name={custom.name} target={{ kind: 'custom', name: custom.name }} icon={custom.icon} custom={{ description: custom.description, onEdit: edit, onDelete: () => void remove({ type: 'deleteCustomCondition', name: custom.name }) }} onChanged={changed} />
        const condition = id as FiveECondition
        return <ConditionDetails name={found!} target={{ kind: '5e', condition }} icon={shelf.fiveEIcons[condition]} custom={null} onChanged={changed} />
      }
      case 'Feature Template': {
        const template = shown.featureTemplates.find((t) => t.id === id) ?? null
        if (shows === 'editor') return <FeatureTemplateEditor template={template} {...editor} />
        return template && <FeatureTemplateDetails template={template} onEdit={edit} onDelete={() => void remove({ type: 'deleteFeatureTemplate', id: template.id })} />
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

  const name = isNew ? newItemName(item.kind) : (found ?? (item.kind === 'Feature Template' ? nameOfFeatureTemplateId(item.id!) : item.id!))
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
      <div className="item-window-body library-item">{shown && library && (isNew || found !== undefined) ? body(shown, library) : <p className="muted small">Not in the Library any more.</p>}</div>
    </WindowFrame>
  )
}

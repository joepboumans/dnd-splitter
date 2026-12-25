import { ArrowCounterClockwiseIcon, TrashIcon } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { FIVE_E_CONDITIONS, fiveELabel, type ConditionIconTarget, type CustomCondition } from '../../../core/conditions'
import type { DmViewModel } from '../../../core/types'
import type { LibraryResponse, LibraryView } from '../../../shared/api'
import { api } from '../api'
import { IconPreview } from './ConditionIconPreview'
import { useAsk } from './dialogs'
import { prepareConditionIcon } from './tokenImage'
import { scrollToSelected } from './LibraryLairActionsTab'

/**
 * The Library drawer's Conditions tab (ADR-0032): each 5e condition with Icon… to upload a replacement for its built-in
 * icon and ↺ to go back, and the saved Custom Conditions (ADR-0025), each with its description, Icon…, ↺ to show its
 * two letters again, and Delete. The ↺ column keeps its width, greyed out while there is nothing to undo.
 */
export function LibraryConditionsTab({
  library,
  fiveEIcons,
  reveal,
  onChanged,
  onError,
}: {
  library: LibraryView
  /** The Condition a Library reference opened (#327), selected and scrolled to; a new object each time. */
  reveal?: { id: string } | null
  /** The 5e conditions' replaced icons, by the Library or the open Project. */
  fiveEIcons: DmViewModel['fiveEIcons']
  onChanged: (library: LibraryView) => void
  onError: (error: string) => void
}) {
  const ask = useAsk()
  const show = (r: LibraryResponse | null) => {
    if (r?.ok) onChanged(r.library)
    else if (r) onError(r.error)
  }
  // Custom Conditions are saved from the Conditions box (the Detail window's or a tracker row's), so read them again whenever the tab opens.
  useEffect(() => {
    void api.loadLibrary().then((r) => r.ok && onChanged(r.library))
  }, [])
  const selectedRow = (id: string) => (reveal?.id === id ? { className: 'selected', 'aria-current': true, ref: scrollToSelected } : {})
  const remove = async (name: string) => {
    if (await ask(`Delete the Custom Condition "${name}" from the Library? Chips already on Combatants stay.`, 'Delete')) show(await api.library({ type: 'deleteCustomCondition', name }))
  }

  return (
    <div className="library-table">
      <h3>5e conditions</h3>
      <p className="muted small">Replace a built-in icon with your own image (PNG, WebP or JPEG). Kept in the Library, for every Project.</p>
      <table aria-label="5e conditions">
        <tbody>
          {FIVE_E_CONDITIONS.map((id) => {
            const target: ConditionIconTarget = { kind: '5e', condition: id }
            return (
              <tr key={id} {...selectedRow(id)}>
                <td>
                  <IconPreview target={target} icon={fiveEIcons[id]} />
                </td>
                <td className="name grow">{fiveELabel(id)}</td>
                <td>
                  <button className="small" aria-label={`Icon for ${fiveELabel(id)}`} title="Upload a PNG, WebP or JPEG in place of the built-in icon" onClick={() => void uploadIcon(target).then(show)}>
                    Icon…
                  </button>
                </td>
                <td className="reset">
                  <button className="icon small" aria-label={`Back to built-in for ${fiveELabel(id)}`} title="Back to the built-in icon" disabled={!fiveEIcons[id]} onClick={() => void api.library({ type: 'setConditionIcon', target, webp: null }).then(show)}>
                    <ArrowCounterClockwiseIcon size={12} />
                  </button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <h3>Custom Conditions</h3>
      <p className="muted small">Saved when first used; players see them.</p>
      {library.customConditions.length === 0 && <p className="muted small">None yet. Put one on a Combatant from its Conditions box.</p>}
      <table aria-label="Custom Conditions">
        <tbody>
          {library.customConditions.map((s) => {
            const target: ConditionIconTarget = { kind: 'custom', name: s.name }
            return (
              <tr key={s.name} {...selectedRow(s.name)}>
                <td>
                  <IconPreview target={target} icon={s.icon} />
                </td>
                <td className="name">{s.name}</td>
                <td className="grow">
                  <DescriptionField key={s.description ?? ''} condition={s} onSaved={show} />
                </td>
                <td>
                  <button className="small" aria-label={`Icon for ${s.name}`} title="Upload a PNG, WebP or JPEG as its Condition Icon" onClick={() => void uploadIcon(target).then(show)}>
                    Icon…
                  </button>
                </td>
                <td className="reset">
                  <button className="icon small" aria-label={`Remove the icon of ${s.name}`} title="Show its two letters again" disabled={!s.icon} onClick={() => void api.library({ type: 'setConditionIcon', target, webp: null }).then(show)}>
                    <ArrowCounterClockwiseIcon size={12} />
                  </button>
                </td>
                <td>
                  <button className="small danger" aria-label={`Delete ${s.name}`} title="Take it off the Library's list; chips already placed stay" onClick={() => void remove(s.name)}>
                    <TrashIcon size={12} /> Delete
                  </button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** A Custom Condition's description, saved on Enter or on leaving the field when it changed. */
export function DescriptionField({ condition: s, onSaved }: { condition: CustomCondition; onSaved: (r: LibraryResponse) => void }) {
  const [draft, setDraft] = useState(s.description ?? '')
  const save = () => draft !== (s.description ?? '') && void api.library({ type: 'updateCustomCondition', name: s.name, description: draft }).then(onSaved)
  return (
    <input
      value={draft}
      placeholder="Description (optional)"
      aria-label={`Description of ${s.name}`}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === 'Enter') save()
        if (e.key === 'Escape' && draft !== (s.description ?? '')) {
          // Taken here, so the drawer or window it is in stays open.
          e.preventDefault()
          setDraft(s.description ?? '')
        }
      }}
    />
  )
}

/**
 * Lets the DM pick a PNG, WebP or JPEG, crops it to a centred square and shrinks it to 128 px WebP, then stores it in
 * the Library as `target`'s Condition Icon (ADR-0032). Null when the pick was cancelled.
 */
async function uploadIcon(target: ConditionIconTarget): Promise<LibraryResponse | null> {
  const picked = await api.pickConditionIcon()
  if (!picked.ok) return picked
  if (!picked.bytes) return null
  try {
    return await api.library({ type: 'setConditionIcon', target, webp: await prepareConditionIcon(picked.bytes) })
  } catch (error) {
    return { ok: false, error: (error as Error).message }
  }
}

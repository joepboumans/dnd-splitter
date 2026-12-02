import { RotateCcw, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { FIVE_E_CONDITIONS, fiveELabel, type ConditionIconTarget, type CustomCondition } from '../../../core/conditions'
import type { DmScreenModel } from '../../../core/types'
import type { LibraryResponse, LibraryView } from '../../../shared/api'
import { api } from '../api'
import { BUILT_IN_ICON_BOX, BUILT_IN_ICONS, customLetters } from '../render/conditionIcons'
import { useAsk } from './dialogs'
import { prepareConditionIcon } from './tokenImage'
import { useConditionIconUrl } from './useTokenImageUrl'

/**
 * The Library drawer's Conditions tab (ADR-0032): each 5e condition with Icon… to upload a replacement for its built-in
 * icon and ↺ to go back, and the saved Custom Conditions (ADR-0025), each with its description, Icon…, ↺ to show its
 * two letters again, and Delete. The ↺ column keeps its width, greyed out while there is nothing to undo.
 */
export function LibraryConditionsTab({
  library,
  fiveEIcons,
  onChanged,
  onError,
}: {
  library: LibraryView
  /** The 5e conditions' replaced icons, by the Library or the open Project. */
  fiveEIcons: DmScreenModel['fiveEIcons']
  onChanged: (library: LibraryView) => void
  onError: (error: string) => void
}) {
  const ask = useAsk()
  const show = (r: LibraryResponse | null) => {
    if (r?.ok) onChanged(r.library)
    else if (r) onError(r.error)
  }
  // Custom Conditions are saved from the Detail window, so read them again whenever the tab opens.
  useEffect(() => {
    void api.loadLibrary().then((r) => r.ok && onChanged(r.library))
  }, [])
  const remove = async (name: string) => {
    if (await ask(`Delete the Custom Condition "${name}" from the Library? Chips already on Combatants stay.`, 'Delete')) show(await api.deleteCustomCondition(name))
  }

  return (
    <div className="library-conditions">
      <h3>5e conditions</h3>
      <p className="muted small">Replace a built-in icon with your own image (PNG, WebP or JPEG). Kept in the Library, for every Project.</p>
      <table aria-label="5e conditions">
        <tbody>
          {FIVE_E_CONDITIONS.map((id) => {
            const target: ConditionIconTarget = { kind: '5e', condition: id }
            return (
              <tr key={id}>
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
                  <button className="icon small" aria-label={`Back to built-in for ${fiveELabel(id)}`} title="Back to the built-in icon" disabled={!fiveEIcons[id]} onClick={() => void api.setConditionIcon(target, null).then(show)}>
                    <RotateCcw size={12} />
                  </button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <h3>Custom Conditions</h3>
      <p className="muted small">Saved when first used; players see them.</p>
      {library.customConditions.length === 0 && <p className="muted small">None yet. Put one on a Combatant from its Detail window.</p>}
      <table aria-label="Custom Conditions">
        <tbody>
          {library.customConditions.map((s) => {
            const target: ConditionIconTarget = { kind: 'custom', name: s.name }
            return (
              <tr key={s.name}>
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
                  <button className="icon small" aria-label={`Remove the icon of ${s.name}`} title="Show its two letters again" disabled={!s.icon} onClick={() => void api.setConditionIcon(target, null).then(show)}>
                    <RotateCcw size={12} />
                  </button>
                </td>
                <td>
                  <button className="small danger" aria-label={`Delete ${s.name}`} title="Take it off the Library's list; chips already placed stay" onClick={() => void remove(s.name)}>
                    <Trash2 size={12} /> Delete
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
function DescriptionField({ condition: s, onSaved }: { condition: CustomCondition; onSaved: (r: LibraryResponse) => void }) {
  const [draft, setDraft] = useState(s.description ?? '')
  const save = () => draft !== (s.description ?? '') && void api.updateCustomCondition(s.name, draft).then(onSaved)
  return (
    <input
      value={draft}
      placeholder="Description (optional)"
      aria-label={`Description of ${s.name}`}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === 'Enter') save()
        if (e.key === 'Escape') setDraft(s.description ?? '')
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
    return await api.setConditionIcon(target, await prepareConditionIcon(picked.bytes))
  } catch (error) {
    return { ok: false, error: (error as Error).message }
  }
}

/** A Condition Icon as the Library shows it: the uploaded image, the built-in symbol, or a Custom Condition's two letters. */
export function IconPreview({ target, icon }: { target: ConditionIconTarget; icon: string | undefined }) {
  const url = useConditionIconUrl(icon)
  if (icon) return url ? <img className="condition-icon-preview" src={url} alt="" /> : <span className="condition-icon-preview" />
  if (target.kind === '5e') {
    return (
      <svg className="condition-icon-preview" viewBox={`0 0 ${BUILT_IN_ICON_BOX} ${BUILT_IN_ICON_BOX}`} aria-hidden>
        <path fill="currentColor" d={BUILT_IN_ICONS[target.condition].path} />
      </svg>
    )
  }
  return (
    <span className="condition-icon-preview letters" aria-hidden>
      {customLetters(target.name)}
    </span>
  )
}

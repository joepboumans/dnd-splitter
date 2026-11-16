import { useMemo, useState } from 'react'
import { featureFromVersion, pickerGroups, type PickerVersion } from '../../../core/featurePicker'
import { canScale, type ScalingSource } from '../../../core/featureTemplates'
import type { FeatureSection, StatBlock, StatBlockFeature } from '../../../core/library'
import type { LibraryFeatureTemplate } from '../../../core/libraryFeatureTemplates'

/** At most this many names are listed at once; searching narrows the rest. */
const SHOWN_GROUPS = 40

const versionKey = (v: PickerVersion) => `${v.name}\u0000${v.handMade ?? ''}\u0000${v.sourceText}`

/**
 * "Add from Library…" (ADR-0019): picks Features from every Stat Block in the Library and the DM's own Feature
 * Templates, previewed scaled to the monster being edited, and adds the ticked ones in the order they were ticked.
 */
export function FeaturePicker({
  section,
  label,
  statBlocks,
  templates,
  source,
  onAdd,
  onSaveTemplate,
  onClose,
}: {
  section: FeatureSection
  /** The section's name, such as "Actions". */
  label: string
  statBlocks: StatBlock[]
  templates: LibraryFeatureTemplate[]
  /** The monster being edited, as the editor's form has it now. */
  source: ScalingSource
  onAdd: (features: StatBlockFeature[]) => void
  /** Keeps a worked-out template as one of the DM's own; resolves to an error message, or null when saved. */
  onSaveTemplate: (template: { name: string; section: FeatureSection; template: string; effect?: StatBlockFeature['effect'] }) => Promise<string | null>
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const [ticked, setTicked] = useState<PickerVersion[]>([])
  const [focused, setFocused] = useState<PickerVersion | null>(null)
  const [saveNote, setSaveNote] = useState<string | null>(null)
  const groups = useMemo(() => pickerGroups(statBlocks, templates, query, section), [statBlocks, templates, query, section])
  const scalable = canScale(source)
  const tickedKeys = new Set(ticked.map(versionKey))

  const toggle = (version: PickerVersion, on: boolean) =>
    setTicked((list) => (on ? [...list, version] : list.filter((v) => versionKey(v) !== versionKey(version))))

  const preview = focused && featureFromVersion(focused, source)
  const focusedParsed = focused?.parsed

  return (
    <div className="feature-picker" role="dialog" aria-label={`Add ${label} from Library`}>
      <input type="search" autoFocus placeholder="Search Feature names and text" aria-label="Search Features" value={query} onChange={(e) => setQuery(e.target.value)} />
      {!scalable && <p className="muted small">Fill in ability scores and challenge to scale</p>}
      <ul className="list feature-picker-list">
        {groups.slice(0, SHOWN_GROUPS).flatMap((group) =>
          group.versions.map((version) => {
            const key = versionKey(version)
            return (
              <li key={key} className={focused && versionKey(focused) === key ? 'selected' : undefined}>
                <input type="checkbox" aria-label={`Pick ${version.label}`} checked={tickedKeys.has(key)} onChange={(e) => toggle(version, e.target.checked)} />
                <span className="name" onClick={() => setFocused(version)} title="Click to preview">
                  {version.label}
                </span>
                {version.parsed.kind === 'notScaled' && <span className="muted small">not scaled</span>}
              </li>
            )
          }),
        )}
      </ul>
      {groups.length === 0 && <p className="muted small">No Features match.</p>}
      {groups.length > SHOWN_GROUPS && <p className="muted small">{`${groups.length - SHOWN_GROUPS} more names: search to narrow.`}</p>}
      {focused && preview && (
        <div className="feature-picker-preview" aria-label="Preview">
          <strong>{preview.name}. </strong>
          <span>{preview.text}</span>
          {focusedParsed?.kind === 'scaled' && focused.handMade === undefined && (
            <div className="row">
              <button
                type="button"
                className="small"
                onClick={() =>
                  void onSaveTemplate({ name: focused.name, section, template: focusedParsed.template, ...(focused.effect ? { effect: focused.effect } : {}) }).then((error) =>
                    setSaveNote(error ?? `Saved "${focused.name}" as a template`),
                  )
                }
              >
                Save as template
              </button>
              {saveNote && <span className="muted small">{saveNote}</span>}
            </div>
          )}
        </div>
      )}
      <div className="row">
        <button type="button" className="primary" disabled={!ticked.length} onClick={() => onAdd(ticked.map((v) => featureFromVersion(v, source)))}>
          {ticked.length ? `Add ${ticked.length}` : 'Add'}
        </button>
        <button type="button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  )
}

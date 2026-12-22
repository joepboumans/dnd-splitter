// Resolve duplicates (ADR-0036): a Project item named like a Library one but different, both versions side by side.
import { useEffect, useRef, useState } from 'react'
import type { ClashChoice, LairActionsEntry } from '../../../core/library'
import type { LibraryIntake, LibraryIntakeClash } from '../../../shared/api'
import { Dialog, useAsk } from './dialogs'
import { StatBlockView } from './StatBlockView'

const CHOICES: { choice: ClashChoice; label: string; title: string }[] = [
  { choice: 'keepBoth', label: 'Keep both', title: 'Add the Project’s as “Name (copy)”, next to the Library’s' },
  { choice: 'skip', label: 'Skip', title: 'Leave the Library as it is' },
  { choice: 'replace', label: 'Replace the Library’s', title: 'Put the Project’s in place of the Library’s, keeping its name' },
]

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** The short message after opening a Project, such as "Added 3 Stat Blocks from Crypt to the Library"; null when nothing was added. */
export function intakeMessage({ projectName, statBlocks, lairActions }: LibraryIntake): string | null {
  const parts = [statBlocks ? plural(statBlocks, 'Stat Block', 'Stat Blocks') : '', lairActions ? plural(lairActions, 'list of Lair Actions', 'lists of Lair Actions') : ''].filter(Boolean)
  return parts.length ? `Added ${parts.join(' and ')} from ${projectName} to the Library` : null
}

function LairCard({ lair }: { lair: LairActionsEntry }) {
  return (
    <article className="stat-block" aria-label={`${lair.name} Lair Actions`}>
      <h3>{lair.name}</h3>
      {lair.source && <p className="sb-source">{lair.source}</p>}
      {lair.actions.map((a, i) => (
        <p key={i}>
          <b>{a.name}.</b> {a.text}
        </p>
      ))}
    </article>
  )
}

/** An object URL for an image's bytes, released when the card goes. */
function useBytesUrl(bytes: Uint8Array | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!bytes) return
    const made = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'image/webp' }))
    setUrl(made)
    return () => URL.revokeObjectURL(made)
  }, [bytes])
  return url
}

function Card({ clash, side }: { clash: LibraryIntakeClash; side: 'library' | 'project' }) {
  const imageUrl = useBytesUrl(side === 'library' ? clash.libraryImage : clash.projectImage)
  return clash.kind === 'statBlock' ? <StatBlockView statBlock={clash[side]} imageUrl={imageUrl} /> : <LairCard lair={clash[side]} />
}

/**
 * One row per clash with a Keep both | Skip | Replace choice, sent back by clash id. Keep both for all applies the
 * default to every row; Apply, and closing, apply the picks made, Keep both where none was. Replacing asks first.
 */
export function ResolveDuplicatesDialog({ intake, onDone }: { intake: LibraryIntake; onDone: (choices: Record<string, ClashChoice>) => void }) {
  const ask = useAsk()
  const [choices, setChoices] = useState<Record<string, ClashChoice>>(() => Object.fromEntries(intake.clashes.map((c) => [c.id, 'keepBoth'])))
  /** While the Replace question is up, Esc and clicks belong to it, not to this window. */
  const asking = useRef(false)
  const apply = async (picked: Record<string, ClashChoice>) => {
    if (asking.current) return
    const replacing = Object.values(picked).filter((c) => c === 'replace').length
    if (replacing) {
      asking.current = true
      const ok = await ask(`Replace ${plural(replacing, 'Library item', 'Library items')}? This can’t be undone.`, 'Replace')
      asking.current = false
      if (!ok) return
    }
    onDone(picked)
  }
  const keepAll = () => void apply(Object.fromEntries(intake.clashes.map((c) => [c.id, 'keepBoth'])))
  return (
    <Dialog title="Resolve duplicates" className="resolve-duplicates" onClose={() => void apply(choices)}>
      <p className="muted">
        {intake.projectName} has {plural(intake.clashes.length, 'item', 'items')} named like one in the Library but different.
      </p>
      <ul className="clash-list">
        {intake.clashes.map((clash) => (
          <li key={clash.id} className="clash">
            <div className="clash-sides">
              <section aria-label="In the Library">
                <h4>In the Library</h4>
                <Card clash={clash} side="library" />
              </section>
              <section aria-label={`In ${intake.projectName}`}>
                <h4>In {intake.projectName}</h4>
                <Card clash={clash} side="project" />
              </section>
            </div>
            <div className="segmented" role="group" aria-label={`What to do with ${clash.project.name}`}>
              {CHOICES.map(({ choice, label, title }) => (
                <button key={choice} className="toggle" aria-pressed={choices[clash.id] === choice} title={title} onClick={() => setChoices((c) => ({ ...c, [clash.id]: choice }))}>
                  {label}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <div className="row resolve-buttons">
        <button onClick={keepAll} title="Add every one as “Name (copy)”">
          Keep both for all
        </button>
        <button className="primary" onClick={() => void apply(choices)}>
          Apply
        </button>
      </div>
    </Dialog>
  )
}

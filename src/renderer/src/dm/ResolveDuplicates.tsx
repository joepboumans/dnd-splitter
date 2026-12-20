// Resolve duplicates (ADR-0036): a Project item named like a Library one but different, both versions side by side.
import { useState } from 'react'
import type { ClashChoice, LibraryClash, ProjectLairActions } from '../../../core/library'
import type { LibraryIntake } from '../../../shared/api'
import { Dialog } from './dialogs'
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

function LairCard({ lair }: { lair: ProjectLairActions }) {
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

const Card = ({ clash, side }: { clash: LibraryClash; side: 'library' | 'project' }) =>
  clash.kind === 'statBlock' ? <StatBlockView statBlock={clash[side]} /> : <LairCard lair={clash[side]} />

/** One row per clash with a Keep both | Skip | Replace choice; Keep both for all, and closing, apply the defaults. */
export function ResolveDuplicatesDialog({ intake, onDone }: { intake: LibraryIntake; onDone: (choices: ClashChoice[]) => void }) {
  const [choices, setChoices] = useState<ClashChoice[]>(() => intake.clashes.map(() => 'keepBoth'))
  const keepAll = () => onDone(intake.clashes.map(() => 'keepBoth'))
  return (
    <Dialog title="Resolve duplicates" className="resolve-duplicates" onClose={keepAll}>
      <p className="muted">
        {intake.projectName} has {plural(intake.clashes.length, 'item', 'items')} named like one in the Library but different.
      </p>
      <ul className="clash-list">
        {intake.clashes.map((clash, i) => (
          <li key={i} className="clash">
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
                <button key={choice} className="toggle" aria-pressed={choices[i] === choice} title={title} onClick={() => setChoices((c) => c.map((old, j) => (j === i ? choice : old)))}>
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
        <button className="primary" onClick={() => onDone(choices)}>
          Apply
        </button>
      </div>
    </Dialog>
  )
}

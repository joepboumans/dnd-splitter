// Resolve duplicates (ADR-0036): what is named like a Library item but different, both versions side by side: a Project's items here, and the
// spells of a Character Sheet in SheetSpellQuestions.tsx (ADR-0041).
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { ClashChoice, LairActionsEntry } from '../../../core/library'
import type { LibraryIntake, LibraryIntakeClash } from '../../../shared/api'
import { Dialog, useAsk, type Ask } from './dialogs'
import { plural } from './importReport'
import { StatBlockView } from './StatBlockView'

const CHOICES: [choice: ClashChoice, label: string][] = [
  ['keepBoth', 'Keep both'],
  ['skip', 'Skip'],
  ['replace', 'Replace the Library’s'],
]

const OF_A_PROJECT: Record<ClashChoice, string> = {
  keepBoth: 'Add the Project’s as “Name (copy)”, next to the Library’s',
  skip: 'Leave the Library as it is',
  replace: 'Put the Project’s in place of the Library’s, keeping its name',
}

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

export type ClashChoices = Record<string, ClashChoice>

/** One clash as the window shows it. */
export interface ClashRow {
  /** What its choice is given under. */
  id: string
  name: string
  /** What differs, above the two versions. */
  note?: string
  library: ReactNode
  /** What the Library's is called where that is not plain "In the Library". */
  libraryName?: string
  other: ReactNode
}

/** Keep both is the default: every row has it until the DM picks another. */
export const keepBothForAll = (rows: readonly { id: string }[]): ClashChoices => Object.fromEntries(rows.map(({ id }) => [id, 'keepBoth']))

/** Asks one question at a time; false for another while one is up, as Esc and clicks are then the question's, not those of the window that asked. */
export function useAskOnce(): (...question: Parameters<Ask>) => Promise<boolean> {
  const ask = useAsk()
  const asking = useRef(false)
  return useCallback(
    async (...question) => {
      if (asking.current) return false
      asking.current = true
      const ok = await ask(...question)
      asking.current = false
      return !!ok
    },
    [ask],
  )
}

/** The inside of the window: a row for each clash with its choice, and below them Apply, beside what the window has for all rows at once. `children` go between. */
export function Clashes({ rows, other, titles, choices, onChoose, forAll, onApply, busy = false, children }: {
  rows: readonly ClashRow[]
  /** Where the version beside the Library's is from, such as "In Crypt". */
  other: string
  /** What each choice does. */
  titles: Record<ClashChoice, string>
  choices: ClashChoices
  onChoose: (choices: ClashChoices) => void
  forAll: ReactNode
  onApply: () => void
  busy?: boolean
  children?: ReactNode
}) {
  return (
    <>
      <ul className="clash-list">
        {rows.map(({ id, name, note, library, libraryName = 'In the Library', other: theirs }) => (
          <li key={id} className="clash">
            {note && <span className="clash-note muted small">{note}</span>}
            <div className="clash-sides">
              <section aria-label={libraryName}>
                <h4>{libraryName}</h4>
                {library}
              </section>
              <section aria-label={other}>
                <h4>{other}</h4>
                {theirs}
              </section>
            </div>
            <div className="segmented" role="group" aria-label={`What to do with ${name}`}>
              {CHOICES.map(([choice, label]) => (
                <button key={choice} className="toggle" aria-pressed={choices[id] === choice} title={titles[choice]} onClick={() => onChoose({ ...choices, [id]: choice })}>
                  {label}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
      {children}
      <div className="row resolve-buttons">
        {forAll}
        <button className="primary" disabled={busy} onClick={onApply}>
          Apply
        </button>
      </div>
    </>
  )
}

/** Sets every row of a long list to one choice, which the DM can then change for a few; Apply carries it out. Not to Replace, which is for each to decide. */
export function SetAll({ rows, titles, choices, onChoose }: Pick<Parameters<typeof Clashes>[0], 'rows' | 'titles' | 'choices' | 'onChoose'>) {
  return (
    <div className="set-all" role="group" aria-label="Set all to">
      <span className="muted">Set all to:</span>
      <div className="segmented">
        {CHOICES.filter(([choice]) => choice !== 'replace').map(([choice, label]) => (
          <button
            key={choice}
            className="toggle"
            aria-pressed={rows.every(({ id }) => choices[id] === choice)}
            title={`${titles[choice]}, for each of them`}
            onClick={() => onChoose(Object.fromEntries(rows.map(({ id }) => [id, choice])))}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}

/**
 * For a Project just opened. Its choices go back by clash id: Keep both for all applies the default to every row at once; Apply, and closing, apply
 * the picks made, Keep both where none was. Replacing asks first.
 */
export function ResolveDuplicatesDialog({ intake, onDone }: { intake: LibraryIntake; onDone: (choices: ClashChoices) => void }) {
  const ask = useAskOnce()
  const [choices, setChoices] = useState(() => keepBothForAll(intake.clashes))
  const apply = async () => {
    const replacing = Object.values(choices).filter((c) => c === 'replace').length
    if (replacing && !(await ask(`Replace ${plural(replacing, 'Library item')}? This can’t be undone.`, 'Replace'))) return
    onDone(choices)
  }
  return (
    <Dialog title="Resolve duplicates" className="resolve-duplicates" onClose={() => void apply()}>
      <p className="muted">
        {intake.projectName} has {plural(intake.clashes.length, 'item')} named like one in the Library but different.
      </p>
      <Clashes
        rows={intake.clashes.map((clash) => ({ id: clash.id, name: clash.project.name, library: <Card clash={clash} side="library" />, other: <Card clash={clash} side="project" /> }))}
        other={`In ${intake.projectName}`}
        titles={OF_A_PROJECT}
        choices={choices}
        onChoose={setChoices}
        forAll={
          <button onClick={() => onDone(keepBothForAll(intake.clashes))} title="Add every one as “Name (copy)”">
            Keep both for all
          </button>
        }
        onApply={() => void apply()}
      />
    </Dialog>
  )
}

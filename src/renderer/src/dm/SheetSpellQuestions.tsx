// What importing a PC's Character Sheet asks about its spells (#488, ADR-0041): first the new ones and those to fill in, each with a tick,
// then those that differ from the Library's, in Resolve duplicates. What the DM chose goes to main at once, after the last of the two.
import { useLayoutEffect, useRef, useState } from 'react'
import type { SpellClash, SpellOffer } from '../../../core/sheetSpellIntake'
import type { SpellChoice } from '../../../core/spellAnswers'
import { FILLABLE_NAMES, type Fillable } from '../../../core/spellFill'
import type { SheetSpellAsk } from '../../../shared/api'
import { Dialog } from './dialogs'
import { IconTick } from './IconTick'
import { plural } from './importReport'
import { Clashes, keepBothForAll, SetAll, useAskOnce, type ClashRow } from './ResolveDuplicates'
import { SpellCard } from './SpellCard'
import { spellInShort } from './spellSearch'

type Choices = Record<string, SpellChoice>

const list = new Intl.ListFormat('en-GB')
const inWords = (details: readonly (keyof Fillable)[]) => list.format(details.map((detail) => FILLABLE_NAMES[detail]))

/** One of the two after the other: closing either decides nothing about what it asks. `onAnswer` sends the choices of both; it gives what went wrong, and then the last stays open. */
export function SheetSpellQuestions({ ask, onAnswer }: { ask: SheetSpellAsk; onAnswer: (choices: Choices) => Promise<string | null> }) {
  const { pcName, offers, clashes, nameOnly } = ask
  const askOnce = useAskOnce()
  const [resolving, setResolving] = useState(offers.length === 0)
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set())
  /** What the DM said to the offers; nothing when they closed them. */
  const [offered, setOffered] = useState<Choices>({})
  const [resolved, setResolved] = useState(() => keepBothForAll(clashes))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // One dialog for both, so that closing it gives the focus back to what had it; the second starts with it, as its own would.
  const body = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (resolving) body.current!.closest<HTMLElement>('[role=dialog]')!.focus()
  }, [resolving])

  const send = async (choices: Choices) => {
    if (busy) return
    setBusy(true)
    const wrong = await onAnswer(choices)
    // Else it is busy until main says what is next: nothing, or a question of its own.
    if (wrong === null) return
    setError(wrong)
    setBusy(false)
  }
  const offersDone = (choices: Choices) => {
    if (!clashes.length) return void send(choices)
    setOffered(choices)
    setResolving(true)
  }
  const close = async () => {
    const changed = resolving ? clashes.some(({ id }) => resolved[id] !== 'keepBoth') : unticked.size > 0
    const question = resolving ? `Close without deciding about ${clashes.length === 1 ? 'this spell' : `these ${clashes.length} spells`}?` : 'Close without adding these Spells?'
    if (changed && !(await askOnce(question, 'Close'))) return
    if (resolving) void send(offered)
    else offersDone({})
  }
  const apply = async () => {
    const replacing = new Set(clashes.filter(({ id }) => resolved[id] === 'replace').map(({ library }) => library.id)).size
    if (replacing && !(await askOnce(`Replace ${plural(replacing, 'Library Spell')}? This can’t be undone.`, 'Replace'))) return
    void send({ ...offered, ...resolved })
  }

  const clashing = {
    rows: clashes.map((clash) => clashRow(clash, clashes)),
    titles: {
      keepBoth: `Leave the Library as it is; ${pcName} keeps what the sheet says`,
      skip: `Leave the Library as it is; ${pcName} gets its version`,
      replace: 'Put the sheet’s details in the Library’s Spell, which keeps its area, Marker Texture and text',
    },
    choices: resolved,
    onChoose: setResolved,
  }
  /** Said once, in the window that opens first. */
  const leftOut = nameOnly.length > 0 && (
    <p className="muted small" title={nameOnly.join(', ')}>
      {nameOnly.length === 1 ? '1 more spell has' : `${nameOnly.length} more spells have`} no details on the sheet, so there is nothing to add.
    </p>
  )
  const again = ask.again && <p className="muted">The Library changed while this was open, so these are asked again.</p>
  const failed = error && (
    <p className="error" role="alert">
      {error}
    </p>
  )
  return (
    <Dialog title={resolving ? 'Resolve duplicates' : 'Add spells to the Library'} className={resolving ? 'resolve-duplicates' : 'sheet-spells'} onClose={() => void close()}>
      <div ref={body} className="sheet-spell-question">
        {resolving ? (
          <>
            {again}
            <p>
              {clashes.length === 1 ? '1 spell' : `${clashes.length} spells`} on the Character Sheet of {pcName} {clashes.length === 1 ? 'differs' : 'differ'} from the Library’s.
            </p>
            <p className="muted small">
              Keep both: {pcName} keeps what the sheet says. Skip: {pcName} gets the Library’s version. Either way the Library stays as it is. Close this to decide later: the next import of this sheet asks again.
            </p>
            {offers.length === 0 && leftOut}
            <Clashes {...clashing} other={`On ${pcName}’s sheet`} forAll={clashes.length > 1 && <SetAll {...clashing} />} onApply={() => void apply()} busy={busy}>
              {failed}
            </Clashes>
          </>
        ) : (
          <>
            {again}
            <p>What to add to the Library from the Character Sheet of {pcName}?</p>
            <p className="muted small">
              {clashes.length > 0 && `${clashes.length} more ${clashes.length === 1 ? 'differs' : 'differ'} from the Library’s: ${clashes.length === 1 ? 'that one comes' : 'those come'} next. `}
              Close this to decide later: the next import of this sheet asks again.
            </p>
            {leftOut}
            <div className="sheet-spell-list">
              <Offers kind="new" {...{ offers, unticked, setUnticked }} />
              <Offers kind="fillIn" {...{ offers, unticked, setUnticked }} />
            </div>
            {failed}
            <div className="row sheet-spell-buttons">
              <span className="muted">
                {offers.length - unticked.size} of {offers.length} ticked
              </span>
              {offers.length > 1 && (
                <button onClick={() => setUnticked(new Set(unticked.size ? [] : offers.map(({ id }) => id)))}>{unticked.size ? 'Tick all' : 'Untick all'}</button>
              )}
              <button className="add-none" disabled={busy} title="Add nothing, and do not ask about these again" onClick={() => offersDone(Object.fromEntries(offers.map(({ id }) => [id, 'no'])))}>
                Add none
              </button>
              <button
                className="primary"
                disabled={busy || unticked.size === offers.length}
                title="Add what is ticked, and do not ask about the others again"
                onClick={() => offersDone(Object.fromEntries(offers.map(({ id }) => [id, unticked.has(id) ? 'no' : 'yes'])))}
              >
                Add
              </button>
            </div>
          </>
        )}
      </div>
    </Dialog>
  )
}

const KINDS: Record<SpellOffer['kind'], { title: string; about: string; says: (offer: SpellOffer) => string }> = {
  new: { title: 'New Spells', about: 'Not in the Library yet.', says: ({ spell }) => spellInShort(spell) },
  fillIn: { title: 'Spells to fill in', about: 'The Library has these without all their details. What it does have stays.', says: ({ filled }) => `Gets its ${inWords(filled)}` },
}

/** Those of one kind, each with a tick; a click on its name ticks it too. */
function Offers({ kind, offers, unticked, setUnticked }: { kind: SpellOffer['kind']; offers: readonly SpellOffer[]; unticked: ReadonlySet<string>; setUnticked: (unticked: ReadonlySet<string>) => void }) {
  const these = offers.filter((offer) => offer.kind === kind)
  if (!these.length) return null
  const { title, about, says } = KINDS[kind]
  const flip = (id: string) => {
    const next = new Set(unticked)
    if (!next.delete(id)) next.add(id)
    setUnticked(next)
  }
  return (
    <section aria-label={title}>
      <h3>
        {title} <span className="muted">{these.length}</span>
      </h3>
      <p className="muted small">{about}</p>
      <ul>
        {these.map((offer) => (
          <li key={offer.id}>
            <label>
              <button
                className="toggle icon small"
                aria-label={offer.spell.name}
                aria-pressed={!unticked.has(offer.id)}
                onClick={(e) => {
                  // The flip swaps the icon that was clicked, so the label no longer sees it is the button's and would click that again.
                  e.preventDefault()
                  flip(offer.id)
                }}
              >
                <IconTick ticked={!unticked.has(offer.id)} />
              </button>
              <span className="name">{offer.spell.name}</span>
              <span className="about muted">{says(offer)}</span>
            </label>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The sheet's version has the Library's area and damage type: a sheet is not compared on those, and Replace leaves them. */
function clashRow({ id, library, sheet, differs, asks }: SpellClash, all: readonly SpellClash[]): ClashRow {
  const { shape, size, width, damageType } = library
  const { source: _, ...told } = sheet
  const sources = all.filter((clash) => clash.library.id === library.id).length > 1 ? ` (${asks.flatMap(({ source }) => source ?? []).join(', ')})` : ''
  return {
    id,
    name: `${library.name}${sources}`,
    note: `Differs in ${inWords(differs)}${sources}`,
    library: <SpellCard spell={library} />,
    ...(library.kind === 'srd' && { libraryName: 'Built in' }),
    other: <SpellCard spell={{ id, shape, size, width, damageType, ...told }} />,
  }
}

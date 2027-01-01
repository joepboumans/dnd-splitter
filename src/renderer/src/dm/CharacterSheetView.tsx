// A PC's Character Sheet (#277) as the DM reads it, laid out like a Stat Block. In the Details: read-only but for the ticks of
// its prepared spells, with sections that fold to bars (#393), and without what the Combat options above it show
// (CombatOptionsView.tsx). In an Item window: all of it, unfolded and only to read (#402). In both a click on a spell opens it (#488).
import { useContext, useMemo, type ReactNode } from 'react'
import { attackLine, SPELL_GROUPS, type CharacterSheet, type SheetSpell, type SheetSpellGroup } from '../../../core/characterSheet'
import { chargesLeft, chargesLine, featureCharges } from '../../../core/combatOptions'
import { formatBonus } from '../../../core/library'
import { pcSpells } from '../../../core/pcSpells'
import { chargesOf, type SheetTracking } from '../../../core/sheetTracking'
import { CanPrepare, canPrepareTitle, type CanPrepareProps } from './CanPrepare'
import { BLANK, ReimportNotice, Section, SpellSlots } from './characterSheetParts'
import { FoldBar } from './FoldBar'
import { LibrarySpellsContext } from './placeEffect'
import { SpellNames, type ListedSpell, type OpenSpell } from './SpellNames'
import { useKept } from './useKept'
import type { SheetFold, SheetFolds } from './useSheetFolds'

const GROUP_TITLES: Record<SheetSpellGroup, string> = {
  cantrip: 'Cantrips',
  'always-prepared': 'Always prepared',
  race: 'Race',
  feat: 'Feats',
  item: 'Items',
  known: 'Known',
}

const plain = (value: string | number | null) => (value === null || value === '' ? BLANK : String(value))
const bonus = (value: number | null) => (value === null ? BLANK : formatBonus(value))

/** What the DM can do with it in the Details. */
type InDetails = { folds: SheetFolds } & Pick<CanPrepareProps, 'onPrepare'>

interface CharacterSheetProps {
  pcName: string
  sheet: CharacterSheet
  tracking?: SheetTracking
  /** Which of its spells is open. */
  openSpell: OpenSpell
  /** Left out in an Item window, which shows all of it. */
  details?: InDetails
}

export function CharacterSheetView({ pcName, sheet, tracking, openSpell, details }: CharacterSheetProps) {
  const { header: h, abilities, skills, attacks, classFeatures, feats } = sheet.data
  const folds = details?.folds
  const stats: [string, string][] = [
    ['AC', plain(h.ac)],
    ['HP max', plain(h.hpMax)],
    ['Speed', plain(h.speed)],
    ['Initiative', bonus(h.initiative)],
    ['Proficiency', bonus(h.proficiencyBonus)],
    ['Passive Perception', plain(h.passivePerception)],
  ]
  return (
    <article className="stat-block character-sheet" aria-label={`Character Sheet of ${pcName}`}>
      <h3>{h.name ?? pcName}</h3>
      {h.classAndLevels && <p className="cs-class">{h.classAndLevels}</p>}
      {(h.level !== null || h.race) && <p className="sb-type">{[h.level !== null && `Level ${h.level}`, h.race].filter(Boolean).join(' ')}</p>}
      <dl className="cs-stats">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {abilities.length > 0 && (
        <SheetSection title="Abilities and saves" folds={folds}>
          <table className="cs-table cs-abilities" aria-label="Abilities and saves">
            <thead>
              <tr>
                <th>Ability</th>
                <th>Score</th>
                <th>Mod</th>
                <th>Save</th>
              </tr>
            </thead>
            <tbody>
              {abilities.map((a) => (
                <tr key={a.ability}>
                  <th scope="row">{a.ability}</th>
                  <td>{plain(a.score)}</td>
                  <td>{bonus(a.modifier)}</td>
                  <td>
                    <Mark label={a.saveProficient ? 'proficient' : null} />
                    {bonus(a.save)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </SheetSection>
      )}
      {attacks.length > 0 && (
        <SheetSection title="Attacks" count={attacks.length} folds={folds}>
          {attacks.map((a, i) => (
            <Entry key={i} name={a.name} note={attackLine(a)} text={a.description} />
          ))}
        </SheetSection>
      )}
      {!details && <TurnParts sheet={sheet} tracking={tracking} />}
      {skills.length > 0 && (
        <SheetSection title="Skills" count={skills.length} folds={folds}>
          <ul className="cs-skills" aria-label="Skills">
            {skills.map((s) => (
              <li key={s.name}>
                <span>
                  <Mark label={s.expertise ? 'expertise' : s.proficient ? 'proficient' : null} />
                  {s.name}
                </span>
                <span>{bonus(s.modifier)}</span>
              </li>
            ))}
          </ul>
        </SheetSection>
      )}
      {classFeatures && (
        <SheetSection title="Class features" folds={folds}>
          <p className="sb-notes">{classFeatures}</p>
        </SheetSection>
      )}
      {feats.length > 0 && (
        <SheetSection title="Feats" count={feats.length} folds={folds}>
          {feats.map((f, i) => (
            <Entry key={i} name={f.name} note={f.note} text={f.description} />
          ))}
        </SheetSection>
      )}
      <Spells sheet={sheet} tracking={tracking} open={openSpell} details={details} />
      {sheet.unreadFields.length > 0 && (
        <SheetSection title="Not read" count={sheet.unreadFields.length} folds={folds}>
          <p className="muted small">These fields of the PDF are missing or hold something unexpected (N is any number). Look them up on the sheet itself.</p>
          <ul className="cs-unread">
            {sheet.unreadFields.map((field) => (
              <li key={field}>{field}</li>
            ))}
          </ul>
        </SheetSection>
      )}
    </article>
  )
}

/** A part of the sheet under its bar, which folds it in the Details. */
function SheetSection({ title, count, folds, children }: { title: SheetFold; count?: number; folds?: SheetFolds; children: ReactNode }) {
  if (!folds) return <OpenSection title={title}>{children}</OpenSection>
  const open = folds.isOpen(title)
  return (
    <section className="sb-section" aria-label={title}>
      <h4>
        <FoldBar title={title} count={count} open={open} onFold={() => folds.toggle(title)} />
      </h4>
      {open && <div className="cs-section-body">{children}</div>}
    </section>
  )
}

/** A part of the sheet in an Item window, under its name. */
function OpenSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Section title={title}>
      <div className="cs-section-body">{children}</div>
    </Section>
  )
}

/** What the Combat options show in the Details: the action lines and the limited-use features, with the Charges left. */
function TurnParts({ sheet: { data }, tracking }: { sheet: CharacterSheet; tracking?: SheetTracking }) {
  const { actions, bonusActions, reactions } = data.actionLines ?? { actions: [], bonusActions: [], reactions: [] }
  const lines = [['Actions', actions], ['Bonus actions', bonusActions], ['Reactions', reactions]] as const
  return (
    <>
      {data.actionLines === null && <ReimportNotice />}
      {lines.map(
        ([title, lines]) =>
          lines.length > 0 && (
            <OpenSection key={title} title={title}>
              <ul className="cs-lines">
                {lines.map(({ text }, i) => (
                  <li key={i}>{text}</li>
                ))}
              </ul>
            </OpenSection>
          ),
      )}
      {data.limitedFeatures.length > 0 && (
        <OpenSection title="Limited use">
          {data.limitedFeatures.map((feature, i) => (
            <Entry key={i} name={feature.name} note={chargesLine(featureCharges(data, tracking, feature, true))} text={null} />
          ))}
        </OpenSection>
      )}
    </>
  )
}

/** The mark before a proficient save or skill or a prepared spell: a dot, a diamond with expertise; the same room without either, so names line up. */
function Mark({ label }: { label: 'proficient' | 'expertise' | 'prepared' | null }) {
  return (
    <span className="cs-mark" {...(label ? { role: 'img', 'aria-label': label, title: label } : {})}>
      {label && (label === 'expertise' ? '◆' : '●')}
    </span>
  )
}

function Entry({ name, note, text }: { name: string; note: string | null; text: string | null }) {
  return (
    <div className="cs-entry">
      <strong>{name}</strong>
      {note && <span className="muted">{note}</span>}
      {text && <p className="sb-notes">{text}</p>}
    </div>
  )
}

/** The spells of a sheet as its PC casts them, worked out again only when they, the Library or the DM's answers about them change. */
function useListedSpells({ data }: CharacterSheet, tracking?: SheetTracking): { known: ListedSpell[]; canPrepare: ListedSpell[] } {
  const librarySpells = useContext(LibrarySpellsContext)
  const [spells, spellAnswers] = [useKept(data.spells), useKept(tracking?.spellAnswers)]
  return useMemo(() => {
    const versionOf = pcSpells({ data: { spells } }, librarySpells, { spellAnswers })
    const listed = (rows: SheetSpell[], where: string) => rows.map((row, i): ListedSpell => ({ ...versionOf(row), key: row.key, place: `${where} ${i}` }))
    return { known: listed(spells.known, 'known').map((spell, i) => ({ ...spell, group: spells.known[i].group })), canPrepare: listed(spells.canPrepare, 'to prepare') }
  }, [spells, librarySpells, spellAnswers])
}

/**
 * What the PC always has, by why it has it, then what a prepared caster picks from: every spell by name, in columns, so that a long list stays
 * readable at any width. In an Item window the spell slots left come first, and the prepared ones are marked; in the Details the DM ticks those.
 */
function Spells({ sheet, tracking, open, details }: Pick<CharacterSheetProps, 'sheet' | 'tracking' | 'details'> & { open: OpenSpell }) {
  const { known, canPrepare } = useListedSpells(sheet, tracking)
  const { slots } = sheet.data.spells
  if (!known.length && !canPrepare.length && (details || !slots.length)) return null
  const prepared = tracking?.prepared ?? []
  return (
    <SheetSection title="Spells" count={known.length + canPrepare.length} folds={details?.folds}>
      {!details && (
        <SpellSlots title="Spell slots left" slots={slots}>
          {(slot) => {
            const count = chargesOf(sheet.data, tracking, slot)
            return count ? chargesLeft(count) : slot.total
          }}
        </SpellSlots>
      )}
      {SPELL_GROUPS.map((group) => ({ group, spells: known.filter((s) => s.group === group) })).map(
        ({ group, spells }) =>
          spells.length > 0 && (
            <SpellGroup key={group} title={GROUP_TITLES[group]}>
              <SpellNames spells={spells} levels={group !== 'cantrip'} open={open} />
            </SpellGroup>
          ),
      )}
      {canPrepare.length > 0 &&
        (details ? (
          <CanPrepare spells={canPrepare} prepared={prepared} onPrepare={details.onPrepare} openSpell={open} open={details.folds.isOpen('Can prepare')} onFold={() => details.folds.toggle('Can prepare')} />
        ) : (
          <SpellGroup title={canPrepareTitle(canPrepare, prepared)}>
            <SpellNames spells={canPrepare} levels open={open} before={({ key }) => <Mark label={key !== null && prepared.includes(key) ? 'prepared' : null} />} />
          </SpellGroup>
        ))}
    </SheetSection>
  )
}

function SpellGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="cs-spell-group">
      <h5>{title}</h5>
      {children}
    </div>
  )
}

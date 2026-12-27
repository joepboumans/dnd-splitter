// A PC's Character Sheet (#277) as the DM reads it, laid out like a Stat Block. In the Details: read-only but for the ticks of
// its prepared spells, with sections that fold to bars (#393), and without what the Combat options above it show
// (CombatOptionsView.tsx). In an Item window: all of it, unfolded and only to read (#402).
import type { ReactNode } from 'react'
import { attackLine, byLevel, SPELL_GROUPS, type CharacterSheet, type SheetLimitedFeature, type SheetSpell, type SheetSpellGroup, type SheetSpells } from '../../../core/characterSheet'
import { chargesLine } from '../../../core/combatOptions'
import { formatBonus } from '../../../core/library'
import { chargesOf, type ChargeCount, type SheetTracking } from '../../../core/sheetTracking'
import { CanPrepare, canPrepareTitle, type CanPrepareProps } from './CanPrepare'
import { BLANK, levelLabel, levelTitle, ordinal, Section } from './characterSheetParts'
import { FoldBar } from './FoldBar'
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

export function CharacterSheetView({ pcName, sheet, tracking, details }: { pcName: string; sheet: CharacterSheet; tracking?: SheetTracking; /** Left out in an Item window, which shows all of it. */ details?: InDetails }) {
  const { header: h, abilities, skills, attacks, classFeatures, feats, spells } = sheet.data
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
      {details ? <Spells spells={spells} prepared={tracking?.prepared ?? []} {...details} /> : <AllSpells sheet={sheet} tracking={tracking} />}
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

const chargesLeft = ({ spent, max }: ChargeCount) => `${max - spent} of ${max}`

/** What the Combat options show in the Details: the action lines and the limited-use features, with the Charges left. */
function TurnParts({ sheet: { data }, tracking }: { sheet: CharacterSheet; tracking?: SheetTracking }) {
  const { actions, bonusActions, reactions } = data.actionLines ?? { actions: [], bonusActions: [], reactions: [] }
  const lines = [['Actions', actions], ['Bonus actions', bonusActions], ['Reactions', reactions]] as const
  const charges = ({ name, uses, recovery }: SheetLimitedFeature) => {
    const count = chargesOf(data, tracking, { feature: name })
    return chargesLine({ feature: name, sameName: true, count, max: count ? `${chargesLeft(count)} left` : uses, recovery })
  }
  return (
    <>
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
            <Entry key={i} name={feature.name} note={charges(feature)} text={null} />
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

/** What the PC always has, by why it has it. */
const knownGroups = ({ known }: SheetSpells) => SPELL_GROUPS.map((group) => ({ group, spells: known.filter((s) => s.group === group) })).filter(({ spells }) => spells.length)

/** What the PC always has, then what a prepared caster picks from, folded. */
function Spells({ spells, folds, ...ticks }: { spells: SheetSpells } & InDetails & Pick<CanPrepareProps, 'prepared'>) {
  const { known, canPrepare } = spells
  if (!known.length && !canPrepare.length) return null
  return (
    <SheetSection title="Spells" count={known.length + canPrepare.length} folds={folds}>
      {knownGroups(spells).map(({ group, spells }) => (
        <div key={group}>
          <h5>{GROUP_TITLES[group]}</h5>
          <SpellLevels spells={spells} levels={group !== 'cantrip'} />
        </div>
      ))}
      {canPrepare.length > 0 && <CanPrepare spells={canPrepare} open={folds.isOpen('Can prepare')} onFold={() => folds.toggle('Can prepare')} {...ticks} />}
    </SheetSection>
  )
}

/** One line per spell level, lowest first and unknown last. */
function SpellLevels({ spells, levels }: { spells: SheetSpell[]; levels: boolean }) {
  return byLevel(spells).map(({ level, spells }) => (
    <p key={level} className="cs-spells">
      {levels && <span className="muted">{levelLabel(level)} </span>}
      {spells.map((s) => s.name).join(', ')}
    </p>
  ))
}

/** The spell slots left, then every spell in columns, the prepared ones marked: a long list stays readable in a window of any width. */
function AllSpells({ sheet: { data }, tracking }: { sheet: CharacterSheet; tracking?: SheetTracking }) {
  const { slots, known, canPrepare } = data.spells
  if (!slots.length && !known.length && !canPrepare.length) return null
  const prepared = tracking?.prepared ?? []
  return (
    <OpenSection title="Spells">
      {slots.length > 0 && (
        <div className="co-slots">
          <span className="muted">Spell slots left</span>
          <ul className="cs-slots" aria-label="Spell slots left">
            {slots.map((slot, i) => {
              const count = chargesOf(data, tracking, slot)
              return (
                <li key={i}>
                  <span className="muted">{ordinal(slot.level)}</span>
                  {count ? chargesLeft(count) : slot.total}
                </li>
              )
            })}
          </ul>
        </div>
      )}
      {knownGroups(data.spells).map(({ group, spells }) => (
        <SpellColumns key={group} title={GROUP_TITLES[group]} spells={spells} levels={group !== 'cantrip'} />
      ))}
      {canPrepare.length > 0 && <SpellColumns title={canPrepareTitle(canPrepare, prepared)} spells={canPrepare} levels prepared={prepared} />}
    </OpenSection>
  )
}

/** Spells under a title, by level, in as many columns as fit. */
function SpellColumns({ title, spells, levels, prepared }: { title: string; spells: SheetSpell[]; levels: boolean; /** Left out where nothing is prepared: then there is no room for its mark. */ prepared?: string[] }) {
  return (
    <div className="cs-spell-group">
      <h5>{title}</h5>
      {byLevel(spells).map(({ level, spells }) => (
        <div key={level} role="group" aria-label={levelTitle(level)}>
          {levels && <span className="muted">{levelLabel(level)}</span>}
          <ul className="cs-spell-columns">
            {spells.map(({ name, key }, i) => (
              <li key={i}>
                {prepared && <Mark label={key !== null && prepared.includes(key) ? 'prepared' : null} />}
                <span className="name">{name}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

// A PC's Character Sheet (#277) as the DM reads it in the Details: read-only but for the ticks of its prepared
// spells, laid out like a Stat Block, with sections that fold to bars (#393). Its spell slots and limited-use features are in the Combat options instead
// (CombatOptionsView.tsx).
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { attackLine, byLevel, SPELL_GROUPS, type CharacterSheet, type SheetSpell, type SheetSpellGroup, type SheetSpells } from '../../../core/characterSheet'
import { formatBonus } from '../../../core/library'
import { CanPrepare, type CanPrepareProps } from './CanPrepare'
import { BLANK, levelLabel } from './characterSheetParts'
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

type Ticks = Pick<CanPrepareProps, 'prepared' | 'onPrepare'>

export function CharacterSheetView({ pcName, sheet, folds, ...ticks }: { pcName: string; sheet: CharacterSheet; folds: SheetFolds } & Ticks) {
  const { header: h, abilities, skills, attacks, classFeatures, feats, spells } = sheet.data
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
        <FoldingSection title="Abilities and saves" folds={folds}>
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
                    <Mark proficient={a.saveProficient} />
                    {bonus(a.save)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </FoldingSection>
      )}
      {attacks.length > 0 && (
        <FoldingSection title="Attacks" count={attacks.length} folds={folds}>
          {attacks.map((a, i) => (
            <Entry key={i} name={a.name} note={attackLine(a)} text={a.description} />
          ))}
        </FoldingSection>
      )}
      {skills.length > 0 && (
        <FoldingSection title="Skills" count={skills.length} folds={folds}>
          <ul className="cs-skills" aria-label="Skills">
            {skills.map((s) => (
              <li key={s.name}>
                <span>
                  <Mark proficient={s.proficient} expertise={s.expertise} />
                  {s.name}
                </span>
                <span>{bonus(s.modifier)}</span>
              </li>
            ))}
          </ul>
        </FoldingSection>
      )}
      {classFeatures && (
        <FoldingSection title="Class features" folds={folds}>
          <p className="sb-notes">{classFeatures}</p>
        </FoldingSection>
      )}
      {feats.length > 0 && (
        <FoldingSection title="Feats" count={feats.length} folds={folds}>
          {feats.map((f, i) => (
            <Entry key={i} name={f.name} note={f.note} text={f.description} />
          ))}
        </FoldingSection>
      )}
      <Spells spells={spells} folds={folds} {...ticks} />
      {sheet.unreadFields.length > 0 && (
        <FoldingSection title="Not read" count={sheet.unreadFields.length} folds={folds}>
          <p className="muted small">These fields of the PDF are missing or hold something unexpected (N is any number). Look them up on the sheet itself.</p>
          <ul className="cs-unread">
            {sheet.unreadFields.map((field) => (
              <li key={field}>{field}</li>
            ))}
          </ul>
        </FoldingSection>
      )}
    </article>
  )
}

/** A part of the sheet under its bar. The one the DM opens scrolls into view, as in the Turn box. */
function FoldingSection({ title, count, folds, children }: { title: SheetFold; count?: number; folds: SheetFolds; children: ReactNode }) {
  const open = folds.isOpen(title)
  const ref = useRef<HTMLElement>(null)
  const clicked = useRef(false)
  useLayoutEffect(() => {
    if (open && clicked.current) ref.current?.scrollIntoView({ block: 'nearest' })
    clicked.current = false
  }, [open])
  const fold = () => {
    clicked.current = true
    folds.toggle(title)
  }
  return (
    <section ref={ref} className="sb-section" aria-label={title}>
      <h4>
        <FoldBar title={title} count={count} open={open} onFold={fold} />
      </h4>
      {open && <div className="cs-section-body">{children}</div>}
    </section>
  )
}

/** The dot before a proficient save or skill, a diamond with expertise; the same room without either, so names line up. */
function Mark({ proficient, expertise = false }: { proficient: boolean; expertise?: boolean }) {
  const label = expertise ? 'expertise' : proficient ? 'proficient' : null
  return (
    <span className="cs-mark" {...(label ? { role: 'img', 'aria-label': label, title: label } : {})}>
      {expertise ? '◆' : proficient ? '●' : ''}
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

/** What the PC always has by why it has it, then what a prepared caster picks from, folded. */
function Spells({ spells: { known, canPrepare }, folds, ...ticks }: { spells: SheetSpells; folds: SheetFolds } & Ticks) {
  if (!known.length && !canPrepare.length) return null
  const groups = SPELL_GROUPS.map((group) => ({ group, spells: known.filter((s) => s.group === group) })).filter(({ spells }) => spells.length)
  return (
    <FoldingSection title="Spells" count={known.length + canPrepare.length} folds={folds}>
      {groups.map(({ group, spells }) => (
        <div key={group}>
          <h5>{GROUP_TITLES[group]}</h5>
          <SpellLevels spells={spells} levels={group !== 'cantrip'} />
        </div>
      ))}
      {canPrepare.length > 0 && <CanPrepare spells={canPrepare} open={folds.isOpen('Can prepare')} onFold={() => folds.toggle('Can prepare')} {...ticks} />}
    </FoldingSection>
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

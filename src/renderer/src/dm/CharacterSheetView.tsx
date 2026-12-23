// A PC's Character Sheet (#277) as the DM reads it in the Detail window: read-only, laid out like a Stat Block.
import type { ReactNode } from 'react'
import { SPELL_GROUPS, type CharacterSheet, type SheetAttack, type SheetSpell, type SheetSpellGroup, type SheetSpells } from '../../../core/characterSheet'
import { formatBonus } from '../../../core/library'

const GROUP_TITLES: Record<SheetSpellGroup, string> = {
  cantrip: 'Cantrips',
  'always-prepared': 'Always prepared',
  race: 'Race',
  feat: 'Feats',
  item: 'Items',
  known: 'Known',
}

/** What the sheet leaves blank. */
const BLANK = '–'
const plain = (value: string | number | null) => (value === null || value === '' ? BLANK : String(value))
const bonus = (value: number | null) => (value === null ? BLANK : formatBonus(value))
const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n] ?? 'th'}`

export function CharacterSheetView({ pcName, sheet }: { pcName: string; sheet: CharacterSheet }) {
  const { header: h, abilities, skills, attacks, classFeatures, feats, limitedFeatures, spells } = sheet.data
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
      )}
      {skills.length > 0 && (
        <Section title="Skills">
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
        </Section>
      )}
      {attacks.length > 0 && (
        <Section title="Attacks">
          {attacks.map((a, i) => (
            <Entry key={i} name={a.name} note={attackLine(a)} text={a.description} />
          ))}
        </Section>
      )}
      {classFeatures && (
        <Section title="Class features">
          <p className="sb-notes">{classFeatures}</p>
        </Section>
      )}
      {feats.length > 0 && (
        <Section title="Feats">
          {feats.map((f, i) => (
            <Entry key={i} name={f.name} note={f.note} text={f.description} />
          ))}
        </Section>
      )}
      {limitedFeatures.length > 0 && (
        <Section title="Limited use">
          <table className="cs-table" aria-label="Limited-use features">
            <thead>
              <tr>
                <th>Feature</th>
                <th>Uses</th>
                <th>Back after</th>
              </tr>
            </thead>
            <tbody>
              {limitedFeatures.map((f, i) => (
                <tr key={i}>
                  <th scope="row">{f.name}</th>
                  <td>{plain(f.uses)}</td>
                  <td>{plain(f.recovery)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}
      <Spells spells={spells} />
      {sheet.unreadFields.length > 0 && (
        <Section title="Not read">
          <p className="muted small">These fields of the PDF are missing or hold something unexpected (N is any number). Look them up on the sheet itself.</p>
          <ul className="cs-unread">
            {sheet.unreadFields.map((field) => (
              <li key={field}>{field}</li>
            ))}
          </ul>
        </Section>
      )}
    </article>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="sb-section" aria-label={title}>
      <h4>{title}</h4>
      {children}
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

/** "+5 to hit · 1d6+2 Bludgeoning · Melee"; a save stays as the sheet has it, "DC 15". */
function attackLine({ toHit, damage, damageType, range }: SheetAttack): string {
  const hit = toHit && /^[+\-−]?\d/.test(toHit) ? `${toHit} to hit` : toHit
  return [hit, [damage, damageType].filter(Boolean).join(' '), range].filter(Boolean).join(' · ')
}

/** The spell slots, then what the PC always has by why it has it, then what a prepared caster picks from, folded. */
function Spells({ spells: { slots, known, canPrepare } }: { spells: SheetSpells }) {
  if (!slots.length && !known.length && !canPrepare.length) return null
  const groups = SPELL_GROUPS.map((group) => ({ group, spells: known.filter((s) => s.group === group) })).filter(({ spells }) => spells.length)
  return (
    <Section title="Spells">
      {slots.length > 0 && (
        <ul className="cs-slots" aria-label="Spell slots">
          {slots.map(({ level, total }) => (
            <li key={level}>
              <span className="muted">{ordinal(level)}</span>
              {total}
            </li>
          ))}
        </ul>
      )}
      {groups.map(({ group, spells }) => (
        <div key={group}>
          <h5>{GROUP_TITLES[group]}</h5>
          <SpellLevels spells={spells} levels={group !== 'cantrip'} />
        </div>
      ))}
      {canPrepare.length > 0 && (
        <details className="cs-can-prepare">
          <summary>Can prepare ({canPrepare.length})</summary>
          <SpellLevels spells={canPrepare} levels />
        </details>
      )}
    </Section>
  )
}

/** One line per spell level, lowest first and unknown last. */
function SpellLevels({ spells, levels }: { spells: SheetSpell[]; levels: boolean }) {
  const found = [...new Set(spells.map((s) => s.level))].sort((a, b) => (a ?? Infinity) - (b ?? Infinity))
  return found.map((level) => (
    <p key={level} className="cs-spells">
      {levels && <span className="muted">{level === null ? 'Level ?' : level === 0 ? 'Cantrip' : ordinal(level)} </span>}
      {spells.filter((s) => s.level === level).map((s) => s.name).join(', ')}
    </p>
  ))
}

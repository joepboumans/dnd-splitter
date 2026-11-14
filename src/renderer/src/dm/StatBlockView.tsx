import { Fragment } from 'react'
import { ABILITIES, abilityModifier, formatBonus, type FeatureSection, type StatBlock, type StatBlockFeature } from '../../../core/library'

export const SIZE_NAMES: Record<StatBlock['size'], string> = {
  tiny: 'Tiny',
  small: 'Small',
  medium: 'Medium',
  large: 'Large',
  huge: 'Huge',
  gargantuan: 'Gargantuan',
}

const ABILITY_NAMES = { str: 'STR', dex: 'DEX', con: 'CON', int: 'INT', wis: 'WIS', cha: 'CHA' } as const
const SAVE_NAMES = { str: 'Str', dex: 'Dex', con: 'Con', int: 'Int', wis: 'Wis', cha: 'Cha' } as const

const SECTION_TITLES: Record<Exclude<FeatureSection, 'traits'>, string> = {
  actions: 'Actions',
  bonusActions: 'Bonus Actions',
  reactions: 'Reactions',
  legendaryActions: 'Legendary Actions',
  lairActions: 'Lair Actions',
}

/** A Stat Block laid out as a 5e stat block: header, defences, ability scores, details, then each section. */
export function StatBlockView({ statBlock, imageUrl }: { statBlock: StatBlock; imageUrl?: string | null }) {
  const s = statBlock
  const saves = s.savingThrows && Object.entries(s.savingThrows)
  const skills = s.skills && Object.entries(s.skills)
  const details: [string, string | undefined][] = [
    ['Saving Throws', saves?.length ? saves.map(([a, b]) => `${SAVE_NAMES[a as keyof typeof SAVE_NAMES]} ${formatBonus(b!)}`).join(', ') : undefined],
    ['Skills', skills?.length ? skills.map(([name, b]) => `${name} ${formatBonus(b)}`).join(', ') : undefined],
    ['Damage Vulnerabilities', s.damageVulnerabilities],
    ['Damage Resistances', s.damageResistances],
    ['Damage Immunities', s.damageImmunities],
    ['Condition Immunities', s.conditionImmunities],
    ['Senses', s.senses],
    ['Languages', s.languages],
    ['Challenge', s.challenge],
  ]
  const shownDetails = details.filter(([, value]) => value)
  return (
    <article className="stat-block" aria-label={`${s.name} Stat Block`}>
      <header className="sb-header">
        {imageUrl && <img className="token-image" src={imageUrl} alt="" />}
        <div>
          <h3>{s.name}</h3>
          <p className="sb-type">
            {SIZE_NAMES[s.size]}
            {s.type ? ` ${s.type}` : ''}
          </p>
        </div>
      </header>
      <hr />
      <dl className="sb-defences">
        <Line label="Armor Class" value={`${s.ac}${s.acNote ? ` (${s.acNote})` : ''}`} />
        <Line label="Hit Points" value={`${s.hp}${s.hpFormula ? ` (${s.hpFormula})` : ''}`} />
        <Line label="Speed" value={s.speed} />
      </dl>
      {s.abilities && (
        <>
          <hr />
          <table className="sb-abilities" aria-label="Ability scores">
            <thead>
              <tr>
                {ABILITIES.map((a) => (
                  <th key={a}>{ABILITY_NAMES[a]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                {ABILITIES.map((a) => (
                  <td key={a}>
                    {s.abilities![a]} <span className="sb-mod">({formatBonus(abilityModifier(s.abilities![a]))})</span>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </>
      )}
      {shownDetails.length > 0 && (
        <>
          <hr />
          <dl className="sb-details">
            {shownDetails.map(([label, value]) => (
              <Line key={label} label={label} value={value!} />
            ))}
          </dl>
        </>
      )}
      {s.traits?.length ? (
        <>
          <hr />
          <Features features={s.traits} section="traits" />
        </>
      ) : null}
      {(['actions', 'bonusActions', 'reactions', 'legendaryActions', 'lairActions'] as const).map((section) =>
        s[section]?.length ? (
          <section key={section} className={`sb-section sb-${section}`} aria-label={SECTION_TITLES[section]}>
            <h4>{SECTION_TITLES[section]}</h4>
            {section === 'legendaryActions' && (
              <p className="sb-intro">
                Can take {s.legendaryActionsPerRound ?? 3} legendary actions, choosing from the options below. Only one legendary action option can be used
                at a time and only at the end of another creature's turn. Spent legendary actions are regained at the start of its turn.
              </p>
            )}
            <Features features={s[section]!} section={section} />
          </section>
        ) : null,
      )}
      {s.text && (
        <section className="sb-section" aria-label="Notes">
          <h4>Notes</h4>
          <p className="sb-notes">{s.text}</p>
        </section>
      )}
    </article>
  )
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="sb-line">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}

/** A section's features; an attack's "Melee Weapon Attack:" lead-in is set apart so attacks read at a glance. */
function Features({ features, section }: { features: StatBlockFeature[]; section: FeatureSection }) {
  return (
    <>
      {features.map((feature, i) => {
        const attack = /^((?:Melee|Ranged)(?: or Ranged)? (?:Weapon|Spell) Attack:)\s*(.*)$/s.exec(feature.text)
        return (
          <p key={i} className={`sb-feature sb-feature-${section}${attack ? ' sb-attack' : ''}${/^Legendary/i.test(feature.name) ? ' sb-legendary' : ''}`}>
            <strong className="sb-feature-name">{feature.name}.</strong>{' '}
            {attack ? (
              <Fragment>
                <em className="sb-attack-kind">{attack[1]}</em> {attack[2]}
              </Fragment>
            ) : (
              feature.text
            )}
          </p>
        )
      })}
    </>
  )
}

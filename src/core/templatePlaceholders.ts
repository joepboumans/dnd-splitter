/**
 * The placeholders of a Feature Template (ADR-0019) and the check loading runs on them. Kept apart from the scaling
 * engine so the Library Schema can check templates without depending on it.
 */

export const PLACEHOLDER = /\{(atk|mod|dc|dmg|pb|name)(?::([^}]*))?\}/g

/**
 * Damage such as `1d6+str` as a stat block writes it, "5 (1d6 + 2)": the average (at least 1) and then the dice with
 * the summed modifier. Dice never scale. Null when a part is neither dice, an ability nor a number.
 */
export function damageText(arg: string, mod: (ability: string) => number): string | null {
  const dice: string[] = []
  let average = 0
  let bonus = 0
  for (const part of arg.split('+').map((p) => p.trim().toLowerCase())) {
    const roll = /^(\d+)d(\d+)$/.exec(part)
    if (roll) {
      dice.push(part)
      average += (Number(roll[1]) * (Number(roll[2]) + 1)) / 2
    } else if (/^-?\d+$/.test(part)) bonus += Number(part)
    else if (ABILITY_ARGS.includes(part)) bonus += mod(part)
    else return null
  }
  if (!dice.length) return null
  const formula = `${dice.join(' + ')}${bonus > 0 ? ` + ${bonus}` : bonus < 0 ? ` - ${-bonus}` : ''}`
  return `${Math.max(1, Math.floor(average + bonus))} (${formula})`
}

/** What is wrong with the first bad placeholder in a template, or null when all are fine. Other braces are kept as text. */
export function templateProblem(template: string): string | null {
  for (const match of template.matchAll(PLACEHOLDER)) {
    const [whole, kind, arg] = match
    if (kind === 'pb' || kind === 'name') {
      if (arg !== undefined) return `"${whole}" takes nothing after "${kind}"`
    } else if (kind === 'dmg') {
      if (arg === undefined || damageText(arg, () => 0) === null) return `"${whole}" needs dice and an ability, such as {dmg:1d6+str}`
    } else if (arg === undefined || !ABILITY_ARGS.includes(arg.trim().toLowerCase()))
      return `"${whole}" needs an ability: str, dex, con, int, wis, cha or finesse`
  }
  return null
}

/** What may stand for an ability in a placeholder: one of the six, or `finesse` for the higher of Str and Dex. */
export const ABILITY_ARGS: readonly string[] = ['str', 'dex', 'con', 'int', 'wis', 'cha', 'finesse']

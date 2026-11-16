/**
 * Feature Templates in the Stat Block editor's form (ADR-0019): what the form scales with, and the form with every
 * templated Feature filled in again.
 */
import { canScale, fillTemplate, type ScalingSource } from './featureTemplates'
import { ABILITIES, FEATURE_SECTIONS, type AbilityScores } from './library'
import type { StatBlockDraft } from './statBlockDraft'

/** What the editor's form scales with: its name, its six ability scores once all are whole numbers from 1 to 30, its challenge. */
export function scalingSourceOfDraft(draft: StatBlockDraft): ScalingSource {
  const scores = ABILITIES.map((a) => draft.abilities[a].trim())
  const complete = scores.every((s) => /^\d+$/.test(s) && Number(s) >= 1 && Number(s) <= 30)
  return {
    name: draft.name,
    challenge: draft.challenge,
    ...(complete ? { abilities: Object.fromEntries(ABILITIES.map((a, i) => [a, Number(scores[i])])) as AbilityScores } : {}),
  }
}

/**
 * The draft with the text of every templated Feature filled in again from its name, ability scores and challenge
 * (ADR-0019). Without those, each keeps its last filled-in text. Plain Features are never touched.
 */
export function rescaleDraft(draft: StatBlockDraft): StatBlockDraft {
  const source = scalingSourceOfDraft(draft)
  if (!canScale(source)) return draft
  const next = { ...draft }
  for (const section of FEATURE_SECTIONS)
    next[section] = draft[section].map((f) => {
      if (!f.template) return f
      const text = fillTemplate(f.template, source)
      return text === null || text === f.text ? f : { ...f, text }
    })
  return next
}

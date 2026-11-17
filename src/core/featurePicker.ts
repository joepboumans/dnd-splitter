/**
 * The Stat Block editor's "Add from Library…" picker (ADR-0019): every Feature in the Library and the DM's own
 * Feature Templates, grouped by name and then by version (the same text once the numbers are taken out), most used
 * first, each ready to be scaled to the monster being edited.
 */
import type { FeatureEffect } from './areaEffects'
import { canScale, fillTemplate, parseFeatureVersion, strOrDexShown, type FeatureSource, type ParsedTemplate, type ScalingSource } from './featureTemplates'
import { FEATURE_SECTIONS, type StatBlock, type StatBlockFeature } from './library'
import type { LibraryFeatureTemplate } from './libraryFeatureTemplates'

/** One version of a Feature: the same wording, numbers aside, on one or more Stat Blocks, or one hand-made template. */
export interface PickerVersion {
  name: string
  /** Such as "Bite · 1d6 piercing · 14 monsters". */
  label: string
  /** How many Stat Blocks have it; 0 for a hand-made template. */
  count: number
  /** The wording of the first Stat Block that has it, copied when it cannot be scaled. */
  sourceText: string
  effect?: FeatureEffect
  /** The hand-made template's place in the `featureTemplates` list, when it is one. */
  handMade?: number
  /** Its template: worked out from the Stat Blocks that have it, or the hand-made one. */
  parsed: ParsedTemplate
}

export interface PickerGroup {
  name: string
  /** How many Stat Blocks have a Feature of this name. */
  count: number
  versions: PickerVersion[]
}

/**
 * The text with every number (and its sign) and the monster's name taken out: equal for two Features of one version,
 * so "reach 5 ft." and "reach 10 ft.", or "1d6" and "2d8", do not make two versions.
 */
function versionKey(text: string, name: string): string {
  const lower = text.toLowerCase().replace(/−/g, '-')
  const named = name.trim() ? lower.split(`the ${name.trim().toLowerCase()}`).join('{name}') : lower
  return named.replace(/[+-]?\s?\d+/g, '#').trim()
}

/** A short line telling versions apart: its first damage, such as "1d6 piercing", else the start of its text. */
function summary(text: string): string {
  const damage = /\((\d+d\d+)[^)]*\)\s+(\w+) damage/.exec(text)
  if (damage) return `${damage[1]} ${damage[2]}`
  if (text.length <= 50) return text
  const cut = text.slice(0, 50)
  return `${cut.slice(0, cut.lastIndexOf(' ') > 20 ? cut.lastIndexOf(' ') : 50).replace(/[,;:]$/, '')}…`
}

const plural = (n: number) => `${n} monster${n === 1 ? '' : 's'}`

/**
 * The picker's list for a search (names and text, ignoring case; empty shows everything): Features of every Stat
 * Block and the hand-made templates, grouped by name, the most used names and versions first. Hand-made templates
 * come first in their group, and groups with one made for `section` come first of all.
 */
export function pickerGroups(statBlocks: StatBlock[], templates: LibraryFeatureTemplate[], query: string, section?: string): PickerGroup[] {
  const needle = query.trim().toLowerCase()
  const matches = (name: string, text: string) => !needle || name.toLowerCase().includes(needle) || text.toLowerCase().includes(needle)
  const groups = new Map<string, { name: string; handMade: PickerVersion[]; forSection: boolean; versions: Map<string, { feature: StatBlockFeature; members: StatBlock[] }> }>()
  const groupOf = (name: string) => {
    const key = name.trim().toLowerCase()
    let group = groups.get(key)
    if (!group) groups.set(key, (group = { name: name.trim(), handMade: [], forSection: false, versions: new Map() }))
    return group
  }

  for (const template of templates) {
    if (!matches(template.name, template.template)) continue
    const group = groupOf(template.name)
    group.forSection ||= template.section === section
    group.handMade.push({
      name: template.name,
      label: `${template.name} · your template`,
      count: 0,
      sourceText: template.template,
      ...(template.effect ? { effect: template.effect } : {}),
      handMade: template.index,
      parsed: { kind: 'scaled', template: template.template },
    })
  }
  for (const statBlock of statBlocks)
    for (const s of FEATURE_SECTIONS)
      for (const feature of statBlock[s] ?? []) {
        if (!matches(feature.name, feature.text)) continue
        const group = groupOf(feature.name)
        const key = versionKey(feature.text, statBlock.name)
        const version = group.versions.get(key)
        if (version) {
          version.members.push(statBlock)
          if (!version.feature.effect && feature.effect) version.feature = { ...version.feature, effect: feature.effect }
        } else group.versions.set(key, { feature, members: [statBlock] })
      }

  return [...groups.values()]
    .map((group) => {
      const sourcesOf = ({ feature, members }: { feature: StatBlockFeature; members: StatBlock[] }): FeatureSource[] =>
        members.map((m) => ({ text: featureText(m, feature.name, versionKey(feature.text, members[0].name)), source: m }))
      // A Str and Dex tie is settled by any Stat Block with a Feature of this name, whatever its version.
      let tieBreak: { shown: ReturnType<typeof strOrDexShown> } | undefined
      const groupTieBreak = () => (tieBreak ??= { shown: strOrDexShown([...group.versions.values()].flatMap(sourcesOf)) }).shown
      const versions = [...group.versions.values()]
        .sort((a, b) => b.members.length - a.members.length)
        .map((version): PickerVersion => {
          const { feature, members } = version
          let parsed: ParsedTemplate | undefined
          return {
            name: group.name,
            label: `${group.name} · ${summary(feature.text)} · ${plural(members.length)}`,
            count: members.length,
            sourceText: feature.text,
            ...(feature.effect ? { effect: feature.effect } : {}),
            // Worked out only when shown or picked: the Library can hold thousands of Features.
            get parsed() {
              return (parsed ??= parseFeatureVersion(sourcesOf(version), groupTieBreak()))
            },
          }
        })
      return { name: group.name, forSection: group.forSection, count: versions.reduce((n, v) => n + v.count, 0), versions: [...group.handMade, ...versions] }
    })
    .sort((a, b) => Number(b.forSection) - Number(a.forSection) || b.count - a.count || a.name.localeCompare(b.name))
    .map(({ name, count, versions }) => ({ name, count, versions }))
}

/** The text of a Stat Block's Feature of this name and version. */
function featureText(statBlock: StatBlock, name: string, key: string): string {
  for (const s of FEATURE_SECTIONS)
    for (const f of statBlock[s] ?? []) if (f.name.trim().toLowerCase() === name.trim().toLowerCase() && versionKey(f.text, statBlock.name) === key) return f.text
  return ''
}

/**
 * The Feature a picked version adds to the monster being edited: its own copy of the template, filled in from the
 * monster (or, while it cannot be scaled, the source wording), with the version's `effect`. A version that is not
 * scaled is copied as written.
 */
export function featureFromVersion(version: PickerVersion, source: ScalingSource): StatBlockFeature {
  const effect = version.effect ? { effect: version.effect } : {}
  const parsed = version.parsed
  if (parsed.kind !== 'scaled') return { name: version.name, text: version.sourceText, ...effect }
  return { name: version.name, text: fillTemplate(parsed.template, source) ?? version.sourceText, template: parsed.template, ...effect }
}

/**
 * Whether a version can be added to the monster being edited now. A hand-made template has no wording of its own to
 * fall back on, so it waits until the monster has ability scores and a challenge; `text` is always finished wording.
 */
export function canPick(version: PickerVersion, source: ScalingSource): boolean {
  return version.handMade === undefined || canScale(source)
}

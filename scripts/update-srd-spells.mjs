// Regenerates src/core/srdSpellAreas.json, the built-in SRD 5.1 spell table that Effect Markers placed from a Stat
// Block fall back on (ADR-0013). It keeps only the spells with an area, and of each only what an Effect Marker needs:
// name, shape, size, line width, damage type and duration. The app imports the JSON at build time and never goes
// online for it.
//
// Source: 5e-bits/5e-database (MIT), whose SRD content is under the OGL 1.0a; see THIRD_PARTY_NOTICES.md.
//
//   node scripts/update-srd-spells.mjs                 # downloads the source file
//   node scripts/update-srd-spells.mjs <spells.json>   # reads a copy you downloaded yourself
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const SOURCE = 'https://raw.githubusercontent.com/5e-bits/5e-database/main/src/2014/en/5e-SRD-Spells.json'
const OUT = fileURLToPath(new URL('../src/core/srdSpellAreas.json', import.meta.url))

async function readSource(path) {
  if (path) return JSON.parse(await readFile(path, 'utf8'))
  const response = await fetch(SOURCE)
  if (!response.ok) throw new Error(`Download failed: ${response.status} ${response.statusText}`)
  return response.json()
}

/** The width of a line spell, in feet, when its description gives one ("100 feet long and 5 feet wide"). */
function lineWidth(spell) {
  const match = /(\d+) (?:feet|foot) wide/i.exec((spell.desc ?? []).join(' '))
  return match ? Number(match[1]) : 5
}

/**
 * Where the source's area disagrees with the spell's own description. Flame Strike gives the cylinder's height (40)
 * where every other cylinder gives its radius; its text says "10-foot-radius, 40-foot-high cylinder".
 */
const CORRECTIONS = { 'Flame Strike': { size: 10 } }

function trim(spell) {
  const { type, size } = { ...spell.area_of_effect, ...CORRECTIONS[spell.name] }
  const damageType = Array.isArray(spell.damage) ? spell.damage[0]?.damage_type?.index : spell.damage?.damage_type?.index
  return {
    name: spell.name,
    shape: type,
    size,
    ...(type === 'line' ? { width: lineWidth(spell) } : {}),
    ...(damageType ? { damageType } : {}),
    duration: spell.duration,
  }
}

const spells = (await readSource(process.argv[2]))
  .filter((s) => s.area_of_effect)
  .map(trim)
  .sort((a, b) => a.name.localeCompare(b.name))

const header = {
  source: SOURCE,
  licence: 'Spell data from 5e-bits/5e-database (MIT). SRD 5.1 content (c) Wizards of the Coast, under the OGL 1.0a; see THIRD_PARTY_NOTICES.md.',
}
// One spell per line, so a regenerated table diffs line by line.
const body = spells.map((s) => `    ${JSON.stringify(s)}`).join(',\n')
await writeFile(OUT, `{\n  "_about": ${JSON.stringify(header)},\n  "spells": [\n${body}\n  ]\n}\n`)
console.log(`Wrote ${spells.length} spells to ${OUT}`)

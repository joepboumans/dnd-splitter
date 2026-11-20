# Spell data in 5etools, Open5e and Improved Initiative

Research for #152 (part of #141), feeding the decision in #153. Gathered 2026-11-20 from the live data and source
code linked below. Counts were computed over the full downloads; "area" means a shape the Library Spell can hold
(`sphere`, `cone`, `line`, `cube`, `cylinder`, see `docs/library-schema.md#spells`).

## Summary

| | 5etools | Open5e v2 `/spells/` | Open5e v1 `/spells/` | Improved Initiative |
| --- | --- | --- | --- | --- |
| Shape | Tag only (`areaTags`), no size | `shape_type` | prose only | prose only |
| Size | `range` for self-centred areas (cone, line, radius, ...); otherwise prose | `shape_size` + `shape_size_unit` | prose | prose |
| Line width | prose | none (prose) | prose | prose |
| Damage type | `damageInflict` list | `damage_types` list | prose | prose |
| Duration | structured (`duration[]` with type, amount, unit, `concentration`) | `duration` enum string + `concentration` bool | string such as `"Up to 1 minute"` + `concentration` | free string `Duration` |
| Spells with a structured area | ~23% have a shape tag; ~20% shape + size by range or a text regex; ~6% fully structured | 10% overall; 15% of SRD 5.1, 15% of SRD 5.2 | 0% | 0% |

The app's built-in SRD 5.1 table (`src/core/srdSpellAreas.json`, from 5e-bits/5e-database) holds 88 of the 319 SRD
5.1 spells (28%); Open5e v2 marks only 49 of the same 319 with a shape. Every source misses some areas that the
others or the text have.

## 5etools

Source: [`data/spells/`](https://github.com/5etools-mirror-3/5etools-src/tree/main/data/spells) in 5etools-src
(one file per book, listed in `index.json`; 1,038 spells across 19 files, PHB 361, XPHB 391). Schema:
[`schema/brew/spells/spells.json`](https://github.com/TheGiddyLimit/5etools-utils/blob/master/schema/brew/spells/spells.json)
in 5etools-utils.

Fields present (count of 1,038): `name`, `source`, `page`, `level`, `school`, `time`, `range`, `components`,
`duration`, `entries` (all); `miscTags` 796, `areaTags` 643, `savingThrow` 442, `damageInflict` 411,
`entriesHigherLevel` 388, `srd52` 339, `srd` 319, `conditionInflict` 193, `spellAttack` 72, `scalingLevelDice` 42,
`reprintedAs` 389, plus fluff/meta/resist/immune tags.

- **Shape**: `areaTags`, a list of codes. Schema: "C Cube, E Emanation, H Hemisphere, L Line, MT Multiple Targets,
  N Cone, Q Square, R Circle, ST Single Target, S Sphere, W Wall, Y Cylinder", "only the effects of the spell cast at
  its base level". A tag carries no size. Counts: ST 324, S 119, MT 89, C 44, Y 23, W 22, N 21, Q 13, L 12, R 5, E 4,
  H 1.
- **Size**: `range` is `{ type, distance: { type, amount } }` where `type` is one of `point`, `line`, `cube`, `cone`,
  `emanation`, `radius`, `sphere`, `hemisphere`, `cylinder`, `special`. For self-centred areas the shape and size are
  here: Lightning Bolt is `{ "type": "line", "distance": { "type": "feet", "amount": 100 } }`. For spells cast at a
  point (942 of 1,038, Fireball included) `range` is the casting range, and the area size is only in `entries` text
  ("a 20-foot-radius sphere centered on that point").
- **Width**: not structured; Lightning Bolt's "5 feet wide" is only in the text.
- **Damage type**: `damageInflict`, lower-case 5e damage types (`["fire"]`). Can list several (Spirit Guardians XPHB:
  `["necrotic", "radiant"]`).
- **Duration**: `duration` list of `{ type: instant | timed | permanent | special, duration: { type, amount },
  concentration }`, e.g. Wall of Fire `[{ "type": "timed", "duration": { "type": "minute", "amount": 1 },
  "concentration": true }]`. Easily rendered to "Up to 1 minute".
- **Text**: `entries` uses 5etools tags (`{@damage 8d6}`, `{@variantrule Emanation [Area of Effect]|XPHB|Emanation}`),
  which the existing 5etools converter already strips for monsters.
- **Share with an area**: 235 spells (23%) have a shape tag other than ST/MT/W; of those 63 have the size in `range`,
  and 212 (20% of all) get a size from `range` or a simple "N-foot radius/cone/line/cube..." regex on the text.
  PHB: 81 shaped, 73 sized. XPHB: 91 shaped, 84 sized. Walls (W, 22) do not fit any Library shape.
- **Names**: 387 names appear in more than one source, mostly PHB/XPHB reprints (`reprintedAs`), so name alone is not
  a key; `name` + `source` is.
- **Licensing**: the data is transcribed from WotC books. Only spells flagged `srd: true` (319, SRD 5.1) or
  `srd52: true` (339, SRD 5.2) are open content; the rest is copyrighted. Reading a file the DM supplies is fine
  (as for monsters); the app must not bundle or download non-SRD 5etools data.

## Open5e

Sources: live API [`/v2/spells/`](https://api.open5e.com/v2/spells/) (1,955 spells in 10 documents) and
[`/v1/spells/`](https://api.open5e.com/v1/spells/) (1,435 spells); model
[`api_v2/models/spell.py`](https://github.com/open5e/open5e-api/blob/staging/api_v2/models/spell.py) and
[`api_v2/models/enums.py`](https://github.com/open5e/open5e-api/blob/staging/api_v2/models/enums.py).

### v2

Fields: `key`, `name`, `desc`, `higher_level`, `level`, `school {name,key}`, `classes`, `document {key, name,
publisher, gamesystem, ...}`, `casting_time`, `reaction_condition`, `range`, `range_text`, `range_unit`, `ritual`,
`verbal`, `somatic`, `material`, `material_specified`, `material_cost`, `material_consumed`, `target_type`,
`target_count`, `saving_throw_ability`, `attack_roll`, `damage_roll`, `damage_types`, `duration`, `concentration`,
`shape_type`, `shape_size`, `shape_size_unit`, `casting_options[]` (per slot level: `damage_roll`, `target_count`,
`duration`, `range`, `concentration`, `shape_size`, `desc`), `crossreferences`.

- **Shape**: `shape_type`, enum `cone`, `cube`, `cylinder`, `line`, `sphere` (exactly the Library's five) or null.
- **Size**: `shape_size` number + `shape_size_unit` (`"feet"`). Fireball: `sphere`, `20`, `feet`.
- **Width**: no field. Line spells need the text or a default of 5.
- **Damage type**: `damage_types` list (`["fire"]`), set on 462 of 1,955.
- **Duration**: `duration` from a fixed enum (`"instantaneous"`, `"1 minute"`, `"10 minutes"`, ...), lower-case, with
  concentration as a separate `concentration` boolean, so "Up to 1 minute" has to be rebuilt from both.
- **Share with an area**: `shape_type` set on 204 of 1,955 (10%); SRD 5.1 49/319, SRD 5.2 52/339, Deep Magic 43/515,
  A5E Adventurer's Guide 11/371. Coverage is patchy even in the SRD: Lightning Bolt, Spirit Guardians, Moonbeam and
  Wall of Fire have `shape_type: null` while their text names the area. A text regex finds an area in 327 (17%).
  Of the app's 88 SRD 5.1 areas, Open5e v2 has a shape for 41; 47 are only in text there.
- **Names**: 324 of 1,319 distinct names occur in more than one document (SRD 5.1 and 5.2 share 317), so a name
  matches an SRD spell often; `key` (`srd_fireball`) is unique.
- **Licensing** (from `/v2/documents/`): SRD 5.1 is CC-BY-4.0 and OGL 1.0a, SRD 5.2 CC-BY-4.0, A5E CC-BY-4.0 + OGL,
  Kobold Press books (Deep Magic, Tome of Heroes, Warlock Zine) OGL 1.0a. Attribution can follow the existing
  `source` pattern, e.g. `"SRD 5.1 · CC-BY-4.0, via Open5e"` (ADR-0021).

### v1

Fields: `slug`, `name`, `desc`, `higher_level`, `page`, `range`, `target_range_sort`, `components`,
`requires_verbal/somatic/material_components`, `material`, `ritual`/`can_be_cast_as_ritual`, `duration`,
`concentration`/`requires_concentration`, `casting_time`, `level`/`level_int`/`spell_level`, `school`, `dnd_class`,
`spell_lists`, `archetype`, `circles`, `document__slug`, `document__title`, `document__license_url`, `document__url`.
No shape, size or damage-type field; area and damage type are prose only. `duration` reads like the Library's
(`"Up to 1 minute"`, `"Instantaneous"`).

## Improved Initiative

Source: [`common/Spell.ts`](https://github.com/cynicaloptimist/improved-initiative/blob/development/common/Spell.ts) and
[`client/Utility/Store.ts`](https://github.com/cynicaloptimist/improved-initiative/blob/development/client/Utility/Store.ts).

- **Exports include spells**: yes. `Store.SupportedLists` is `Creatures`, `Spells`, `PersistentCharacters`,
  `SavedEncounters`; `GetAllKeyPairs` (the "export all data" file) writes every entry as `Spells.<id>`, and
  `ExportListings` can export a `Spells` list alone (`{ "Spells": [ids], "Spells.<id>": {...} }`). Only spells saved
  in the user's own storage are in it; the built-in Open5e spells are served by the server
  ([`server/configureOpen5eContent.ts`](https://github.com/cynicaloptimist/improved-initiative/blob/development/server/configureOpen5eContent.ts),
  fetched from Open5e v1) and are not exported.
- **Fields**: `Id`, `Version`, `Name`, `Path`, `Source`, `Level`, `School`, `CastingTime`, `Range`, `Components`,
  `Duration`, `Classes`, `Description`, `Ritual`. All free strings apart from `Level`, `Classes`, `Ritual`.
- **Shape, size, width, damage type**: none; only `Description` prose. **Duration**: free string (`Duration`).
- **Share with an area**: 0% structured; an area can only come from parsing `Description`.

## Compared with the Library Spell

Library Spell (ADR-0022, `docs/library-schema.md#spells`): `id`, `name`, `shape`, `size`, `width?`, `damageType?`,
`duration?`, `text?`; `shape` and `size` required.

| Library field | 5etools | Open5e v2 | Open5e v1 | Improved Initiative |
| --- | --- | --- | --- | --- |
| `name` | `name` | `name` | `name` | `Name` |
| `shape` | `areaTags` S/N/L/C/Y (Q, R, H, E need mapping; W none) or `range.type` | `shape_type` | text | text |
| `size` | `range.distance.amount` (self areas) or text | `shape_size` | text | text |
| `width` | text | text | text | text |
| `damageType` | `damageInflict[0]` | `damage_types[0]` | text | text |
| `duration` | render `duration[]` | `duration` + `concentration` | `duration` | `Duration` |
| `text` | `entries` (tags stripped) | `desc` | `desc` | `Description` |
| (source) | `source` + `page` | `document` | `document__title` | `Source` |

Nothing maps to the Library's `id`; the app makes it from the name. The Library Spell has no `source` field yet,
unlike Stat Blocks (ADR-0023).

## Existing converters

`src/core/converters/` holds one `LibraryConverter` per format (`fivetools.ts`, `open5e.ts`, `improvedInitiative.ts`,
registered in `index.ts`). The interface in `converter.ts` is Stat Block only: `importFile(text)` returns
`ConvertedEntry[]` each with an optional `statBlock`, and `exportFile(statBlocks)`. Spell import needs either a
parallel entry kind (e.g. `spell?: Spell` on `ConvertedEntry`, `exportFile` taking Spells) or a second interface.
Each converter already recognises its format's envelope: 5etools `{ "monster": [...] }` (spells come as
`{ "spell": [...] }`), Open5e bare list or `{ results }` page, Improved Initiative `Creatures.<id>` keys (spells are
`Spells.<id>`, currently ignored on purpose). `src/core/open5eWeb.ts` downloads Open5e documents through v2 and could
fetch `/v2/spells/?document__key=...` the same way. The tag-stripping in `fivetools.ts` and the area regex used for
feature text (`docs/library-schema.md#area-effects`) can be reused for prose areas.

## Implications for #153

- **Missing areas**: structured area data is the exception (Open5e v2 10%, 5etools shape tags 23% but sizes often
  only in text, v1 and Improved Initiative none). Requiring `shape` + `size` from fields alone would drop most
  area spells; parsing the text (as the app already does for feature text) roughly doubles Open5e coverage and gets
  5etools to ~20% of all spells. Spells without an area are not searchable (ADR-0022), so an import must choose
  between skipping them (with a report reason) or holding area-less Spells, which the current schema forbids.
- **Line width** is never structured; take it from text or default to 5.
- **Name clashes**: names repeat across sources (5etools PHB/XPHB, Open5e SRD 5.1/5.2: 317 shared names), and an
  imported "Fireball" would replace the built-in SRD spell everywhere (ADR-0022). The duplicate rule for Stat Blocks
  (ADR-0020, "(copy)" suffixes) would need a Spell equivalent, and a `source` field would help tell them apart.
- **Export**: 5etools homebrew `{ "spell": [...] }` and Improved Initiative `Spells.<id>` can hold name, duration and
  text, but only 5etools has a place for shape (`areaTags`, `range` for self areas) and damage type
  (`damageInflict`); size of a point-centred area, and width, would have to go into the text. Open5e is a read-only
  API, so export there would be a file in its shape for other tools, not an upload.
- **Licensing**: bundling or downloading is limited to SRD 5.1 (CC-BY-4.0/OGL), SRD 5.2 (CC-BY-4.0) and other
  openly licensed Open5e documents with attribution; 5etools non-SRD data is only ever read from a file the DM
  supplies.

# Reading a More Purple More Better character sheet

Research for #255. Checked on 2026-12-15 against MPMB v14.2.1 (2014 rules) and v24.2.1 (2024 rules).

## Short answer

- **Everything sits in AcroForm fields.** Stats, saves, skills, HP, AC, features, feats, limited-use features and spells are all ordinary form fields with stable plain-English names such as `Str`, `HP Max`, `Class Features` and `P4.SSfront.spells.name.3`. The sheet also keeps its internal state, such as the spells chosen per caster, as JavaScript object literals in hidden `*.Stringified` fields.
- **The 2014 and 2024 sheets use the same field names.** They are one codebase. The 2024 sheet is the same code with `sheetVersion >= 24` turning on the 2024 rules. Printer-friendly and colourful sheets also share the first-page names. They differ only in how many rows a list has, and in the companion page.
- **MPMB has no JSON export.** Its only export is Adobe's XFDF, an XML list of field name and value pairs. XFDF needs Acrobat, and it carries nothing that the PDF fields don't.
- **Library: `pdf-lib` (MIT).** It reads text values, checkboxes, the tooltip (`TU`) and the mapping name (`TM`) in plain Node, with no worker. `pdfjs-dist` (Apache-2.0) also works but is heavier and awkward for this job.
- **Size: M** for a read-only parser into a plain object with tests. **L** if the app also needs a PC model and UI to show the result, because today a PC Combatant is only a name (`src/core/combat.ts`).

## Sources

- Source code of the 2014 sheet: [morepurplemorebetter/MPMBs-Character-Record-Sheet](https://github.com/morepurplemorebetter/MPMBs-Character-Record-Sheet) (GPL-3.0), branch `master` at `1fcb07a`. Its README says the repo holds "all document-level JavaScript that is used in the AcroForm PDFs"; the PDF itself is not in the repo.
- Source code of the 2024 sheet: [morepurplemorebetter/2024_MPMBs-Character-Record-Sheet](https://github.com/morepurplemorebetter/2024_MPMBs-Character-Record-Sheet) (GPL-3.0), branch `main` at `7374420`.
- Download page: <https://www.flapkan.com/download>. The PDF comes through a pay-what-you-want form, where 0 is allowed, or through Patreon. It needs desktop Acrobat for its automation. I did not download a PDF, so the field names below come from the source code, not from a dumped sheet (see "Not checked").
- npm registry metadata for `pdf-lib`, `@cantoo/pdf-lib`, `pdfjs-dist` and `json5`, plus a local test of both PDF libraries (see "Library").

File and line references below are to the 2014 repo unless marked 2024.

## Which fields hold what

The sheet's code reads fields through three helpers in `_functions/Functions0.js:28-51`:

- `What(name)` reads the field's value (`V`).
- `Who(name)` reads its tooltip (`userName`, which is PDF key `TU`).
- `How(name)` reads its export or mapping name (`submitName`, which is PDF key `TM`).

The sheet hides some state in `TU` and `TM`, so a reader needs all three, not just values.

### Identity and sheet type

These live in the PDF's document info dictionary, not in fields.

| What | Where | Source |
|---|---|---|
| Is this an MPMB sheet | Info `Title` matches `morepurplemorebetter` + `character` + `sheet`, and Info `SheetVersion` is set | `FunctionsImport.js:479` |
| Version | Info `SheetVersion`, `SheetVersionType`, `SheetVersionBuild` | `Lists.js:85` |
| 2024 rules | version ≥ 24.0.0 | `Lists.js:89` |
| Printer friendly / A4 / Letter | Info `SheetType` matches `/printer friendly/i`, `/a4/i` or `/letter/i` | `Lists.js:81-83` |

MPMB's own importer refuses a file without these: if the sheet was "flattened (printed to PDF) or opened with Preview for Mac", the fields are gone and "nothing can be imported" (`FunctionsImport.js:479`). Our reader should give the same answer.

### Stats (first page)

| Data | Field names | Note |
|---|---|---|
| Name, player | `PC Name`, `Player Name` | `FunctionsImport.js:2277-2278` |
| Class and level | `Class and Levels` (free text, e.g. "Fighter 3, Wizard 2"), `Character Level`, `Total Experience` | `FunctionsImport.js:830-933` |
| Race or species, background | `Race`, `Race Remember`, `Background`, `Background Extra` | The field is still called `Race` on the 2024 sheet. |
| Ability scores | `Str` `Dex` `Con` `Int` `Wis` `Cha` (plus `HoS` for honor/sanity) | `FunctionsImport.js:862` |
| Ability modifiers | `<Abi> Mod`, e.g. `Dex Mod` | `Functions1.js:4770` |
| Saving throws | `<Abi> ST Mod` (total), `<Abi> ST Prof` (checkbox), `<Abi> ST Bonus`, `<Abi> ST Adv` and `<Abi> ST Dis` | `FunctionsImport.js:1014-1017`, `Functions1.js:4859` |
| Skills | total in a field named by a skill abbreviation, e.g. `Acr`, `Perc`, `Ste`; `<abbr> Prof` and `<abbr> Exp` checkboxes; `<abbr> Bonus` | See the trap below. `Lists.js:380-468`, `Functions1.js:4666-4700` |
| Initiative, passive Perception | `Initiative bonus`, `Passive Perception` | `Functions1.js:4776`, `4782` |
| Proficiency bonus | `Proficiency Bonus`. The sheet reads it with `How()`, so the value is also in `TM`. | `Functions1.js:4772` |
| HP | `HP Max`, `HP Current`, `HP Temp`; hit dice `HD1 Level`/`HD1 Die`/`HD1 Used` up to `HD3` | `HP Max` `TM` holds the HP settings as comma-separated text (`Functions1.js:1228`). |
| AC, speed | `AC`, `Speed`, `Speed encumbered` | `Functions3.js:1260` |
| Spell DC | `Spell DC 1 Mod`, `Spell DC 2 Mod` (two casting stats) | `FunctionsImport.js:1026` |

**Skill-field trap.** Skill fields are positions on the page, not skills. When the DM sorts skills by ability score (tooltip of `Text.SkillsNames` is not `alphabeta`), the field named `Acr` holds Athletics. The real skill is at the same index in `SkillsList.abbreviationsByAS`. The code is `SkillsList.abbreviations[SkillsList.abbreviationsByAS.indexOf(skill)]` (`Functions1.js:4680`, `4781`). The sort order is kept in the **tooltip**, not the value (`Who("Text.SkillsNames")`), so a reader that only reads values gets skills wrong.

**Calculated fields.** `Str Mod`, `AC`, skill totals and similar fields are filled by Acrobat calculation scripts, but Acrobat saves the result in each field's value. A reader without JavaScript sees the last computed numbers. That is fine for a read-only import, but it is stale if the sheet was edited outside Acrobat.

### Features and abilities

| Data | Field names | Note |
|---|---|---|
| Class features | `Class Features`: one long text field, filled by automation | `Functions1.js:591-592` |
| Racial or species traits | `Racial Traits` (same name on 2024) | |
| Background feature | `Background Feature`, `Background Feature Description` | |
| Feats | `Feat Name N`, `Feat Note N`, `Feat Description N` | N goes up to `FieldNumbers.feats` (8, or 9 on A4) |
| Limited-use features | `Limited Feature N`, `Limited Feature Max Usages N`, `Limited Feature Recovery N`, `Limited Feature Used N` | N = 1..16 (`FieldNumbers.limfea`) |
| Actions | `Action N`, `Bonus Action N`, `Reaction N` | Excluded from MPMB's own export regex (`FunctionsImport.js:2226`) |
| Attacks | `Attack.N.Weapon Selection`, `Attack.N.Description` and other `Attack.N.*` fields | N up to 5 (6 on A4) |
| Proficiencies, languages, resistances | `Text.Armor Proficiencies`, `Text.Weapon Proficiencies`, `MoreProficiencies`, `Language N`, `Tool N`, `Resistance Damage Type N` | |
| Magic items | `Extra.Magic Item N`, `Extra.Magic Item Description N`, `Extra.Magic Item Attuned N` | `FunctionsImport.js:2234-2273` |

Row counts depend on the sheet type (`FieldNumbers`, `Lists.js:357-373`, identical in 2024 `Lists.js:360-376`). So **enumerate the fields that exist rather than hard-coding counts**.

### Spells

Spells are kept in two places.

1. **Spell Sheet pages.** These are template pages spawned with rename on, so every field gets a page prefix: `P<page>.SSfront.spells.<column>.<row>`, and `SSmore` for follow-on pages (`FunctionsSpells.js:14-25`, `getTemplPre` in `Functions0.js:1460`). The columns are `check, name, description, save, school, time, range, components, duration, book, page, remember`. `spells.remember.<row>` holds a machine key: `<spellkey>##<caster>`, or a marker such as `setheader##…`, `setdivider##<level>##…`, `setcaptions` or `setglossary` (`FunctionsSpells.js:3740-3817`). This is the cleanest list of spells with their level dividers. A sheet with no generated Spell Sheet has none of these fields.
2. **`CurrentSpells.Stringified`.** This field holds `CurrentSpells.toSource() + "##########" + CurrentCasters.toSource()` (`Functions2.js:4352-4356`). It is a SpiderMonkey object literal per caster with `name`, `level`, `selectCa` (cantrips), `selectSp` (spells), `selectSpSB` (spellbook), `selectBo`, `selectPrep`, `known` and `extra` (`FunctionsSpells.js:2001`, `3393-3395`). The values are MPMB spell keys such as `"fireball"`, not display names.

Other hidden state fields hold object literals in the same way: `CurrentStats.Stringified`, `CurrentFeatureChoices.Stringified`, `CurrentSources.Stringified`, `CurrentProfs`, `CurrentVars`, `CurrentEvals` and `User_Imported_Files` (`Functions2.js:4361-4367`). **MPMB reads these back with `eval()`** (e.g. `FunctionsImport.js:596`). We must never do that on a player's file. `JSON5.parse` handled a typical literal in my test, after stripping the outer `( … )`. `toSource()` can also emit things JSON5 rejects, such as `(void 0)`, `new Number(…)` or sharp variables (`#1=`). So treat these fields as a best-effort extra and fall back to the visible fields.

## Stability across versions

- **2014 vs 2024.** Same code and same field names. Every name checked above appears in both repos. The diff between the two repos' `FunctionsSpells.js` is about 113 lines out of 6,443, `FunctionsImport.js` 199 of 3,505, `Lists.js` 52 of 2,397, and `AbilityScores.js` is identical. The 2024 sheet still uses `Race`, `Racial Traits` and `Race Remember`. Only rule-specific helpers differ, such as 2024's `Condition.*` fields in place of 2014's `Extra.Condition N`.
- **Printer friendly vs colourful, A4 vs Letter.** First-page names are the same. What changes is how many rows lists have (`FieldNumbers`), a few colourful-only fields (`Valuables N`, colour, image and `SaveIMG.*` fields), and skill fields on the companion page (`Functions1.js:4681-4697`).
- **Old sheets.** MPMB's importer has version gates for 13.0.0-beta14, 13.1.5, 13.2.0, 14 and 14.0.9-beta (`FunctionsImport.js:502-506`, `611`), and it refuses 13.0 betas. Known renames include `Background_Organisation` → `Background_Organisation.Left` and `Weight Carrying Capacity` → `Weight Carrying Capacity.Field`. `CurrentStats.Stringified` changed shape before v13 (`FunctionsImport.js:862-920`). Supporting v13+ (both current lines are v14 and v24) covers what players download today.

## Export options in MPMB

- **XFDF only.** The "Import / Export" button offers export of all fields, or of just the non-automated, equipment or description fields, via `tDoc.exportAsXFDF` (`FunctionsImport.js:2199-2399`). In Acrobat Reader that call fails, and the sheet shows the XML in a dialog for the user to paste into a `.xfdf` file. The XML holds only field name and value pairs, the same data as the PDF. Accepting `.xfdf` would add a format but no data, so reading the PDF directly is simpler for players.
- **No JSON export.** There is none in either repo; I searched `FunctionsImport.js` and the export menu.
- **PDF-to-PDF import** (`DirectImport`, `FunctionsImport.js:461`) opens another sheet in Acrobat and copies fields across. It is Acrobat-only, but it is the best spec of which fields matter.

## Library

The app's Node is Electron 39, which bundles Node 22.22.1.

| | `pdf-lib` 1.17.1 | `pdfjs-dist` 6.5.438 |
|---|---|---|
| Licence | MIT | Apache-2.0 |
| Install size (unpacked) | 19.5 MB | 37.6 MB |
| Runtime bundle (min / gzip) | `pdf-lib.min.js` 525 KB / 207 KB | `pdf.min.mjs` 474 KB / 136 KB **plus** `pdf.worker.min.mjs` 1.27 MB / 379 KB |
| Dependencies | `pako`, `tslib`, `@pdf-lib/*` | none |
| Node requirement | any | `>=22.13.0` (fails on Node 18) |
| Last release | 2022-05 (unmaintained; maintained fork `@cantoo/pdf-lib` 2.11.1, MIT, 2026-09) | 2026-11 |
| Field values | `form.getFields()` → `getName()`, `getText()`, `isChecked()` | `page.getAnnotations()` per page → `fieldName`, `fieldValue` |
| `TU` / `TM` | `field.acroField.dict.get(PDFName.of('TU'))`: worked | not exposed for a field with a separate widget in my test (`alternativeText` was empty) |
| Info `SheetVersion` | `getInfoDict().lookup(PDFName.of('SheetVersion'))`: worked | `getMetadata().info.Custom`: worked |

Test: I built a PDF in pdf-lib with MPMB-style fields (`Str`, `P2.SSfront.spells.name.1`, a checkbox, `TU`/`TM` and a custom `SheetVersion`) and read it back with both libraries under Electron's Node. pdf-lib read everything. pdf.js read values and the custom info through `getAnnotations`, but `getFieldObjects()` returned `{}` for this file, and it gave no tooltip.

**Pick `pdf-lib`**: one plain-JS dependency with no worker that reads values, `TU` and `TM` the same way. Run it in the main process, where the file is read anyway. Note that pdf-lib's `getText()` returns `undefined` for an empty field. If pdf-lib's lack of maintenance matters, `@cantoo/pdf-lib` has the same API.

## Rough size of a read-only import

| Part | Size |
|---|---|
| Main-process reader: load the PDF with pdf-lib, check `Title`/`SheetVersion`, dump the fields to a `Record<string, string \| boolean>` plus `TU`/`TM` for the few fields that need it | S |
| Pure mapper in `src/core`: stats, saves, skills with the sort-order fix, HP, AC, speed, features, feats, limited features, and spells from the Spell Sheet fields (with `CurrentSpells.Stringified` via JSON5 as fallback) | M |
| Tests: needs real fixture PDFs, at least 2014 colourful, 2014 printer friendly and 2024. None exist yet; someone has to download and fill them in Acrobat. | S–M |
| Where the result goes: today a PC is only a name, so a PC model, storage and UI are new work | L, and a separate decision |

**Parser plus tests: M. With a PC model and UI: L.**

## Not checked

- **I did not inspect a real PDF.** The download is behind a form. Field names come from the sheet's own JavaScript, which reads and writes them by those exact names, so they are reliable, but the PDF structure was not checked. In particular I don't know whether Acrobat merged widget and field dicts, which affects where `TU` sits for pdf.js. The first implementation step should dump every field name of a real 2014 and 2024 sheet into a fixture.
- I did not check whether `toSource()` output on real sheets parses with JSON5.
- I did not check companion and wild shape pages (`P<n>.AScomp.*`, `P<n>.WSfront.*`).

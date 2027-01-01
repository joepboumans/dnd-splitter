# Importing and exporting Spells

_Amended by ADR-0041: a spell without an area is imported too ("No area, no Spell" below), with its level, casting time, range and save. "Same name" now compares details by what they say, not by their wording; an import can fill in a Library Spell's missing details, and is added next to the built-in table when it brings details that one lacks. Under "Routes out", a cone or line goes into a self-centred 5etools `range` only when the Spell's own range says so; any other area is the first entry, in words, with a Line's width._

_Builds on ADR-0020 (import several files, skip identical), ADR-0021 (Open5e on the web) and ADR-0022 (Spells in the
Library). Decided in #153 from the research in #152; built in #124._

Spells reached the Library only by typing them into the Spell editor. 5etools, Open5e and Improved Initiative all carry
spells, so the same Import… buttons and the "From Open5e…" dialog now bring Spells in next to Stat Blocks, and export
writes them back out. Only a fraction of spells have their area in structured fields, and spell names repeat across
books (PHB and XPHB, SRD 5.1 and 5.2), so the import needed rules for missing areas and for name clashes.

## Decisions

- **No area, no Spell**: a Spell is an area to place (ADR-0022). The area comes from the format's fields where there
  are any (5etools: a self-centred `range` plus `areaTags`; Open5e v2: `shape_type`, `shape_size`,
  `shape_size_unit`). Failing that, the spell's text is read the way feature text is (`areaFromText`, plus the 2024
  wordings "15-foot Emanation" and "100-foot-long, 5-foot-wide Line"). A spell with no area after both is skipped,
  and the import report lists those apart, closed: "112 skipped: no area".
- **Line width**: no format has a field for it. It comes from the text ("5 feet wide"), else 5 ft.
- **Damage type, duration, concentration**: from 5etools `damageInflict` or Open5e `damage_types` (the first 5e type),
  else the text; duration and concentration from the structured fields. A Spell gains an optional `concentration`
  flag (unset meaning no) and an optional `source` (book first, "XPHB · p. 274"; unset for the DM's own). Both are
  optional fields, so the Library `schemaVersion` stays 1. The Spell editor shows both.
- **Same name** (ADR-0020's rule, for Spells):
  - A Spell identical to a Library Spell apart from `id` and `source` is skipped as "Already in the Library". A Line's
    missing width counts as 5, a missing duration as instantaneous and a missing concentration as false, since an
    import fills those in.
  - A Spell that places the same area as the **built-in SRD 5.1** spell of its name (same shape, size, width, damage
    type, duration and concentration) is skipped too, whatever its text, so a bulk import does not hide the SRD table
    under copies with longer text. The built-in table writes a concentration spell's duration as "Up to …", which is
    what marks it as one. Durations are compared ignoring case and a "Concentration, " or "Up to " lead (the
    concentration flag is compared on its own), since 5etools and Open5e word the same duration differently.
  - The same name with other data is added as its own entry, keeping its name: no "(copy)" suffix, since the source
    tells them apart. Two Library Spells may therefore share a name when their sources differ; the editor still refuses
    a second Spell with the same name and source.
  - The Spell search shows the source after the name ("Fireball · XPHB") whenever two Spells share a name, and its
    fuzzy match searches the source too.
  - ADR-0022's rule stays: any Library Spell named like an SRD spell hides the SRD one.
- **Routes in**: the converters' entries carry either a Stat Block or a Spell, so one file brings both, and formats
  are recognised as before: a 5etools `{ "spell": [...] }` list, Open5e records with a `casting_time` (v1 or v2, in a
  file or a `{ results }` page), and Improved Initiative `Spells.<id>` keys or a list of its spells. The Open5e web
  import lists documents holding creatures or spells, with both counts and the licence, and has a Creatures / Spells
  choice; Spells get the document's source, as Stat Blocks do.
- **Routes out**: exporting the whole Library writes its Spells next to its Stat Blocks; exporting chosen Stat Blocks
  writes no Spells, since the DM chose what to export and ticking Stat Blocks names no Spells. 5etools keeps the shape
  in `areaTags`. A cone or line, centred on the caster, keeps its size in a self-centred `range`. A sphere, cube or
  cylinder is centred on a point the caster chooses at a casting range the Library does not hold, so it gets a
  `{ "type": "special" }` range and its area words ("20-foot-radius sphere") as the first entry, which the import reads
  as its area and takes off the text again. `damageInflict` and `duration` with `concentration` carry the rest. The Open5e-shaped file writes `shape_type`, `shape_size`,
  `shape_size_unit`, `damage_types`, `duration` and `concentration`. Improved Initiative has no such fields, so the area
  and damage go into the first paragraph of `Description` ("20-foot-radius sphere, fire damage"), which its import
  takes off the text again. A Line width other than 5 ft that the text does not give has no field anywhere and is
  noted on export.
- **Round trip**: a Spell exported and imported again is identical, and is skipped as "Already in the Library", in
  every format.

## Considered options

- Keep spells without an area as Library Spells: rejected, the Spell search is for placing, and they would outnumber
  the rest (ADR-0022).
- Only structured areas: rejected, about one spell in ten has one on Open5e; reading the text roughly doubles that.
- Add a same-named spell as "Fireball (copy)", as for Stat Blocks: rejected, the source tells PHB and XPHB apart better
  than a number, and a copy suffix would break Stat Blocks' Spellcasting finding the spell by name.
- Compare with the SRD spell including its text: rejected, the built-in table has no text, so nothing would ever match
  and a bulk SRD import would hide the whole table.
- Write every Spell to 5etools with a self-centred `range`: rejected, other tools would read Fireball as centred on
  the caster.
- Export the Spells next to chosen Stat Blocks too: rejected, the DM chose what to export, and a Stat Block's
  Spellcasting names spells, not Library Spells, so there is nothing to pick them by.
- Export only to 5etools, the one format with area fields: rejected, the other formats can carry the area in prose
  (Improved Initiative) or in an Open5e-shaped file for other tools, and their import reads it back.

# One source of truth for spells

_Decided in [#488](https://github.com/joepboumans/dnd-splitter/issues/488); built in its tickets. Amends ADR-0022 (a Spell
is an area to place), ADR-0028 (no area, no Spell) and ADR-0031 (the Spells filters, and Enter places the top result). Builds on ADR-0036
(the Resolve duplicates window)._

A spell was in three places that knew nothing of each other. The Library held its area and text, but not its level,
casting time, range or save, and had no spell without an area. Each Character Sheet held those as the player's sheet words them, with the
changes of that PC's own features worked in. An import dropped both the details and every spell without an area. So the DM could not
look up most spells, and mending one in the Library changed nothing at the PCs.

## Decisions

**A Library Spell holds the details, and may have no area**

- A Spell gains `level`, `castingTime`, `range` and `save`, all optional. Its area is optional too: a shape and a size, or neither.
- **Only a Spell with an area can be placed.** The type says so (`WithArea<Spell>`), and everything that places one takes only that, so no
  screen has to remember to check. The others are in the Vault's list without a Place button, and a filter shows only those with an area; one by level is beside it.
- In the Spell search a Spell with an area comes before as good a match without one, and the whole name typed comes before both. So Enter
  still places what it did; on one without an area it opens the Spell.
- A Library Spell still replaces the built-in one of its name, also when it has no area. So whatever writes a Library Spell for a
  built-in one gives it that one's area. Of several Library Spells of one name, a Stat Block's Spellcasting places the first with an area.
- A detail in the file that the app can't use, such as `"level": "3rd"`, is left out and the Spell kept: 1.5.0 kept every field it did not know, so an older
  Library may have any field of these names. It stays in the file.
- `schemaVersion` stays 1. App 1.5.0 was tried on such a file: it leaves out a Spell without an area and says so in the
  note of skipped entries, and it keeps that Spell, and the new fields of the others, in every way it writes the file.

**Details are compared by what they say, not by their wording**

- "1 a", "Act" and "1 action" are the same casting time; "Conc, 1 min" is "Up to 1 minute" with concentration. One module
  (`src/core/spellWording.ts`) reads the words of the sheets of both editions, 5etools, Open5e and the app, and gives the app's own.
- What a sheet adds to a wording is no difference: that a spell can be dismissed ("8 h (D)", "8 hours (dismiss as 1 action)"), what a bonus
  action or reaction is taken on, or that it lasts longer from a higher slot ("1 h + 1 h/SL"). On a metric sheet 1.5 km is 1 mile.
- **Concentration that is not ticked in the Library is not said**, for a Spell made by hand may lack it. So beside a sheet that says "Conc" it is no
  difference, filling in ticks it, and the PC's version takes concentration when either says so. In a bulk import it is a
  difference, as before.
- Words it cannot read stay as written and equal only themselves. It does not guess: a save "C/D" may be Con or Cha, so it stays "C/D".
- The text never makes a difference between a sheet and the Library: one has a line and the other the full rules, so they nearly
  always differ.

**Two layers: the base version and the PC's version**

- The Library holds the **base version**: the spell without any PC's features.
- The **PC's version** is worked out each time it is shown and never stored as text: the Library's Spell, with the details that
  PC's features changed as its sheet has them, and the details the DM said are this PC's own. Where the Library's Spell leaves a detail
  blank, the sheet's words fill it. So an edit in the Library shows at every PC at once, in each detail the PC has no change of its own in.
- **The sheet says what a feature changed; the app has no list of features.** A spell's row on a More Purple More Better sheet is the
  changed version, and the tooltip of its description is made from the unchanged spell and mostly names the features. A detail that the
  two say differently was changed by a feature, named or not. So each feature the sheet knows works, also new ones. The save is only
  in the row, and no class feature or feat changes it, so it counts as the base's. A row from a magic item is a
  cut-down version, so its base comes from the tooltip, or from another row of the same spell.
- A sheet spell without such a tooltip (typed by hand, or imported before this) has no known changes: its row counts as the base version.
- **Several Library Spells of one name**: a sheet spell follows the one that agrees most with its base version: with the most details the
  same, then with the fewest that say something else, then the first. The 2014 and 2024 rules differ in about one SRD spell in five. It was the first
  that says the same in every detail, else the first: then one edit of the Spell a PC followed made the PC follow another instead of showing the
  edit. Place follows the same rule among those with an area, so its button and the details go by one Spell unless that has no area.

**Importing a sheet compares it with the Library**, each spell by its base version:

| Outcome | When | What happens |
|---|---|---|
| new | neither the Library nor the built-in table has it | offered to add |
| same | every detail both have says the same | nothing |
| fill in | the same, but the Library's lacks details the sheet has | offered with the new ones |
| differs | a detail both have says something else | the DM resolves it |

- Filling in leaves the area, Marker Texture and the Spell's own text as they are. A Spell without text gets the tooltip's full text, else the sheet's line.
- New ones and fill-ins are one question for the whole sheet, each with a tick, all ticked at first. **Add** is a yes to the ticked ones and a no
  to the others; **Add none** is a no to all. What differs comes after it, in a window of its own. Nothing is written to the Library without a yes,
  and all of it in one write, after the last of the two.
- What differs goes to the Resolve duplicates window: **Keep both** (the default) keeps the Library's Spell and makes those details
  this PC's own, without a second Library Spell; **Skip** uses the Library's version for this PC too; **Replace the Library's** takes the
  sheet's base details, and leaves its id, name, area, Marker Texture and text.
- **Set all to** Keep both or Skip sets every row of a sheet's spells, and Apply carries it out, so that with thirty rows the DM can skip all but two. A
  Project's window has Keep both for all instead, which applies at once (ADR-0036).
- A spell that is new and that the sheet only names has nothing to offer. The first window to open for others says how many of these there are; none opens for these alone.
- So a built-in Spell that a sheet fills in or replaces always keeps its area, damage type and Marker Texture, for the DM said it is that Spell. A file's Spell that
  differs from the built-in one may be another spell of that name: it takes at most that one's area and damage type.
- **The answers are remembered per PC**, in the Project beside its sheet, by the spell's source on the sheet and its key, since a PC may
  have a spell twice with different details. Each holds what the sheet said then, so a spell is asked about again only when
  the sheet says something else.
- **Closing decides nothing** about what that window asks, and the next import of the sheet asks again. What the DM ticked in the first window is still
  done when they close the second. Once they changed a tick or a choice, closing asks first, so that a stray Esc does not lose thirty of them. A Project's
  clashes go otherwise (ADR-0036): there closing applies the choices, as the default leaves nothing out.
- **One import at a time.** Of several sheets imported in a row each is compared with the Library when its turn comes, so what the first added is no
  question for the second. Importing a PC's sheet again takes the place of what was still to ask about it, and the question goes when the PC
  or the import does.
- **An answer counts only for what the DM saw.** When the Library says something else of a spell by the time the DM answers, that answer writes nothing and the
  question is put again as it is now.
- Of a PC that has a spell from two sources, one of which says something else, **Replace the Library's** leaves the other source's version as the PC has it: what
  the Library no longer says of it becomes that PC's own, and where it followed what the DM wrote in the Library it still does.
- A sheet may list a spell twice under one source and key. Only when the two say different things are they two questions.
- A yes or no is an answer too, so a Spell later deleted from the Library is not offered again until the sheet says something else.
  Undoing the import takes its answers back; what was written to the Library stays.
- **A Spell made from a sheet** has the spell's full name, its base details, its text, the Source "Character Sheet · <character>" and an
  area when the sheet's words give one, the range first. Words that may be about a light, a distance, an object's size or a place elsewhere give none, nor
  does anything smaller than a square: the DM can set it in the Spell editor.

**At a PC the DM sees the PC's version**, in the Turn box, the Combat options and the Character Sheet. A changed detail says why
beside it: the feature's name, such as "300 ft · Spell Sniper", or "this PC" when the sheet names none or the DM kept it. Its casting time decides
whether a spell is under Actions, Bonus actions or Reactions. Players see none of this. Of a Library Spell the DM embeds in a Handout they get the details as they got its text
(#327), but not that it has no area.

- The sheet's own line on the spell stays, for it has this PC's numbers, with the features that changed only that line named after it. The Library's text is
  under it, unless the two are the same but for numbers.
- A spell from two sources is one button in the Combat options when the DM would read the same of both, else two.
- The Character Sheet lists spells by name only. A click opens one there too, drawn as in the Combat options but only to read: placing and
  concentrating stay with the Combat options.
- What is placed, and the concentration it asks for, has the PC's version of the duration.

**A bulk import** (5etools, Open5e, Improved Initiative)

- A spell without an area comes in too, with its details where the format has them.
- A Spell that says the same as the Library's of its name and source, and has details that one lacks, fills it in. One that adds nothing is "Already in the
  Library", and one that differs is added as its own entry, as before.
- A Spell that only matches the built-in one of its name is added when it brings details the built-in table lacks. It then replaces that one
  and keeps its Marker Texture. ADR-0028 skipped these so that long texts would not hide the table; now the details are what the table lacks.
- What one of the two leaves blank is no difference, as with a sheet. But an area or damage type that only the file has is one, since the Spell would be
  placed otherwise, and so is another text when both have one: unlike a sheet's line, both are the rules text.
- A file that names no source, as our own 5etools export, fills in the first Spell of its name that says the same.
- **An export loses no details.** What a format has no field for is written in words that its import reads back, and a Spell whose text
  names an area it does not have (a lantern's light) says so. `docs/library-schema.md` lists what each format still can't hold.

## Consequences

- The Library of a DM who imports everything holds a few hundred Spells more, most of them not to be placed. The searches must keep those
  with an area, and the Recent Spells, easy to reach.
- What changed a spell is only as good as the sheet's tooltips. A change the sheet makes in the row and nowhere says shows as "this PC".
- The built-in Spells stay without details until an import or a sheet fills them in. School, components and ritual are not kept.
- A sheet in a Project from before this is compared on its next Re-import.

## Considered options

- Rules in the app for what each feature does to a spell: rejected, the list never ends, and the sheet has already done the work.
- Storing the PC's version of a spell, in the Project or as a second Library Spell: rejected, an edit in the Library would not
  reach it, and the Library would fill up with one copy per PC.
- Keeping spells without an area apart from Spells, in a list of their own: rejected, the DM looks up a spell by its name, and need
  not know first whether it has an area.
- A check in each place that places a Spell: rejected, the next place to place one from would forget it.
- `schemaVersion` 2: rejected, an older app would refuse the whole file, while it can work with all but a few of its Spells.

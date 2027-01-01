# Opening a Project adds its Stat Blocks and Lair Actions to the Library

_Builds on ADR-0020 (skip identical, add clashes as a copy) and ADR-0023 (Source groups in the filters). Since
[#488](https://github.com/joepboumans/dnd-splitter/issues/488) the Resolve duplicates window asks about the spells of a Character Sheet too, where its
choices and closing it mean something else (ADR-0041), and its buttons for all rows changed as said below._

A Token keeps its own copy of its Stat Block, so a monster can live on in a Project after it left the Library (renamed,
deleted, or a Project made with another Library). Search all and Library references only look in the Library, so the DM
could not find such a monster. Rather than make every search also look inside the open Project, the Library is kept
complete: opening a Project adds what it holds that the Library lacks.

## Decisions

- **When**: every time a Project file is opened, including the one reopened at start; not on New Project, a new Project
  from a Map, or the sample. Its Tokens' Stat Blocks and its Lair Actions are checked against the Library.
- **Identical** (ADR-0020's rule: equal once `id`, `source` and `image` are left out, names compared ignoring a trailing
  " (copy)") is skipped. Anything new is added, with its Token's image and the Source "Project · <the Project's name>",
  and a short message says how many were added.
- **Same name, different content**: a **Resolve duplicates** window lists each clash with both versions side by side:
  **Keep both** (default, adds it as "Name (copy)"), **Skip**, or **Replace the Library's**. "Keep both for all" and "Skip for all"
  set every row, and Apply carries it out, so that with thirty rows the DM can skip all but two (#488; "Keep both for all" used to apply at once); closing the window applies the picks made so far, Keep both where none was. Nothing in the
  Library is replaced unless the DM picks it and confirms ("Replace N Library items? This can't be undone"); the
  replaced item's image file stays. "(copy)" rather than
  the Project's name, so the existing rule recognises it when the Project is opened again and the clash does not return.
- **Fast**: the check runs on every open, so it must stay cheap with 1000+ Library Stat Blocks and 100+ in the Project:
  one pass building lookups (by normalised name, and by a fingerprint of the compared content), not a pairwise compare.
- Placed Tokens are not changed; they keep their copy, as before.

## Considered

- Search the open Project's Tokens as well as the Library: rejected, two places to look and a monster still missing
  from the Library in every other Project.
- An "Add to Library" button per Token: rejected, the DM would have to notice and do it one by one.

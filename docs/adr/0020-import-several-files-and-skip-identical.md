# Import several files of one format at once, and skip Stat Blocks already in the Library

_Builds on ADR-0011 (own Library Schema, converters per format). ADR-0021 (Open5e web import) uses the same duplicate
rule._

Each format's Import… button in the Library drawer read one file. 5etools splits its bestiary into one file per book, so
filling the Library meant importing file after file, and every name clash came in as "Goblin (copy)", even when it was
the very same Goblin. Now the open dialog takes several files at once, and an entry identical to a Stat Block already in
the Library is skipped instead of doubled.

## Decisions

- **Picking**: the same Import… button per format; the open dialog allows selecting several files (Ctrl/Shift-click).
  No folder picking and no drag-and-drop onto the drawer.
- **One format per import**: the DM picks the format by its row, and every file goes through that converter. The app
  does not detect a file's format.
- **A bad file does not stop the rest**: a file that is not JSON, or not this format, is listed in the report with its
  error, and the other files are imported. All files are converted first and `library.json` is written once at the
  end, so an import never stops half written.
- **Order**: files in name order, and each file's entries in the file's own order, so the result does not depend on the
  order the DM clicked them in.
- **Duplicates (all imports, single file too)**:
  - An entry **identical** to a Stat Block already in the Library, or to one earlier in the same import, is skipped and
    reported as "Already in the Library".
  - An entry with a name already in use but different content is added as a copy ("Goblin (copy)"), as before. Nothing
    in the Library is ever overwritten.
- **Identical** means the same monster: the two Stat Blocks are equal once `id`, `source` (ADR-0021) and `image` are
  left out. `image` is left out because a Reload replaces an imported web URL with the stored `images/<id>.webp`
  (ADR-0012), so the same file imported again after a Reload would otherwise never match. One helper in core decides
  this for every import, file or web (`sameStatBlock` / `importStatBlocks` in `src/core/library.ts`, added with #114).
- **Matching details** (agreed with the #114 build):
  - Names are compared ignoring case and a trailing " (copy)" or " (copy N)", so an entry identical to "Goblin (copy)"
    is also already in the Library, and re-importing after edits does not pile up "copy 2", "copy 3".
  - An entry repeated within one file counts as already in the Library the second time.
  - An identical entry whose Library Stat Block has no `source` fills it in (ADR-0023), reported as "Already in the
    Library, source added".
- **Report**: one summary line, such as "Imported 412 Stat Blocks from 3 files, skipped 5, 2 already in the Library",
  then a collapsible section per file with today's per-entry list. Files that failed come first and start open.
- **Big batches**: no progress bar or Cancel. The drawer shows "Importing 3 files…" while its buttons are disabled.
  Token Images are still prepared on the next Reload, so the import itself is quick.

## Considered options

- Pick a folder, or drop files on the drawer: left out; the multi-select dialog covers the need.
- Detect each file's format, so mixed files work in one go: left for a later issue if it is ever wanted.
- Stop the whole import at the first bad file: rejected, one broken download should not block the rest.
- Keep adding every clash as a copy: rejected, importing overlapping or repeated files doubled the Library.
- Skip every entry whose name is taken: rejected, a homebrew "Goblin" with other stats would silently be lost.
- Remember each image's original URL so `image` can be compared: rejected as a new field for little gain. The only
  cost of leaving `image` out is that a re-import that changes only the picture is skipped; the editor can change it.

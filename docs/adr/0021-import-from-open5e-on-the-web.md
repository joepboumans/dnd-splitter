# The Library imports whole documents from Open5e on the web, never from 5etools

_Builds on ADR-0011 (own Library Schema, converters per format). Uses the duplicate rule of ADR-0020 (#113)._

Until now every import read a file the DM had downloaded first. The DM can now pick a document on Open5e, such as the
SRD 5.1, and the app downloads all its creatures straight into the Library. We fetch only from Open5e: it is a public
API meant for this, and everything on it is under the OGL or a Creative Commons licence. 5etools data is not freely
licensed, so the app still only reads 5etools files the DM provides (ADR-0011).

## Decisions

- **Where**: a "From Open5e…" button in the Library drawer's Import and export section opens a dialog.
- **What can be picked**: any Open5e document that holds creatures, listed with its creature count, publisher and
  licence. SRD 5.1 comes first and is preselected (the sample Library and the spell areas are 5.1), then SRD 5.2,
  then the rest in alphabetical order.
- **Whole document**: a document comes in whole and the DM deletes what they don't want. Searching for and ticking
  single monsters is not part of this.
- **API**: the web import uses Open5e's v2 API, since SRD 5.2 is only there. The Open5e file converter learns to read
  v2 records as well as v1; export still writes v1. If v2 turns out not to hold up when building, fall back to v1 and
  leave SRD 5.2 out.
- **Downloading**: the dialog shows progress while pages download and has a Cancel button. If a page fails (offline,
  Open5e error) or the DM cancels, nothing is added; the dialog shows the error and offers Retry. A document is never
  half imported. Token Images are fetched as for any import (ADR-0011).
- **Duplicates**: the same rule as every other import (ADR-0020). An entry identical to a Stat Block already in the
  Library is skipped and reported as "Already in the Library"; one with the same name but different content is added
  as a copy. Importing a document again therefore adds only what changed, and never overwrites the DM's edits.
- **Source**: Stat Blocks get an optional `source` text, such as `"SRD 5.1 · CC-BY-4.0, via Open5e"`, shown small
  under the name. The web import always fills it, which also gives the attribution the licences ask for. File imports
  fill it when the format has a source (the 5etools source and page, the Open5e document), the Stat Block editor can
  change it, and export writes it back where the format has a field for it. It is an optional field, so the
  `schemaVersion` stays 1.
- **Identical ignores `id`, `source` and `image`**: the duplicate check compares the monster itself, so an SRD Goblin
  imported from a file before `source` existed still counts as the same as the one from the web, and one whose Token
  Image a Reload already replaced with `images/<id>.webp` still counts as the same as the one with the web URL. Names
  match ignoring case and a trailing " (copy)" or " (copy N)".
- **Report**: the import ends with the same per-entry report as a file import.

## Considered options

- Fetch 5etools too, from a mirror: rejected, the app itself would then download data that is not freely licensed.
- Only the SRD: rejected, once fetching works the other Open5e documents cost almost nothing extra.
- Pick single monsters: left for a later issue; whole documents plus deleting covers the first need.
- Skip any entry whose name is taken: rejected for one rule across all imports (ADR-0020).
- Keep what downloaded before a failure: rejected, a half-imported document is confusing to clean up.
- Put the licence only in the import report: rejected, it gets lost once the report is closed; `source` stays with
  the Stat Block.

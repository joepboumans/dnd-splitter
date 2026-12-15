# Notion "Markdown & CSV" export: what the zip contains

Research for #274. Question: what does Notion's **Export → Markdown & CSV** zip look like, and can we match pages across two exports for re-import?

Researched 2026-12-15. Sources are tagged:

- **[N]** Notion Help Center, [Export your content](https://www.notion.com/help/export-your-content).
- **[API]** Notion developer docs, [Working with page content: "Where can I find my page's ID?"](https://developers.notion.com/docs/working-with-page-content).
- **[S]** A real Markdown & CSV workspace export, made by Notion on 2025-08-06. It is the fixture `tests/notion/Notion.Test.Export.zip` in [obsidianmd/obsidian-importer](https://github.com/obsidianmd/obsidian-importer/tree/master/tests/notion), first attached to [issue #364](https://github.com/obsidianmd/obsidian-importer/issues/364). I unpacked it and inspected it. It has 281 files: 5 top-level pages, one database with 270 rows, and nested pages.
- **[SH]** A real HTML export from 2024-12-20, `tests/notion/notion-testspace.zip` in the same repo. It has attachments and every block type. I used it only for facts the Markdown export shares, such as the zip wrapper, folder naming and attachment placement.
- **[OI]** obsidian-importer source: [`src/formats/notion.ts`](https://github.com/obsidianmd/obsidian-importer/blob/master/src/formats/notion.ts), [`notion/notion-utils.ts`](https://github.com/obsidianmd/obsidian-importer/blob/master/src/formats/notion/notion-utils.ts), [`notion/parse-info.ts`](https://github.com/obsidianmd/obsidian-importer/blob/master/src/formats/notion/parse-info.ts), and its issues.
- **[N2O]** [connertennery/Notion-to-Obsidian-Converter](https://github.com/connertennery/Notion-to-Obsidian-Converter/blob/master/main.js). It converts the Markdown export to wikilinks. Its last push was 2023, so it shows the older format.

## Headline finding

**Obsidian's official importer does not read the Markdown export.** Its file importer reads only Notion's **HTML** export. Since 2026-08 it rejects a Markdown zip with the message "This is a Markdown export. Export your Notion workspace as HTML instead" ([OI] `notion.ts` `processZips`, `src/i18n/en.ts`; commit `ba44bf2`). A code comment there says Notion's own default is Markdown & CSV. The maintainers call HTML the export that "provides better data" ([OI #364](https://github.com/obsidianmd/obsidian-importer/issues/364)). Their preferred route is now the Notion API. So no maintained open-source importer reads the Markdown format today. The details below come mostly from inspecting a real Markdown export [S].

## Zip layout

- **Zip in a zip.** The download is an outer zip that holds one inner zip, `Export-<uuid>-Part-1.zip` [S][SH]. The outer name in reports looks like `<uuid>_Export-<uuid>.zip` ([OI #364](https://github.com/obsidianmd/obsidian-importer/issues/364)). Users hit this often: importers that do not unwrap the inner zip fail ([OI #206](https://github.com/obsidianmd/obsidian-importer/issues/206)). obsidian-importer recurses into a `.zip` only at the outer zip's root, because users can also attach `.zip` files to pages ([OI] `processZips`).
- **Several parts (inferred).** Large exports are probably split into `-Part-2.zip` and so on, given the `Part-1` suffix. Both samples have only Part-1, so this is unconfirmed. Treat every `*.zip` at the outer root as a part.
- **Synthetic root folder.** Every entry in the inner zip sits under `Export-<uuid>/` [S][SH]. obsidian-importer strips it (`stripSyntheticNotionExportRoot`). Its UUID has dashes, so a naive "find 32-hex IDs in the path" pass reads it as a parent page. That bug flattened the folder structure ([OI #450](https://github.com/obsidianmd/obsidian-importer/issues/450), Nov 2025).
- **`index.html` at the root** [S]. It is a nested `<ul>` tree of the whole export. Each node has `id="id::<dashed-uuid>"` and an `<a href>` to the file. A database's CSV node instead links to `https://www.notion.so/<id>`. The tree also gives the workspace name and identifier. It is a ready-made page map: ID, path and hierarchy.
- **Mac noise.** `__MACOSX/` entries can appear if a user re-zips the export ([OI] `markdown-export.test.ts`). Skip them.

## File and folder naming

- **Page file:** `<Title> <32 lowercase hex>.md`, with a single space before the ID. The ID is the page UUID without dashes. Example: `Getting Started on Mobile 152bb52ee2b580179846fd78b2b60ea9.md` [S]. The same ID appears dashed in `index.html` (`id::152bb52e-e2b5-8017-9846-fd78b2b60ea9`) [S]. It is the same 32-character ID that ends the page's URL [API].
- **Subpages:** a page with children gets a sibling folder of the same name without `.md`: `Getting Started on Mobile 152bb…ea9/Example sub page 25592a…e1d.md` [S][SH]. Folders still carry the ID in both samples (2024-12 and 2025-08).
- **Title vs filename:** the first line of each `.md` is `# <Full title>` [S]. obsidian-importer reads the title from the document rather than the filename, because "Notion cuts titles to be very short and chops words in half" in filenames ([OI] `parse-info.ts`). Titles that end in a dot or a space, or that contain characters illegal on the target file system, need sanitising ([OI #456](https://github.com/obsidianmd/obsidian-importer/issues/456)). Date-mention rows are named `@December 1, 2024 <id>.md` [S].
- **Path length:** Windows cannot open ZIP paths over 260 characters. Notion suggests turning off **Create folders for subpages** [N]. That option changes the layout to fewer folders, so the importer must not assume a page's folder exists.
- **Recent change:** in late 2025, users reported that Notion exports changed and broke folder structure in obsidian-importer ([OI #450](https://github.com/obsidianmd/obsidian-importer/issues/450)). The cause traced in that thread is the `Export-<uuid>` root, not missing IDs. Notion publishes no changelog for the export format [N]. Expect silent changes, and key on the ID.

## Page content

- **Links between pages** are standard Markdown links with **URL-encoded paths relative to the linking file**, including the ID and `.md`: `[Example sub page](Getting%20Started%20on%20Mobile%20152bb…ea9/Example%20sub%20page%2025592a…e1d.md)` [S]. Older converters also handle **inline page mentions** written as `https://www.notion.so/<Title>-<id>` URLs, and `../`-relative paths [N2O].
  - **Rule:** take the last 32-hex run before `.md` (or at the end of a notion.so URL), with dashes removed, look the page up by ID, and write `[[Title]]`. obsidian-importer's `getNotionId` regex is `/([a-z0-9]{32})(\?|\.|$)/` after dashes are stripped [OI].
- **Broken links exist.** In [S], `Home.md` links to `Home …/My tasks <id>.csv` and three similar `.csv` files. None of those CSVs is in the zip. The folder holds `My tasks <id>.md` and `Home views <id>.md` instead, each with only an `# H1`. Inline or linked database views seem to export as an empty page or nothing at all. Fall back to plain text when the target is missing.
- **Page properties** in a database row are written as `Key: value` lines after the H1, not as YAML front matter: `Full date: December 4, 2024 8:45 AM` / `Ran today: No` [S].
- **To-dos** come out as `- [ ]` and `- [x]` with **two spaces** before the text. Dividers are `---`. Headings are kept [S].
- **Callouts** are exported as raw HTML (an `<aside>` element), "as there is no Markdown equivalent" [N]. To produce Obsidian callouts, convert `<aside>…</aside>` to `> [!note]`. obsidian-importer does the same for the HTML export's `figure.callout` ([OI] `convert-to-md.ts`).
- **Toggles, synced blocks, block references, comments:** neither sample nor the Notion docs show how the Markdown export writes these. The HTML export writes toggles as `<details>/<summary>` [SH]. I found no primary source for synced blocks. **Unverified.** Test with a real export that contains them before relying on any behaviour. Comments are not exported ([OI #311](https://github.com/obsidianmd/obsidian-importer/issues/311), HTML export).

## Databases

- A full-page database exports as **CSV plus Markdown files for each subpage** [N]. In [S], one database gives three entries:
  - `Habit Tracker <id>.csv`: the **current view's** columns only (`Date, Ran today, Meditated, Practiced guitar`) [S]. Notion: exports cover "only the current view or the default view" [N].
  - `Habit Tracker <id>_all.csv`: **all properties** (adds `Full date`) [S].
  - `Habit Tracker <id>/`: one `.md` per row, named `<row title> <row id>.md` [S].
- The CSVs start with a **UTF-8 BOM**. Values are quoted, and titles can keep trailing spaces (`"@December 1, 2024 "`) [S].
- The CSV rows carry **no page ID**. Match rows to `.md` files through the folder, not the CSV. Relation columns hold relative `.md` paths ([N2O] `correctCSVLinks`). Form views cannot be exported [N].

## Images and attachments

- Attachments sit in the **owning page's subfolder**, next to its subpages: `Attachment Tests <id>/felis-catus.jpg`. They are linked relatively, with URL encoding [SH]. The Markdown export uses the same folder convention: [N2O] strips IDs from `.png` paths like `Page%20<id>/image.png`.
- **Attachment filenames carry no ID**, so two pages can each have an `image.png`. The folder, which does carry the ID, keeps them apart.
- **Non-ASCII filenames are percent-encoded on disk**, for example `%D0%BA%D0%BE%D1%88….jpg`. The link to them is then double-encoded (`%25D0…`) [SH]. "For some unicode, Notion destroys the filename completely" ([OI] `parse-info.ts`). Decode once with `decodeURIComponent` to get the real name, and sanitise it. Korean names can arrive NFD-decomposed ([OI #348](https://github.com/obsidianmd/obsidian-importer/issues/348)); normalise to NFC.
- The workspace export includes "any files you've uploaded" [N]. The PDF export has an option to leave out files and images; [N] describes it only for PDF.

## Are page IDs stable across two exports?

**Yes, for the same page. Match on the ID, never on the path.**

- The ID in the filename is the page's UUID, the same one that ends its URL [S][API]. It is the page's identity in Notion, not something the export makes up. So exporting the same tree twice gives the same IDs. The two samples come from different workspaces, so I could not diff them; this conclusion follows from the ID being the page UUID.
- **Duplicating** a page creates a new page with a new URL, so a new ID (inference). Moving or renaming a page keeps its ID, but its **path and filename change**. That is why the path is no use as a key.
- Notion offers no way to re-import an export ("You can't instantly recreate your workspace by reuploading your exported workspace content" [N]), so there is no round-trip guarantee to lean on beyond the ID.
- obsidian-importer stores the ID in the note's front matter (`idProperty = NOTION_ID_PROPERTY`) and passes `sourceId: id` to `writeNote` [OI]. That is the same pattern a re-import diff needs.

## Recommendation for the importer

1. **Accept only Markdown & CSV** (the Notion default), and detect HTML exports with a clear message. This mirrors obsidian-importer, which does the reverse. Unwrap the zip-in-zip with **fflate** `unzipSync`: unzip the outer zip, then unzip every `*.zip` at its root, and only there. Strip the `Export-<uuid>/` root and skip `__MACOSX/` and `index.html`.
2. **Key every page by its 32-hex ID** taken from the filename: `/([0-9a-f]{32})\.md$/`. Index all pages in a first pass (ID → title from `# H1`, folder, body). In a second pass rewrite links. A link whose decoded target ends in `<id>.md`, or a `notion.so/...<id>` URL, becomes `[[Title]]`. A target that is missing, including `.csv` database-view links, becomes plain text.
3. **Write notes without IDs in the filename** (`Title.md`) and keep the folder tree. Store the Notion ID in front matter, such as `notion-id: …`. On a title clash in one folder, add a suffix. **Re-import** matches on `notion-id` and lists notes whose content differs.
4. **Databases:** import the row `.md` files as notes, folder = database name. Ignore both CSVs at first (`Key: value` lines already carry the properties). `_all.csv` can come later if wanted.
5. **Attachments:** copy them, keeping the page-folder relative path. Decode the filename once and normalise to NFC. Rewrite `![](…)` to the new relative path or to `![[name]]`.
6. **Leave alone:** `<aside>` callouts can pass through as HTML, or get a one-line `> [!note]` conversion. Don't build toggle or synced-block handling until a real export shows the format.

**Risk to check before building:** `unzipSync` holds the whole export in memory. Workspace exports reach 2–4 GB ([OI #206](https://github.com/obsidianmd/obsidian-importer/issues/206)). If large workspaces matter, use fflate's streaming `Unzip`. Also check Zip64 support, which this research did not verify.

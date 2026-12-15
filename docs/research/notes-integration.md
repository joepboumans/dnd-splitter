# Research: DM notes inside DnD Splitter (Obsidian, Notion, or built-in)

Question (#254): the DM is tired of switching between their notes and the session. What would it take to show and edit notes next to the Map, through (1) an Obsidian vault, (2) the Notion API, or (3) notes built into the app with an existing editor library? For each: what the DM sees and edits, offline behaviour, and rough work size.

Researched 2026-12-15. Sources are linked next to each claim.

## Short answer

| Route | What the DM gets next to the Map | Offline | Size |
|---|---|---|---|
| 1. Obsidian vault (read/write the Markdown files) | Their existing notes: browse, read, edit, follow `[[wikilinks]]`. Obsidian sees edits right away. | Fully offline. | **M** (S if read-only) |
| 2. Notion API | Pages the DM shared with the app, read and edited as Markdown. | No. Cache only. | **L** |
| 3. Built-in notes with an editor library | New notes stored by the app. Nothing carries over from where the DM keeps notes now. | Fully offline. | **M** |

**Recommendation:** routes 1 and 3 are almost the same feature. An Obsidian vault is just a folder of Markdown files, so "a Notes panel that reads and writes Markdown files in a folder the DM picks" covers both: it opens an existing Obsidian vault, or any empty folder for a DM who does not use Obsidian. Build that, with a small editor (CodeMirror 6 for editing Markdown source, `marked` for reading view). Leave Notion out unless a DM asks for it: it needs the network, a token setup, and its page model does not map to files.

## What the app has today

- No editor or Markdown dependency in `package.json`. The only runtime dependency is `fflate`. React 18, Electron 39 and Vite are dev dependencies, bundled at build time.
- The renderer's CSP is `default-src 'self'` (`src/renderer/dm.html`), so the renderer cannot fetch the web or load remote scripts. Web access already goes through the main process with Electron's `net.fetch`, injected into core code (`src/core/open5eWeb.ts`, ADR-0021). A Notion client would follow that pattern.
- File access is in the main process too (`projectStore.ts`, `libraryStore.ts`), with a folder the app remembers in Settings (`settings.libraryFolder`). A notes folder would work the same way as the Library folder.
- Windows run with `sandbox: true, contextIsolation: true` (`src/main/index.ts`). That matches Electron's security checklist ([Electron security](https://www.electronjs.org/docs/latest/tutorial/security)), and none of the routes need it loosened.

## Route 1: Obsidian vault

### Facts

- A vault is a plain folder: "A vault is a folder on your local file system, including any subfolders." Notes are Markdown plain-text files and "you can edit these files with other text editors". Obsidian keeps its own settings in a hidden `.obsidian` folder at the vault root. ([Obsidian: How Obsidian stores data](https://obsidian.md/help/data-storage))
- Obsidian picks up outside edits: "Obsidian automatically refreshes your vault to keep up with any external changes." ([same page](https://obsidian.md/help/data-storage))
- Links are wikilinks by default: `[[Note]]`, `[[Folder/Note]]`, `[[Note#Heading]]`, `[[Note|display text]]`, and embeds `![[Note]]`, `![[image.png]]`. Users can switch to Markdown links (`[Text](Note.md)`) in Settings, so both forms must be handled. Links to non-Markdown files carry the extension. ([Obsidian: Internal links](https://obsidian.md/help/links))
- The `obsidian://` URI scheme lets another program hand off to Obsidian: `open` (vault, file, path), `new` (with `content`, `append`, `prepend`, `overwrite`, `silent`), `search` (query), and more. `vault` takes the vault's name or its 16-character ID; `path` takes an absolute file path and finds the vault itself. Values must be URI-encoded. ([Obsidian URI](https://obsidian.md/help/Extending+Obsidian/Obsidian+URI)) From Electron this is `shell.openExternal`, which the security checklist allows for URLs the app builds itself rather than untrusted ones ([Electron security, item 15](https://www.electronjs.org/docs/latest/tutorial/security)).
- The plugin API is for code running inside Obsidian: a plugin's `main.js` "Must export a default class which extends `Plugin`" ([obsidianmd/obsidian-api](https://github.com/obsidianmd/obsidian-api)). DnD Splitter cannot call it from outside.
- The community plugin Local REST API exposes a vault over HTTPS on `localhost:27124` with a bearer API key and full CRUD on `/vault/{path}`, MIT-licensed, but only while Obsidian is running with the plugin on ([coddingtonbear/obsidian-local-rest-api](https://github.com/coddingtonbear/obsidian-local-rest-api)). Reading the files directly does the same with no running Obsidian and no plugin, so this adds nothing here.

### What the DM would see

A Notes panel on the DM Screen: pick the vault folder once; a file list or quick search over the `.md` files; the open note rendered, with `[[wikilinks]]` that open the linked note in the panel; an edit mode that writes the file back. An "Open in Obsidian" button using `obsidian://open?path=...` for anything the panel does not do (graph, plugins, canvas).

### Limits

- Obsidian-specific syntax beyond plain Markdown (callouts, Dataview queries, plugin blocks, `.canvas` files) would show as plain text unless handled one by one.
- Two writers: if the DM edits the same note in Obsidian and in the app at once, the last save wins. Obsidian reloads external changes; the app would need to watch the open file (or reload on focus) to match.
- Notes stay on the DM Screen only. Nothing goes to the Player Screen unless a later feature sends it.

### Offline and size

Fully offline; it is local files. **M**: main-process store for the folder (list, read, write, watch one file) plus IPC channels, a panel, Markdown rendering with wikilink resolution, and an editor. **S** if read-only (no editor, open in Obsidian to edit).

## Route 2: Notion API

### Facts

- Two ways in. An **internal connection** uses a static API token made in the developer portal by a workspace owner, tied to one workspace. A **public connection** uses OAuth 2.0: the user is sent to Notion, picks pages in a page picker, and is redirected to a registered `redirect_uri` with a code. The code is swapped for tokens with HTTP Basic auth of `CLIENT_ID:CLIENT_SECRET`, which "should be kept on your server". Refreshing returns a new access token and a new refresh token. ([Notion: Authorization](https://developers.notion.com/docs/authorization))
- That secret is the problem for a desktop app: anything shipped in the AppImage or installer is readable. I found no Notion statement that the REST API's token endpoint accepts PKCE without the secret. A community project exists to proxy the exchange because of this ([JamesNZL/notion-oauth-pkce](https://github.com/JamesNZL/notion-oauth-pkce)); treat that as a hint, not a source. So public OAuth needs a small server run by the project, which the app does not have today. The internal-token route avoids it: the DM makes a token, shares the pages with it, and pastes it into the app.
- The connection only sees pages the user shared with it; sharing a parent page shares its children. ([Notion: Authorization](https://developers.notion.com/docs/authorization))
- Rate limits: 180 requests per minute (about 3 per second) on most plans, 600 per minute on Business and Enterprise. Payloads are capped at 1000 block elements and 500 KB; arrays at 100 elements. ([Notion: Request limits](https://developers.notion.com/reference/request-limits)) Appending block children is capped at 100 per request with two levels of nesting ([Append block children](https://developers.notion.com/reference/patch-block-children)).
- Page content can now be read and written as Markdown: `GET /v1/pages/:id/markdown`, `PATCH /v1/pages/:id/markdown` (`update_content`, `insert_content`, `replace_content`), and `POST /v1/pages` with a `markdown` body. It is "Notion-flavored Markdown" (`markdown_version: "v2"`). Some blocks come back as `<unknown>` (link previews, breadcrumbs, templates, child pages not shared), and pages over about 20,000 records are truncated. ([Notion: Working with Markdown content](https://developers.notion.com/guides/data-apis/working-with-markdown-content))

### What the DM would see

A Notes panel listing the shared pages; the open page as Markdown, editable and saved back with the Markdown endpoint. Links to other Notion pages would need resolving through the API. Databases (a common way DMs keep NPCs and locations in Notion) would need the data-source query API on top, with its own limit of about 3 requests per second.

### Limits

- Online only. With no network the panel could show a cached copy, but edits would need a queue and conflict handling against edits made in Notion meanwhile. Table WiFi is not a given.
- Every fetch goes through the main process (`net.fetch`), since the renderer's CSP blocks the web.
- Round-tripping Notion-flavored Markdown through a generic editor risks losing blocks it does not understand; `replace_content` on a page with `<unknown>` blocks needs care.
- Notion can change the API; the Markdown guide already notes version-dependent behaviour.

### Offline and size

Not offline. **L**: token setup UI and safe token storage (`safeStorage`), a main-process client with rate-limit backoff, page list and search, Markdown read/write, a cache, offline/conflict handling, plus the same panel and editor as route 3. Public OAuth adds a hosted token-exchange server.

## Route 3: Notes built into the app with an editor library

### Candidates

Licence, version and last publish from the npm registry on 2026-12-15 (`npm view`). Size is my own measurement: each library's minimal Markdown setup bundled with esbuild `--minify`, React and CSS excluded, then gzipped. It is a relative guide, not the exact cost in this app's Vite build.

| Library | Licence | Latest (published) | Kind | Min / gzip |
|---|---|---|---|---|
| CodeMirror 6 (`codemirror` + `@codemirror/lang-markdown`) | MIT | lang-markdown 6.5.3 (2026-11) | Markdown source editor with syntax highlight | 619 KB / 210 KB |
| Tiptap (`@tiptap/react` + `starter-kit` + `@tiptap/markdown`) | MIT | 3.35.2 (2026-12) | Rich-text (ProseMirror), Markdown in/out | 482 KB / 153 KB |
| Lexical (`@lexical/react` + `@lexical/markdown` + `@lexical/rich-text`) | MIT | 0.54.0 (2026-12) | Rich-text (Meta), Markdown import/export | 491 KB / 164 KB |
| MDXEditor (`@mdxeditor/editor`, a few plugins) | MIT | 4.6.4 (2026-12) | WYSIWYG Markdown, built on Lexical | 636 KB / 205 KB |
| Milkdown Crepe (`@milkdown/crepe`) | MIT | 7.25.0 (2026-12) | WYSIWYG Markdown, batteries included | 2.8 MB / 937 KB |
| BlockNote (`@blocknote/react`) | MPL-2.0; `@blocknote/xl-*` GPL-3.0 or commercial | 0.58.0 (2026-12) | Notion-style blocks | not measured |
| `marked` (render only) | MIT | 18.4.2 (2026-12) | Markdown to HTML | 61 KB / 19 KB |

Notes:

- All are actively published (every one had a release in the last month except `codemirror`'s thin meta-package, whose parts are current).
- Tiptap's Markdown extension is described as an early release that "can be subject to change or may have edge cases" ([Tiptap: Markdown](https://tiptap.dev/docs/editor/markdown)). Rich-text editors that convert to and from Markdown can reformat a file on save (list markers, escaping, unknown syntax). For a DM's Obsidian vault that is a real risk; a source editor like CodeMirror never rewrites what the DM did not touch.
- BlockNote's licence mix ([TypeCellOS/BlockNote](https://github.com/TypeCellOS/BlockNote)) is fine for this MIT app only if the GPL `xl-*` packages are avoided. The MIT options make it unnecessary.
- `marked` does not sanitise HTML. The CSP already blocks inline scripts, but rendering note HTML should still strip raw HTML or sanitise it.
- Size matters less in Electron than on the web (it loads from disk), but Crepe adds about 3 MB minified for features a notes panel does not need.
- This list does not check for accessibility in each editor; CodeMirror, Lexical and ProseMirror-based editors all use real `contenteditable` regions, but that should be checked during the build.

### What the DM would see

The same Notes panel as route 1. Where notes live is a design choice: a notes folder like the Library folder (shared by all Projects), or notes inside the Project file. A folder of `.md` files keeps them readable outside the app and makes route 1 free.

### Offline and size

Fully offline. **M**: storage, IPC, panel, editor. Smaller if notes are plain Markdown files and the editor is CodeMirror (no Markdown conversion to get wrong).

## Suggested first step

One feature, about **M**:

1. Settings remembers a notes folder (any folder; an Obsidian vault works as is). The main process lists, reads, writes and watches `.md` files in it.
2. A Notes panel on the DM Screen: search/list, read view with `marked` (wikilinks and Markdown links both resolve inside the folder, `![[image]]` shown through the main process), edit view with CodeMirror 6 + `@codemirror/lang-markdown`, save writes the file.
3. "Open in Obsidian" via `obsidian://open?path=...` when `.obsidian/` exists in the folder.

This adds IPC channels and a main-process module, so `docs/architecture/README.md` would need updating in that change (see AGENTS.md).

## Open questions for the DM

- Where should the Notes panel sit: a tab in the side panel, a floating window, or a second monitor window?
- Should a note be tied to a Map or Combatant (for example, open the "Goblin cave" note when that Map opens)?
- Is there an existing Obsidian vault to try it on, and does it use plugins such as Dataview whose blocks would show as raw text?

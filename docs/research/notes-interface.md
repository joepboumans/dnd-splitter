# What makes a good note-taking interface?

Research for [#301](https://github.com/joepboumans/dnd-splitter/issues/301), part of the Wayfinder [#300](https://github.com/joepboumans/dnd-splitter/issues/300) (Notes interface redesign). Researched 2026-12-19.

The question: what do well-regarded note apps (Obsidian, Notion, Logseq, Bear, Typora, plus VS Code's Explorer) do for file management, link insertion, formatting bars and `/` menus, live preview, tables, tasks, history navigation and note windows? Which patterns matter for a DM taking notes mid-session beside a battlemap, and which open-source CodeMirror 6 pieces can carry them?

Sources are official help centres, release notes, and the published `.d.ts` files of the CodeMirror packages. Where only a forum or community source exists, it is marked as such.

## Summary of recommendations

1. **Keep every standing decision in #300.** Every one of them matches what the leading apps ship. None needs reversing.
2. **Add `@codemirror/autocomplete`**, the only new dependency. It covers the `[[` picker, the `/` menu and the `#` heading step. Its `section`, `detail`, `info` and `addToOptions` fields give the IDE-style rows (file, folder, what gets inserted) with no custom popup.
3. **Run `[[` in two steps, as Obsidian does.** `[[` lists Notes and images. Typing `#` after a Note name lists that Note's headings, and `[[#` lists headings in the current Note. Prefix `!` for image embeds. Use `|` for display text.
4. **Rename must rewrite links.** Obsidian updates internal links on rename by default. Without that, rename and Move to... silently break `[[links]]`. This is not yet in the #300 target list.
5. **Delete goes to the system trash by default** (Obsidian's default; VS Code too). Add **undo for file operations** in the tree (VS Code). Both protect a DM who misclicks mid-session.
6. **Tables: render, plus a right-click menu to add or remove rows and columns** (Obsidian Live Preview and Typora both do this). Add an Insert Table action in the bar. Skip drag-to-move rows, sort and alignment for now.
7. **Mouse back/forward: handle both paths.** In the renderer, listen for `MouseEvent.button` 3/4 scoped to the drawer. On Windows, Electron may deliver the mouse Back button as the `app-command` event `browser-backward` on the BrowserWindow, so a renderer-only handler can miss it. Obsidian had exactly this bug in pop-out windows (forum report).

## Findings by area

### File tree and file management

| Pattern | Who does it | Source |
|---|---|---|
| New note / New folder buttons at the top of the tree; right-click a folder to create inside it; type the name inline, Enter to confirm | Obsidian | [File explorer](https://obsidian.md/help/Plugins/File+explorer) |
| Top-button location is a setting; a right-clicked folder overrides it | Obsidian | [File explorer](https://obsidian.md/help/Plugins/File+explorer) |
| Move by drag and drop onto a folder; Shift-click range select, Alt/Opt-click multi-select | Obsidian, VS Code | [File explorer](https://obsidian.md/help/Plugins/File+explorer), [VS Code UI](https://code.visualstudio.com/docs/getstarted/userinterface) |
| "Move file to..." opens a **searchable folder list** | Obsidian | [File explorer](https://obsidian.md/help/Plugins/File+explorer) |
| Expand all / Collapse all buttons in the tree header | Obsidian | [File explorer](https://obsidian.md/help/Plugins/File+explorer) |
| Rename from the tree, from the Note title, or with `F2` | Obsidian | [Manage notes](https://obsidian.md/help/manage-notes) |
| **Links auto-update on rename** (optionally ask first) | Obsidian | [Links](https://obsidian.md/help/links) |
| Delete: system trash (default), app `.trash` folder, or permanent | Obsidian | [Manage notes](https://obsidian.md/help/manage-notes) |
| Undo/redo for delete, rename, copy, move, new file, new folder; separate stack from the editor, chosen by focus; confirms destructive undos | VS Code | [v1.52](https://code.visualstudio.com/updates/v1_52), [v1.53](https://code.visualstudio.com/updates/v1_53), [v1.64](https://code.visualstudio.com/updates/v1_64) |
| Type-to-filter in the tree (filter or highlight, fuzzy or exact); folders with matches get a badge | VS Code | [VS Code UI](https://code.visualstudio.com/docs/getstarted/userinterface) |
| Sidebar drag to reorder and nest pages | Notion | [Writing and editing basics](https://www.notion.com/help/writing-and-editing-basics) |

**What fits the DM:** the #300 target list (right-click New Note here / New folder here / Rename / Move to... / Delete, drag and drop, inline naming, searchable folder picker) is the Obsidian set almost word for word. Three gaps are worth adding:

- link rewrite on rename and move
- trash-by-default delete
- undo of file operations

Multi-select and type-to-filter are optional. The thin bar already has Search.

### Link insertion (`[[`)

Obsidian ([Links](https://obsidian.md/help/links)):
- `[[` opens file suggestions. Choosing one inserts the link.
- `[[#` lists headings in the current note. `[[Note#Heading` targets another note's heading. `[[## term]]` searches headings across the whole vault.
- `^` lists blocks (paragraph-level ids).
- `!` before a link embeds the target (images, notes).
- `[[Note|Text]]` sets display text.

Bear also uses `[[` with aliases ([Bear editor](https://bear.app/faq/how-to-use-bears-editor/)). Notion inserts links through a "Mention a page" option ([basics](https://www.notion.com/help/writing-and-editing-basics)). Its shortcuts page lists `[[` for linking and creating pages (seen in search-result summaries; the page was not read in full). Logseq's `[[` searches all pages, and `((` searches blocks. That claim comes from a community forum and an issue, as Logseq's own docs page would not load.

Typora has no picker. It links by relative path plus a heading slug (`Readme1.md#header-1`), follows links with Ctrl+click, and offers to create a missing target file ([Typora Links](https://support.typora.io/Links/)).

**What fits the DM:** the #300 decision (an IDE-style picker over Notes, headings and images) matches Obsidian. Implement it as Obsidian's two steps: first the file, then `#` for headings. Do not put every heading of every Note into one flat list. That list would grow large, and the two-step flow is what users of the other apps expect. Skip block (`^`) links: they need ids written into the file. Typora's "create the missing Note" on follow is cheap and helps mid-session.

### Formatting bar and `/` menu

- **Bear:** a B·I·U button at the top right opens the Formatting Bar. It has headings, lists, todos, tables, links, photos and attachments, so users "don't need to type any Markdown". Some buttons have an arrow for sub-options, such as heading level ([Bear editor](https://bear.app/faq/how-to-use-bears-editor/); arrow detail from Bear's FAQ via search summary). Shortcuts are ⌘B / ⌘I / ⌘U / ⌘K for link ([Bear Markdown FAQ](https://bear.app/faq/how-to-use-markdown-in-bear/), via search summary).
- **Notion:**
  - `/` opens a menu of block types, actions and colours. Recently used items rise to the top, and `Esc` dismisses it.
  - A `+` in the left margin opens the same insert menu.
  - Selecting text shows an edit bar.
  - Markdown shortcuts still work: `#`, `-`, `[]`, `>` ([basics](https://www.notion.com/help/writing-and-editing-basics), [slash commands](https://www.notion.com/help/guides/using-slash-commands)).
- **Logseq:** `/` opens only at the start of a line or after whitespace. It does not open inside `and/or` or `[[Fruit/Pear`. This is from a third-party issue that documents Logseq behaviour, so it is not first-party.
- **Obsidian:** formatting comes from commands, hotkeys and a right-click "Insert" submenu. Insert → Table is one entry ([Advanced syntax](https://obsidian.md/help/advanced-syntax)).

**What fits the DM:** the #300 bar (Heading ▾, Bold, Italic, List, Task, Quote/Callout ▾, Link to Note, Image, Table, Code) is the Bear model, which targets people who do not know Markdown. Two details to copy:

- Trigger `/` only at line start or after whitespace (Logseq), so a path or "and/or" never pops a menu.
- Put recently used items first in the `/` menu (Notion).

Give each bar button a tooltip that names its Markdown and its shortcut. That way the bar also teaches the syntax.

### Live preview

- **Obsidian:** Live Preview is the default editing mode. It hides most syntax, which comes back only where the cursor is. Source mode shows everything, and Reading view is read-only. `Ctrl+E` toggles ([Edit and read](https://obsidian.md/help/edit-and-read)).
- **Typora:** inline markers hide once typed, and block markers disappear once rendered ([Quick start](https://support.typora.io/Quick-Start/)).
- **Bear:** offers a "Hide Markdown" setting ([Bear editor](https://bear.app/faq/how-to-use-bears-editor/)).

v1.2 already builds this on CodeMirror decorations (`src/renderer/src/dm/livePreview.ts` on `feat/v1.2`). The CodeMirror pattern is `Decoration.replace` to hide syntax, `Decoration.widget` for controls such as task boxes, and `EditorView.atomicRanges` so the cursor skips a replaced range in one step ([decoration example](https://codemirror.net/examples/decoration/)). No change of direction is needed.

### Tables

- **Obsidian Live Preview:** right-click a table to add or delete rows and columns, sort, move rows and columns, or set alignment. Insert Table comes from the command palette or right-click Insert ([Advanced syntax](https://obsidian.md/help/advanced-syntax)).
- **Typora:**
  - A toolbar appears above the table when the cursor is inside it.
  - `Ctrl+Enter` adds a row below, and Tab can add rows.
  - `Shift+Ctrl+Backspace` deletes a row.
  - Columns are added and removed from the context menu.
  - Rows and columns move by dragging their border ([Table editing](https://support.typora.io/Table-Editing/)).

**Recommendation for the open #300 question:** render tables, and give them a right-click menu with Add row above/below, Add column left/right, Delete row and Delete column. Add `Ctrl+Enter` for a new row. Both reference apps treat this as the baseline. Leave sort, alignment and drag-to-move out of the first spec.

### Task lists

Obsidian uses `- [ ]` and `- [x]`, and any character in the brackets counts as done. `Tab` / `Shift+Tab` indent and outdent list items ([Basic syntax](https://obsidian.md/help/syntax)). Notion turns `[]` into a to-do ([basics](https://www.notion.com/help/writing-and-editing-basics)). The CodeMirror checkbox example renders a widget whose `ignoreEvent()` returns false, so the plugin's `mousedown` handler can toggle the source text ([decoration example](https://codemirror.net/examples/decoration/)).

Per #229, the rendered task box must be the app's icon tick (Check/Square), not an `<input type="checkbox">`. `@codemirror/lang-markdown`'s `insertNewlineContinueMarkup` already continues lists and quotes on Enter, and `deleteMarkupBackward` removes one level on Backspace (`markdownKeymap`, from the package's `index.d.ts`, v6.5.3).

### History navigation (mouse back/forward)

- **Obsidian:** Navigate back/forward defaults to `Ctrl/Cmd+Alt+←/→` and is rebindable. Users report that mouse side buttons work in the main window. A bug report said they failed in pop-out windows, and a later comment says this was fixed in 1.7.1. Obsidian navigates the *active* tab, not the one under the pointer, and a plugin (Pane Relief) exists to change that ([forum: separate window](https://forum.obsidian.md/t/navigate-forward-backwards-mouse-buttons-does-not-work-on-separate-window/80618), [Pane Relief](https://community.obsidian.md/plugins/pane-relief)). These are community sources. No official help page covers this.
- **DOM:** `MouseEvent.button` is `3` for "typically the Browser Back button" and `4` for Forward. Users can remap it, and it is reliable only on `mousedown`/`mouseup`/`click` ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/MouseEvent/button)).
- **Electron:** on Windows and Linux, `BrowserWindow` emits `'app-command'`, for example `browser-backward` and `browser-forward`, "as well as the 'Back' button built into some mice on Windows" ([Electron BrowserWindow](https://www.electronjs.org/docs/latest/api/browser-window)).

**What fits the DM:** the #300 decision ("while the pointer is over the Notes drawer") is better than Obsidian's default, which acts on the active tab. Spec both input paths:

- renderer `mouseup` with button 3/4, with a hit test on the drawer
- main-process `app-command` forwarded over IPC, with the renderer checking whether the pointer was last over the drawer

Also add a keyboard binding, such as `Alt+←/→`, and list it in the help overlay. Write an e2e test for the floating window, which is where Obsidian's bug showed up.

### Floating or docked note windows

Obsidian offers pop-out OS windows tied to the vault window ([Pop-out windows](https://obsidian.md/help/pop-out-windows)), which #300 rules out. Its Page preview shows a linked note's contents on hover, without opening it. In the editor this needs `Ctrl/Cmd` held ([Page preview](https://obsidian.md/help/plugins/page-preview)). For a DM beside a battlemap, a Ctrl-hover preview of a `[[link]]` gives a quick glance (a monster, an NPC) without leaving the current Note. It is optional and would make a good follow-up spec.

## CodeMirror 6 pieces

Already in `package.json`: `@codemirror/state`, `view`, `commands`, `language` and `lang-markdown`. Only `@codemirror/autocomplete` needs adding. Facts below are from the packages' `index.d.ts` (autocomplete 6.20.4, lang-markdown 6.5.3) and the [autocompletion example](https://codemirror.net/examples/autocompletion/).

| Need | Piece |
|---|---|
| `[[` picker, `#` headings step, `!` images | `autocompletion({ override: [source] })`. The source uses `context.matchBefore(/\[\[[^\]]*/)` and returns `{ from, options, validFor }`. It may be async, so it can ask the main process for the Notes index. Set `filter: false` to rank results yourself. |
| Rows showing file, folder and what gets inserted | `Completion.label` / `displayLabel`, `detail` (short text after the label), `info` (side panel; a string or a DOM node, async allowed), `section` (grouped headings: "Notes", "Headings", "Images"), `type` (icon), `boost` |
| Custom row parts (a folder path, a thumbnail) | `autocompletion({ addToOptions: [{ render, position }] })`. Default positions are icon 20, label 50, detail 80. Also `optionClass` and `tooltipClass`. |
| Insert something other than the label (for example `[[Folder/Note#Heading]]`, closing `]]`) | `Completion.apply`, a string or `(view, completion, from, to) => void`. Use `snippetCompletion(template, completion)` for templates with tab stops, such as a table skeleton. |
| `/` menu at line start | Same `autocompletion`, a second source that returns `null` unless `matchBefore(/(^|\s)\/\w*/)` matches. Bar actions and `/` items can share one list of commands. |
| Opening, closing and navigating the list | `startCompletion`, `closeCompletion`, `acceptCompletion`, `moveCompletionSelection`, `completionKeymap`; `completionStatus(state)` to avoid key conflicts (Esc, Enter) |
| Auto-close `[[` → `]]`, `**` | `closeBrackets()` with `closeBracketsKeymap` (brackets come from language data) |
| Continue lists, tasks and quotes on Enter; outdent on Backspace | `markdownKeymap` (`insertNewlineContinueMarkup`, `deleteMarkupBackward`) in `@codemirror/lang-markdown` |
| GFM tables, task lists, strikethrough in the parse tree | `markdownLanguage` ("GFM plus subscript, superscript, and emoji") |
| Paste a URL over a selection to make a link | `markdown({ pasteURLAsLink: true })` / `pasteURLAsLink` |
| Hide syntax, task ticks, table rendering | `Decoration.replace` / `widget` / `mark` / `line`, `ViewPlugin`, `EditorView.atomicRanges` (already used in v1.2's `livePreview.ts`) |
| Bold / italic / heading toggles for the bar | Not provided by any `@codemirror` package. Write a small command that wraps or unwraps the selection with `view.dispatch({ changes })`, using `state.changeByRange` for multiple cursors. |
| Find in a Note (optional) | `@codemirror/search`, not installed yet |

## Impact on the standing decisions in #300

- **Unchanged:**
  - formatting bar plus `/` menu
  - `[[` picker over Notes, headings and images
  - folded thin tree bar that opens on click
  - mouse buttons scoped to the drawer
  - the right-click / drag / inline-naming / Move to... file targets
- **Refined:**
  - `[[` works in two steps: Note, then `#heading`.
  - `/` triggers only at line start or after whitespace.
  - The mouse-button spec covers both the renderer `button` 3/4 path and Electron's `app-command`.
- **Added to the file-management target:**
  - link rewrite on rename and move
  - delete to system trash
  - undo for file operations
- **Answers to "Not yet specified":**
  - Tables: render, plus right-click add/remove rows and columns, plus `Ctrl+Enter` for a new row.
  - Shortcuts: the common set across Bear, Obsidian and Notion is `Ctrl+B` / `Ctrl+I` / `Ctrl+K` (link), `F2` (rename), `Ctrl+N` (new Note), and `Alt+←/→` or `Ctrl+Alt+←/→` (back/forward). Each needs a help overlay row.

## Gaps

- Logseq's official docs would not load (the page exceeded the size limit). Logseq claims rest on community sources and are marked as such.
- Notion's slash-menu page does not document filtering, keyboard navigation or the selection toolbar's buttons.
- No official Obsidian page documents mouse-button navigation. That evidence is forum-only.

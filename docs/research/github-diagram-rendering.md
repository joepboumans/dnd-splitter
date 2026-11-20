# What GitHub renders for diagrams in PRs and repo files

Research for [#148](https://github.com/joepboumans/dnd-splitter/issues/148) (part of map [#141](https://github.com/joepboumans/dnd-splitter/issues/141)). Checked on 2026-11-20.

**Short answer:** GitHub renders **Mermaid** natively everywhere that matters to us: PR descriptions, PR and issue comments, Markdown files, and standalone `.mmd`/`.mermaid` files. The Mermaid in use is **12.3.0**, and it follows the viewer's light or dark theme. GitHub does **not** render **PlantUML**; it only syntax-highlights it. No view in a PR shows a *rendered* diff of a diagram source. The nearest options are a Markdown rich diff and image or SVG diffs of committed renders.

## Sources

- [S1] GitHub Docs, *Creating diagrams*: https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams
- [S2] GitHub Docs, *Working with non-code files*: https://docs.github.com/en/repositories/working-with-files/using-files/working-with-non-code-files
- [S3] GitHub Blog, *Include diagrams in your Markdown files with Mermaid* (2022-02-14, updated 2024-07-23): https://github.blog/developer-skills/github/include-diagrams-markdown-files-mermaid/
- [S4] GitHub Changelog, *Pull request "Files changed" public preview experience, July 31 updates* (2025-07-31): https://github.blog/changelog/2025-07-31-pull-request-files-changed-public-preview-experience-july-31-updates/
- [S5] GitHub Blog, *Rendered Prose Diffs* (2014, updated 2019): https://github.blog/news-insights/rendered-prose-diffs/
- [S6] GitHub Docs, *Basic writing and formatting syntax*: https://docs.github.com/en/get-started/writing-on-github/getting-started-with-writing-and-formatting-on-github/basic-writing-and-formatting-syntax
- [S7] GitHub Docs, *Attaching files*: https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/attaching-files
- [S8] Mermaid docs, *Usage* (securityLevel): https://mermaid.js.org/config/usage.html
- [S9] Mermaid docs, *Config schema* (maxTextSize, maxEdges, secure): https://mermaid.js.org/config/schema-docs/config.html
- [P1] **Probe, GitHub Markdown API:** `gh api markdown -f mode=gfm` on a `mermaid` block and a `plantuml` block (2026-11-20).
- [P2] **Probe, GitHub's Mermaid renderer bundle:** `https://viewscreen.githubusercontent.com/static/assets/mermaidMarkdown-295c87097d1a6081bcc4.js`, loaded by the iframe page `https://viewscreen.githubusercontent.com/markdown/mermaid` (fetched 2026-11-20). This is minified production code, so it is a primary source for what runs today, but the asset hash changes when GitHub redeploys.

## 1. Which formats render, and where

| Format | Markdown fence in PR description, comments, issues, discussions, wiki | Standalone file in repo | Notes |
|---|---|---|---|
| Mermaid | Yes, with the `mermaid` fence [S1] | Yes, for `.mmd` and `.mermaid` [S2] | Rendered client-side in a sandboxed iframe [S3] |
| GeoJSON / TopoJSON | Yes, with the `geojson`/`topojson` fence, as an interactive map [S1] | Yes, for `.geojson`/`.topojson` [S2] | Leaflet; CRS84 only; over 10 MB will not render [S2] |
| ASCII STL (3D) | Yes, with the `stl` fence [S1] | Yes, for `.stl` [S2] | Needs WebGL; over 10 MB will not display [S2] |
| PlantUML | **No.** The `plantuml` fence comes back as a syntax-highlighted `<pre>` (`highlight-source-wsd`) [P1] | **No** (shown as source) | Not in GitHub's list of diagram syntaxes [S1] |
| ASCII art | Only as a plain code block | Only as text | No special rendering |
| SVG / PNG images | Yes, via `![]()` or `<img>`/`<picture>` [S6]; SVG uploads are allowed in comments, up to 10 MB per image [S7] | Yes, image viewer [S2] | SVGs have no inline scripting or animation; may not render in Firefox [S2] |

Where Mermaid renders: "Diagram rendering is available in GitHub Issues, GitHub Discussions, pull requests, wikis, and Markdown files." [S1]

How it works: the HTML pipeline swaps the fence for a placeholder. A JavaScript-enabled browser then loads an iframe from `viewscreen.githubusercontent.com`, which runs Mermaid.js [S3]. Probe [P1] confirms this: the API returns a `<section data-type="mermaid" data-src="https://viewscreen.githubusercontent.com/markdown/mermaid…">` that holds the raw source. Clients that don't run JavaScript, such as the API, email notifications and some IDE previews, see only the raw code [S3].

Relative image paths are rewritten per branch in **repo files**. In **issues and PRs** you need a `../blob/<branch>/path?raw=true`-style link or an uploaded attachment [S6]. So a PR description cannot embed `docs/architecture/foo.svg` from the PR's own branch by a plain relative path.

## 2. Mermaid version, diagram types and limits

- **Version:** GitHub's renderer runs **Mermaid 12.3.0**. The bundle calls `renderer.draw(e,t,"12.3.0",C)` [P2]. GitHub's documented way to check is a `mermaid` fence that contains only `info`, which renders the version [S1].
- **Diagram types:** the bundle registers detectors for flowchart (dagre and `flowchart-elk`), sequence, class, state, ER, gantt, pie, journey, gitGraph, requirement, mindmap, timeline, quadrantChart, xychart, sankey, block, packet, architecture, kanban, radar, treemap, venn, ishikawa, plus newer types (railroad, wardley, usecase, treeView, swimlane, eventmodeling, cynefin and others) [P2]. ELK layout code is present [P2]. Docs only promise "flow charts, sequence diagrams, pie charts" as examples [S1].
- **GitHub's init config** [P2]:
  ```js
  initialize({ startOnLoad:false,
    secure:["secure","securityLevel","startOnLoad","maxTextSize"],
    securityLevel:"antiscript",
    flowchart:{diagramPadding:48}, gantt:{useWidth:1200}, pie:{useWidth:1200},
    sequence:{diagramMarginY:40},
    theme: htmlDataColorMode==="dark" ? "dark" : "default" })
  ```
- **Size limits:** GitHub keeps Mermaid's defaults, **`maxTextSize` 50,000 characters** and **`maxEdges` 500** [P2][S9]. `maxTextSize` is in GitHub's `secure` list, so a diagram cannot raise it with frontmatter or `%%{init}%%` [S9]. GitHub documents no other size limit for `.mmd` files [S2].
- **Theming and dark mode:** the iframe follows the viewer's GitHub colour mode and picks Mermaid's `dark` or `default` theme [P2]. `theme` is not a secure key, so a per-diagram `%%{init: {"theme": …}}%%` or frontmatter can override it, but then the diagram no longer follows dark mode. Hard-coded `style`/`classDef` colours also ignore dark mode. For images, `<picture>` is supported [S6] and is the usual way to swap light and dark variants.
- **Clickable links:** `securityLevel:"antiscript"` allows HTML in labels with scripts stripped and **enables `click` functionality** in Mermaid [S8][P2]. However, the diagram runs inside GitHub's sandboxed cross-origin iframe [S3], so `click` callbacks into page JS cannot work, and whether URL links navigate depends on the iframe sandbox. **Not verified in a browser.** Treat in-diagram links as unreliable and put links in the surrounding Markdown.
- **Errors:** on a parse error, Mermaid draws its "Syntax error in text / mermaid version …" error diagram in place (`suppressErrorRendering` is left at its default `false`) [P2][S9]. You see it only when the page is viewed; GitHub does not reject the commit or comment.
- **Known issues** GitHub lists: extra padding in sequence diagrams, actor popover menus that don't work, and "Not all charts are a11y compliant" [S2]. "You may observe errors if you run a third-party Mermaid plugin" [S1].
- **Version drift:** GitHub upgrades Mermaid without announcement (no changelog entry found), and our local `@mermaid-js/mermaid-cli` may run a different version. A diagram that passes `arch:check` locally can still fail on GitHub for very new syntax, and the reverse.

## 3. Showing a diagram *diff* in a PR

- **No rendered diff for `.mmd`.** No source documents a rich diff for Mermaid files. [S2] lists rendered diffs only for prose formats (Markdown, AsciiDoc, RST, …) and images. A changed `.mmd` shows as a text diff, and "View file" on the head branch shows the rendered *new* version only.
- **Markdown rich diff:** PR "Files changed" can show source or rendered views for Markdown and other prose formats, with added and removed content highlighted [S2][S5]. GitHub warns that it "can't always produce a rendered view" for large or complex changes, and that embedded HTML is not fully covered [S2]. Whether Mermaid fences inside a rendered prose diff draw as diagrams is **not documented and not verified here**.
- **Images and SVG:** image diffs offer 2-up, swipe and onion skin [S2]. The new Files-changed experience gives "Rich diff previews … for image and markdown files", and "For markdown and `.svg` files you can toggle between a source view or a rich preview" [S4]. This needs **committed rendered output**.
- **Practical substitute:** put before and after diagrams in the **PR description** as two `mermaid` fences (or one with changed nodes highlighted via `classDef`). This renders in place with no committed binaries.

## 4. How this compares to our `docs/architecture/` setup

Current setup (see `docs/architecture/README.md`):

- 28 `.mmd` and 7 `.puml` sources are committed. Renders go to `docs/architecture/.rendered/`, which is gitignored, so no `.svg` or `.png` is committed. The READMEs **link** to the `.mmd` files rather than embedding `mermaid` fences.
- The `.mmd` files **render natively** when opened on GitHub [S2]. Our largest is `modules/renderer-dm/generated/madge-renderer-dm.mmd`, at about 24 KB with about 365 edge lines, which is under the 50,000-character and 500-edge limits [P2][S9]. Bigger generated dependency graphs could hit `maxEdges` 500.
- The 7 `.puml` files (tplant class diagrams) are **never rendered by GitHub** [P1][S1]. On GitHub they are text only, and they need Java and Graphviz locally to view.
- None of the setup gives PR reviewers a rendered diff. Changed `.mmd`/`.puml` files show as text, and the rendered SVGs are gitignored, so the SVG rich diff [S4] cannot apply.

## Implications for choosing a diagram workflow

1. **Mermaid-only is the format that works on GitHub with no tooling:** in repo files, READMEs, PR descriptions and comments, with dark mode handled for us. PlantUML costs reviewers a local Java toolchain. Converting the tplant class diagrams to Mermaid `classDiagram`, or dropping them, removes that cost.
2. **Embed rather than only link:** putting `mermaid` fences in the module READMEs makes the diagrams show inline on the README and in the Markdown rich diff. Linked `.mmd` files need a click and never get a rendered diff. The tradeoff is that the generator would have to write into the README, or the README duplicates the source.
3. **For diagram changes in a PR, put the diagram in the PR description** (agents can paste the changed `mermaid` block, optionally before and after). This is the only zero-binary way to show reviewers the rendered change. Committing SVGs would get the swipe and onion-skin diff [S4], but it reverses the current "no committed renders" rule and adds churn.
4. **Avoid features that GitHub breaks:** hard-coded colours (dark mode), `click` links, `%%{init}%%` theme overrides, and very new syntax (GitHub is on 12.3.0; pin the local `mermaid-cli` close to it so `arch:check` matches what GitHub shows). Keep generated graphs well under 500 edges and 50k characters, which also helps readability.

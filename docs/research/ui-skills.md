# Which installable skills help prototype or structure the DM Screen's UI?

Research for the map "Wayfinder: a DM Screen without the Top bar". Checked 2026-12-02. Nothing was installed.

## Answer in short

Only two skills that are not installed yet are worth adding, and both are optional. **`playground`** (Anthropic, official marketplace) builds a single HTML file with sliders and a live preview. It fits the small, numeric questions the prototype tickets ask, such as sizes, gaps and positions. **`playwright`** (Microsoft MCP, official marketplace) only adds screenshots of a dev server, and the repo already drives Electron with `@playwright/test`. The installed `prototype` skill stays the main tool, because its `?variant=` switcher runs inside the real DM Screen. That matters here: the questions are about where controls sit next to a Pixi Map, and a mockup that leaves out the Map can't answer them. Skip the design-system generators and design-tool connectors (Figma, Superdesign, Canva, Miro, theme-factory, web-artifacts-builder, community "ui-design-system" skills). They either expect Tailwind or shadcn, need an outside account, or create tokens the project already keeps as CSS variables.

## Already installed (do not duplicate)

| Where | What | Relevant to UI |
|---|---|---|
| `.claude/skills/` (repo) | mattpocock skills incl. `prototype` (UI.md: 3–5 structurally different variants on an existing route, `?variant=` switcher, floating bottom bar; throwaway branch capture), `research`, `wayfinder`, `codebase-design` | `prototype` is the main tool |
| `~/.claude/plugins` user plugins | `frontend-design@claude-plugins-official` 1.1.1, `mattpocock-skills` 1.3.1, `ponytail` 5.3.3 (`~/.claude/plugins/installed_plugins.json`) | `frontend-design` gives aesthetic direction |
| `~/.claude/skills` | `graphify` only | no |
| Built into Claude Code in this session | `run` (launch and screenshot the app), `dataviz`, claude.ai artifacts with a "Design" type | `run` can screenshot each variant |
| Repo | `@playwright/test` ^1.49.1 with Electron e2e in `e2e/`; `prototypes/demo-map.js` and `.png`; 10+ earlier `prototype:` commits on throwaway branches | prototype setup already exists |

## Candidates found

Sources: the official marketplace manifest `anthropics/claude-plugins-official/.claude-plugin/marketplace.json` (316 plugins, local clone at `~/.claude/plugins/marketplaces/claude-plugins-official`), the `anthropics/skills` repo, and each plugin's own repo.

| Candidate | Source | What it does (from its own README/SKILL.md) | Fit for Electron + React + Pixi, plain CSS vars, lucide-react, no component lib |
|---|---|---|---|
| **playground** | official, `plugins/playground` | Single self-contained HTML file: controls on one side, live preview, generated prompt with copy button. Templates include `design-playground` ("components, layouts, spacing, color, typography") and `code-map`. Rules: no external deps, 3–5 presets, live update. | **Good for tuning one variant.** Uses plain HTML and CSS, so the project's CSS variables can be pasted in. It cannot run Pixi or the real app state, so use it after `prototype` has chosen the layout. |
| **playwright** | official, `external_plugins/playwright` (`npx @playwright/mcp@latest`) | MCP browser automation: navigate, click, screenshot. | **Marginal.** It works on the renderer through the Vite dev URL, but the DM Screen needs Electron's preload and IPC. The repo's e2e harness and the built-in `run` skill already take screenshots of the real app. |
| webapp-testing | `anthropics/skills` | Python Playwright scripts plus a `with_server.py` helper. | Skip. It overlaps with the repo's TypeScript Playwright and adds Python. |
| frontend-design | official (already installed) | Aesthetic direction, typography, avoiding templated looks. | Already installed. |
| web-artifacts-builder | `anthropics/skills` | claude.ai artifacts built with React 18, Tailwind and shadcn/ui. | Skip. The project has no Tailwind or shadcn, and the output is a claude.ai artifact rather than the app. |
| theme-factory / brand-guidelines / canvas-design | `anthropics/skills` | 10 preset themes for decks and docs, Anthropic's brand, and poster art. | Skip. These target decks, documents and art, not app layout. |
| figma | official, `figma/mcp-server-guide` | Reads design files and tokens, generates code from frames, writes to the canvas. Starter or View seats get 6 tool calls a month. | Skip. There are no Figma files, and it needs a paid seat to be useful. |
| superdesign | official listing, `superdesigndev/superdesign-skill` | "Infinite canvas" drafts that read the codebase and set up a design system. Needs `@superdesign/cli` and `superdesign login`. | Skip. It needs an outside account and CLI, and its drafts can't contain the live Pixi Map. |
| canva / miro / adobe | official, `design` category | Connectors to outside design tools. | Skip. They need outside accounts and are not for app layout. |
| Community design-system skills, e.g. `ui-design-system` (alirezarezvani, davila7, samhvw8), `design-system-tokens` (orchestkit), and a skill that audits against `design-system.md` | listings on skills.sh, claudemarketplaces.com and claudeskills.info ([search](https://skills.sh/davila7/claude-code-templates/ui-design-system), [tokens](https://skills.sh/yonatangross/orchestkit/design-system-tokens), [samhvw8](https://smithery.ai/skills/samhvw8/ui-design-system)) | Generate tokens, component docs and breakpoints. One audits for drift (too many greys, uneven button heights). | Skip installing. Several target Tailwind, Radix or shadcn, some listings still contain TODO text, and none were opened past the listing page. The drift-audit idea is the only useful part, and `styles.css` already holds the theme in about 27 custom properties (`--panel`, `--accent`, `--line`, ...). A drift check can be one grep for hard-coded colours. |

## How the map's prototype tickets would use them

- **"Where do Send, Revert, Undo and Redo live without the Top bar?"** Use `prototype` (UI.md sub-shape A). Mount 3 or 4 placements in the real DM Screen with `?variant=`, for example next to the tool rail, in a floating corner cluster, or in the Context Panel header. Use `lucide-react` icons and the existing CSS variables, then screenshot each variant with `run` or the e2e harness. `playground` doesn't help here because the question is about structure, not values.
- **"What does a compact Turn banner floating on the Map look like?"** First use `prototype` to choose where the banner sits and what it shows on top of the Pixi Map (`prototypes/demo-map.*`). Then, optionally, use `playground` with the `design-playground` template to tune the chosen banner's size, opacity, padding and corner against a screenshot of the Map. Its copyable prompt becomes the spec for the real CSS. `frontend-design` can help if the banner needs its own look.
- **"How does the Combat Tracker header fit in one row?"** Use `prototype` with 3 header layouts at the real Context Panel width and with real Combatant data, then pick by screenshot. `playground` would only help to tune the breakpoint or which items collapse first.

## Not checked

- I did not install or run any of the candidates. The fit judgments come from each one's README or SKILL.md.
- I did not open the community skills' repos, only their listing pages.
- I did not check whether `@playwright/mcp` can attach to Electron through a CDP endpoint.

# Change impact: which cards to open first

A catalog: find the change you are making, open the cards in that row, and read their **If you change this**. It
never copies a card's Hits; if this table and a card disagree, fix the card, then this row.

## Changing something inside the tree

| If you are changing | Open |
|---|---|
| a new or changed Command | [Dispatch](../processes/dispatch.md), [Session](../objects/project/session.md) |
| what players see of the Map | [Send and Revert](../processes/send-and-revert.md), [Unsent Changes](../objects/screens/unsent-changes.md), [Table View window](../objects/screens/table-view-window.md) |
| anything saved in a Project | [Project](../objects/project/project.md), [Project file](../objects/project/project-file.md), [Save and Load](../processes/save-and-load.md) |
| Grid, Calibration or sizes in feet | [Grid and Calibration](../objects/project/grid-and-calibration.md), [Map Piece](../objects/project/map-piece.md) |
| Maps or Map Pieces | [Map](../objects/project/map.md), [Map Piece](../objects/project/map-piece.md) |
| Fog, Areas or Clearings | [Area](../objects/visibility/area.md), [Clearing](../objects/visibility/clearing.md), [Fog and Fog Edge](../objects/visibility/fog-and-fog-edge.md), [Token](../objects/tokens/token.md) (visibility) |
| Tokens or their movement | [Token](../objects/tokens/token.md), [Combat and Combatant](../objects/combat/combat-and-combatant.md) |
| something live on the Table View window | [Table View window](../objects/screens/table-view-window.md) (`whileMapLoads`), [Effect Marker](../objects/effects/effect-marker.md), [Ping](../objects/tokens/ping.md), [Ruler](../objects/tokens/ruler.md), [Combat Tracker and Turn Order Strip](../objects/combat/tracker-views.md) |
| placing an area from a Stat Block or Spell | [Spell area](../objects/effects/spell-area.md), [Spell](../objects/library/spell.md) |
| turns, durations, Concentration | [Combat turn](../processes/combat-turn.md), [Concentration](../objects/combat/concentration.md), [Condition](../objects/combat/condition.md) |
| HP or what players see of it | [Health and Wounds](../objects/combat/health-and-wounds.md) |
| Conditions or their icons | [Condition](../objects/combat/condition.md), [Custom Condition](../objects/combat/custom-condition.md), [Condition Icon](../objects/library/condition-icon.md) |
| `library.json` or its schema | [Library](../objects/library/library.md), [Stat Block](../objects/library/stat-block.md), [Library import](../processes/library-import.md) |
| a new outside format | [Converter](../objects/library/converter.md), [Library import](../processes/library-import.md) |
| Notes, links or pins | [Note and Notes folder](../objects/notes/note.md), [Notes watch and move](../processes/notes-watch-and-move.md), [Note Pin](../objects/notes/note-pin.md) |
| Story Boards, or how a file in the Notes folder opens | [Story Board](../objects/notes/story-board.md), [Note and Notes folder](../objects/notes/note.md), [Notes watch and move](../processes/notes-watch-and-move.md) |
| Handouts | [Handout](../objects/notes/handout.md), [Send and Revert](../processes/send-and-revert.md) |
| displays or Table Scale | [Table Display placement](../processes/table-display-placement.md), [Table View rectangle and Table Zoom](../objects/screens/table-view-rectangle-and-table-zoom.md) |
| a DM View shortcut or control | [DM View](../objects/screens/dm-view.md) (and `docs/agents/conventions.md`) |
| colours of the DM View, or of what both screens draw on the Map | [Theme](../objects/screens/theme.md) |
| updates or releases | [App update](../processes/app-update.md) |
| how an Effect Marker's outline looks or moves, or its uploads | [Marker Texture](../objects/effects/marker-texture.md) |
| what is read from a player's sheet, or shown of it, a PC's Combat options included | [Character Sheet](../objects/combat/character-sheet.md) |
| the Notion import | [Notion import](../objects/notes/notion-import.md), [Note and Notes folder](../objects/notes/note.md) |

## What points in from outside

Nothing in the tree names these, so a change can break them silently. Each is also written on the card it lands on.

| Outside | Points at | Card |
|---|---|---|
| GitHub Releases and `.github/workflows/release.yml` | the update feed in `package.json` `build.publish` | [App update](../processes/app-update.md) |
| `settings.json` in user data | Library folder, Notes folder, Table Display, Theme, last Project, update setting, Animations | [Save and Load](../processes/save-and-load.md) |
| the Library folder (may be edited by hand) | `library.json`, `images/`, `condition-icons/`, `marker-textures/` | [Library](../objects/library/library.md) |
| `userData/unsaved/` | recovery files of unsaved Projects | [Save and Load](../processes/save-and-load.md) |
| Obsidian and other editors | the Notes folder's files and link syntax | [Note and Notes folder](../objects/notes/note.md) |
| `.dndsplit` files on any machine | `FORMAT_VERSION` and `MIGRATIONS` | [Project file](../objects/project/project-file.md) |
| the Open5e API | `src/core/open5eWeb.ts` | [Converter](../objects/library/converter.md) |
| More Purple More Better sheets (PDF) | the field names in `src/main/characterSheetReader.ts` and `characterSheetSpells.ts` | [Character Sheet](../objects/combat/character-sheet.md) |

Known to the owner only: add a row when something else reads or writes these files.

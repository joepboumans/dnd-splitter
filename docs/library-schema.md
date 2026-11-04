# Library Schema

The Library (ADR-0011) is a folder holding `library.json` and an `images/` folder. This page describes
`library.json`, version 1.

```json
{
  "schemaVersion": 1,
  "statBlocks": [
    {
      "id": "goblin",
      "name": "Goblin",
      "size": "small",
      "ac": 15,
      "hp": 7,
      "speed": "30 ft.",
      "colour": "#5b8c3a",
      "image": "https://example.com/goblin.png",
      "text": "Nimble Escape. The goblin can take the Disengage or Hide action as a bonus action on each of its turns."
    }
  ]
}
```

| Field | Required | Meaning |
| --- | --- | --- |
| `schemaVersion` | yes | Always `1` for now. A file with a higher number was made by a newer DnD Splitter and is not read. |
| `statBlocks` | yes | The list of Stat Blocks. |
| `id` | yes | Unique within the Library. Names the stored image, `images/<id>.webp`. |
| `name` | yes | Shown in the Library panel. |
| `size` | yes | `tiny`, `small`, `medium`, `large`, `huge` or `gargantuan`. |
| `ac`, `hp` | yes | Whole numbers above 0. |
| `speed` | yes | As written in a stat block, such as `"40 ft., climb 30 ft."`. |
| `colour` | no | `#rrggbb`, the Token's colour when it has no image. |
| `image` | no | A web URL, or a path inside the Library folder. |
| `text` | no | Free-text traits and actions. Line breaks are kept. |

Other fields are allowed and kept when the app rewrites the file.

## Images

An image that is a web URL, or a local file that is not a `.webp` inside `images/`, is prepared on Reload. The app
shrinks it to at most 512 px on its longest side, saves it as `images/<id>.webp`, and rewrites the entry's `image` to
that path (ADR-0012). If a download fails, the entry keeps its URL and shows a warning, and the next Reload tries
again.

## Errors

A Stat Block with a missing or wrong field is skipped and listed under the panel's "skipped" note with the reason.
The other Stat Blocks still load. A file that is not JSON, or lacks `schemaVersion` or `statBlocks`, shows one error
instead of the list.

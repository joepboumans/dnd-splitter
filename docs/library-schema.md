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
      "type": "humanoid (goblinoid), neutral evil",
      "ac": 15,
      "acNote": "leather armor, shield",
      "hp": 7,
      "hpFormula": "2d6",
      "speed": "30 ft.",
      "abilities": { "str": 8, "dex": 14, "con": 10, "int": 10, "wis": 8, "cha": 8 },
      "skills": { "Stealth": 6 },
      "senses": "darkvision 60 ft., passive Perception 9",
      "languages": "Common, Goblin",
      "challenge": "1/4 (50 XP)",
      "colour": "#5b8c3a",
      "image": "https://example.com/goblin.png",
      "traits": [
        { "name": "Nimble Escape", "text": "The goblin can take the Disengage or Hide action as a bonus action on each of its turns." }
      ],
      "actions": [
        { "name": "Scimitar", "text": "Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 5 (1d6 + 2) slashing damage." }
      ]
    }
  ]
}
```

Only `id`, `name`, `size`, `ac`, `hp` and `speed` are required, so a quick entry stays short.

| Field | Required | Meaning |
| --- | --- | --- |
| `schemaVersion` | yes | Always `1` for now. A file with a higher number was made by a newer DnD Splitter and is not read. |
| `statBlocks` | yes | The list of Stat Blocks. |
| `id` | yes | Unique within the Library. Names the stored image, `images/<id>.webp`. |
| `name` | yes | Shown in the Library list and as the Stat Block's title. |
| `size` | yes | `tiny`, `small`, `medium`, `large`, `huge` or `gargantuan`. |
| `type` | no | The rest of the line under the name, such as `"undead, lawful evil"`. |
| `ac`, `hp` | yes | Whole numbers above 0. |
| `acNote`, `hpFormula` | no | Shown in brackets after them, such as `"natural armor"` and `"2d8 + 4"`. |
| `speed` | yes | As written in a stat block, such as `"40 ft., climb 30 ft."`. |
| `abilities` | no | All six of `str`, `dex`, `con`, `int`, `wis`, `cha`, each 1 to 30. Modifiers are worked out. |
| `savingThrows` | no | Bonuses by ability, such as `{ "dex": 7, "con": 16 }`. |
| `skills` | no | Bonuses by skill name, such as `{ "Perception": 3, "Stealth": 4 }`. |
| `damageVulnerabilities`, `damageResistances`, `damageImmunities`, `conditionImmunities` | no | Text, such as `"poison"`. |
| `senses`, `languages`, `challenge` | no | Text, such as `"darkvision 60 ft., passive Perception 9"` and `"1/4 (50 XP)"`. |
| `traits`, `actions`, `bonusActions`, `reactions`, `legendaryActions` | no | Lists of `{ "name", "text" }`, each shown as its own section. An action whose text starts with "Melee Weapon Attack:" or similar is marked as an attack, and a trait named "Legendary …" stands out. |
| `legendaryActionsPerRound` | no | How many legendary actions it takes; 3 when left out. |
| `colour` | no | `#rrggbb`, the Token's colour when it has no image. |
| `image` | no | A web URL, or a path inside the Library folder. |
| `text` | no | Free-text notes that fit no section. Line breaks are kept. |

Other fields are allowed and kept when the app rewrites the file.

## Editing in the app

The Library drawer creates, edits, duplicates and deletes Stat Blocks. The app writes `library.json` safely (a
temporary file, then a rename), keeps fields it does not know and entries it skipped, and checks every change the way
loading does, so it never writes a file it cannot read. A new Stat Block gets an id made from its name, such as
`cave-troll`. Adding a Stat Block whose name is already taken (by duplicating, or later by importing) adds it as
`Goblin (copy)`, `Goblin (copy 2)` and so on, never replacing the one there. A duplicate gets its own copy of the
Token Image, and deleting a Stat Block deletes its image in `images/` once no other Stat Block names it. Tokens
already placed keep their own copy of the Stat Block, so editing or deleting it never changes them.

## Images

An image that is a web URL, or a local file that is not a `.webp` inside `images/`, is prepared on Reload. The app
shrinks it to at most 512 px on its longest side, saves it as `images/<id>.webp`, and rewrites the entry's `image` to
that path (ADR-0012). If a download fails, the entry keeps its URL and shows a warning, and the next Reload tries
again.

## Errors

A Stat Block with a missing or wrong field is skipped and listed under the panel's "skipped" note with the reason.
The other Stat Blocks still load. A file that is not JSON, or lacks `schemaVersion` or `statBlocks`, shows one error
instead of the list.

# Library Schema

The Library (ADR-0011) is a folder holding `library.json`, an `images/` folder and, once a Condition
Icon or a Marker Texture is uploaded, a `condition-icons/` or `marker-textures/` folder. This page describes `library.json`, version 1.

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
| `id` | yes | Unique within the Library. Names the stored image, `images/<id>.webp`, with any character other than a letter, digit, `-` or `_` made `_`. |
| `name` | yes | Shown on its row in the Vault and as the Stat Block's title. |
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
| `template` (on any feature) | no | The feature's Feature Template, with placeholders the app fills in from this Stat Block's ability scores, challenge and name (ADR-0019), such as `"Melee Weapon Attack: {atk:dex} to hit, reach 5 ft., one target. Hit: {dmg:1d6+dex} slashing damage."`. The app rewrites `text` from it whenever those change, so `text` is always the finished wording; everything else reads `text`. Placeholders: `{atk:x}`, `{mod:x}`, `{dc:x}`, `{dmg:<dice>+x}`, `{pb}` and `{name}`, where `x` is an ability or `finesse` (the higher of Str and Dex). |
| `effect` (on any feature) | no | The feature's area, for its "place" button, when the text does not say it plainly: `{ "shape", "size", "width", "damageType", "duration" }`. `shape` is `sphere`, `cone`, `line`, `cube` or `cylinder` (drawn as a circle); `size` is the radius, length or side in feet; `width` is a line's width (5 when left out); `damageType` is a 5e damage type such as `"fire"`, which picks the colour; `duration` is written like a spell's, such as `"Up to 1 minute"` (instantaneous when left out). The editor keeps it as it is. |
| `initiativeBonus` | no | A whole number, such as `5` or `-1`: the initiative bonus a 2024 stat block prints. Initiative rolls use it instead of the Dex modifier; ties are still broken by Dex (ADR-0015). Left out, the Dex modifier is used. |
| `legendaryActionsPerRound` | no | How many legendary actions it takes; 3 when left out. The combat tracker counts them down each round. |
| `lairActions` | no | A list of `{ "name", "text" }` for the Stat Block's lair, such as `[{ "name": "Magma Eruption", "text": "Magma erupts …" }]`. In Combat they join the Lair's list under the NPC's name (ADR-0013). |
| `source` | no | Where the Stat Block came from, such as `"SRD 5.1 · CC-BY-4.0, via Open5e"`. Shown small under the name. Imports fill it when the format says (ADR-0021), book first and any detail after " · ", such as `"MM · p. 42"`; the Library filters group by the part before the first " · " (ADR-0023). It is left out when deciding whether two Stat Blocks are identical, but an identical import fills it in on a Stat Block that has none. |
| `colour` | no | `#rrggbb`, the Token's colour when it has no image. |
| `image` | no | A web URL, or a path inside the Library folder. |
| `text` | no | Free-text notes that fit no section. Line breaks are kept. |

Other fields are allowed and kept when the app rewrites the file.

## Feature Templates

Next to the `statBlocks` list, `library.json` may hold a `featureTemplates` list of the DM's own Feature Templates
(ADR-0019), each `{ "name", "section", "template", "effect"? }`. `section` is one of `traits`, `actions`,
`bonusActions`, `reactions`, `legendaryActions` or `lairActions`, the section it is offered for first. For example:

```json
{ "name": "Bite", "section": "actions", "template": "Melee Weapon Attack: {atk:str} to hit, reach 5 ft., one target. Hit: {dmg:1d8+str} piercing damage." }
```

The Stat Block editor's "Add from Library…" lists these together with templates worked out from the Features of every
Stat Block in the Library. Adding one copies its template into the Feature's `template` field.

## Area effects

An action, trait or spell with an area gets a "place" button on a Token's Stat Block, which places a labelled Effect
Marker coloured by damage type. The area comes from, first match wins: the feature's `effect` field; the area its text
names, such as "60-foot cone", "20-foot-radius sphere" or "30-foot line that is 5 feet wide"; or, for a feature named
"Spellcasting", every spell it lists that has an area in the built-in SRD 5.1 spell table (`src/core/srdSpellAreas.json`,
see `THIRD_PARTY_NOTICES.md`) or among the Library's own [Spells](#spells). An area read from the text also takes a duration the text gives, such as "for 1 minute"
or "until the end of its next turn"; without one it is instantaneous. In Combat the DM can give any placed marker a
duration afterwards, ending at the start or end of a chosen Combatant's turn, like a Condition. For example:

```json
{ "name": "Flame Burst", "text": "Fire erupts around it.", "effect": { "shape": "sphere", "size": 10, "damageType": "fire" } }
```

## Spells

Next to the `statBlocks` list, `library.json` may hold a `spells` list of the DM's own Spells (ADR-0022), listed in the
Vault's Spells section and found by its Spell search together with the built-in SRD 5.1 spells (ADR-0031), which
show the Source "SRD 5.1 (built-in)". Editing a built-in Spell there adds a Library Spell with its name. A Library without `spells` has none. For example:

```json
"spells": [
  { "id": "acid-wave", "name": "Acid Wave", "level": 3, "castingTime": "1 action", "range": "Self", "save": "Dex", "shape": "line", "size": 60, "width": 10, "damageType": "acid", "duration": "Instantaneous", "text": "Dex save, 6d6 acid damage." },
  { "id": "guiding-touch", "name": "Guiding Touch", "level": 0, "castingTime": "1 action", "range": "Touch", "duration": "Up to 1 minute", "concentration": true }
]
```

| Field | Required | Meaning |
| --- | --- | --- |
| `id` | yes | Unique among the Library's Spells. The app makes one from the name, such as `acid-wave`. |
| `name` | yes | Shown in the Spell search. Two Library Spells share a name (ignoring case) only when their `source` differs; the Spell search then shows the source after the name, such as "Fireball · XPHB". A Spell with the name of an SRD spell, such as `"Fireball"`, replaces the SRD one everywhere, Stat Blocks' Spellcasting included. |
| `level` | no | 0 to 9, 0 for a cantrip. |
| `castingTime` | no | Such as `"1 action"`, `"1 bonus action"`, `"1 reaction"` or `"10 minutes"`. |
| `range` | no | Such as `"120 ft"`, `"Self"` or `"Touch"`. |
| `save` | no | The ability of its saving throw, such as `"Dex"`. |
| `shape` | no | Its area: `sphere`, `cone`, `line`, `cube` or `cylinder` (drawn as a circle). A Spell has both `shape` and `size`, or no area; only one with an area can be placed (ADR-0041). |
| `size` | no | Whole feet above 0: the radius, length or side. |
| `width` | no | A line's width in feet; 5 when left out. |
| `damageType` | no | A 5e damage type such as `"fire"`, which picks the marker colour. |
| `duration` | no | Written like a spell's, such as `"Up to 1 minute"`; instantaneous when left out. |
| `text` | no | Free text shown with the search result. |
| `concentration` | no | `true` when the Spell needs Concentration. Left out or `false` means no, but for a PC whose Character Sheet says it does (ADR-0041). |
| `texture` | no | The Spell's own [Marker Texture](#marker-textures), built-in or an upload, or `{ "default": true }` once the DM put it back to From damage type; left out when it never had one. Both draw its damage type's. |
| `source` | no | Where it came from, book first, such as `"XPHB · p. 274"` or `"SRD 5.2 · CC-BY-4.0, via Open5e"` (ADR-0028); left out for the DM's own. The Spell search matches it too. |

`castingTime`, `range`, `save` and `duration` are free text, which the app writes in the words above. It reads other wordings of the same, such as
`"120 feet"`, when it compares Spells. A `level`, `castingTime`, `range` or `save` it can't use, such as `"3rd"` as a level, is left out of the Spell
without a note, for a file from before these fields may have any field of that name. It stays in the file until an edit, an import or a Character
Sheet gives that detail.

The fields of the area, `damageType` and `duration` are those of a feature's `effect`; the rest are a Spell's own. The details and a Spell
without an area were added without a schema version change: app 1.5.0 and older leave out a Spell without an area and list it as skipped,
and keep it, and the fields they do not know, when they rewrite the file. Other fields are kept when the app
rewrites the file. An Effect Marker placed from a Spell is a copy: editing or deleting the Spell later does not change
markers already on the Map, except that they follow the Spell's `texture` when it is edited.

## Lair Actions

Next to the `statBlocks` list, `library.json` may hold a `lairActions` list (ADR-0031): named lists of lair actions,
such as "Haunted Crypt", shared by every Project and shown in the Vault's Lair Actions section. A Library
without `lairActions` has none. For example:

```json
"lairActions": [
  { "id": "haunted-crypt", "name": "Haunted Crypt", "actions": [{ "name": "Grasping Hands", "text": "Hands burst from the floor; DC 13 Str save or restrained." }] }
]
```

| Field | Required | Meaning |
| --- | --- | --- |
| `id` | yes | Unique among the Library's Lair Actions. The app makes one from the name, such as `haunted-crypt`. |
| `name` | yes | Heads the actions in the Lair once added. |
| `actions` | yes | A list of `{ "name", "text" }`, in the order the Lair lists them; each needs a `name` and a `text`. |

They were added without a schema version change; other fields are kept when the app rewrites the file. Add to Lair
copies the actions into the Project, headed by the name, so editing or deleting them later never changes a Project.

## Custom Conditions and Condition Icons

`library.json` may hold a `customConditions` list (ADR-0025): the DM's own Conditions, such as "Marked", offered
next to the 5e ones in every Project. It may also hold a `fiveEIcons` map (ADR-0032): uploads that replace a 5e
Condition's built-in icon. A Library without either has none. For example:

```json
"customConditions": [
  { "name": "Marked", "description": "Hunter's Mark: +1d6 damage from the ranger.", "icon": "condition-icon-3fa2c1d0-2190" }
],
"fiveEIcons": { "poisoned": "condition-icon-9b0e44a1-1874" }
```

| Field | Required | Meaning |
| --- | --- | --- |
| `customConditions[].name` | yes | Unique among the Custom Conditions, ignoring case. An entry without one is skipped. |
| `customConditions[].description` | no | Text shown in the Condition's tooltip. |
| `customConditions[].icon` | no | A Condition Icon id. Names the image `condition-icons/<icon>.webp`. Without it, the Condition shows its letters. |
| `fiveEIcons` | no | A 5e Condition, such as `poisoned` or `exhaustion`, to a Condition Icon id that replaces its built-in icon. Taking one off goes back to the built-in icon. |

Condition Icons live in the `condition-icons/` folder next to `images/`, one `<icon>.webp` each. The app crops an
upload to its centred square, shrinks it to at most 128 px and saves it as WebP; the id is made from the image's
content, such as `condition-icon-3fa2c1d0-2190`. An `icon` that is not such an id (a path, say) is ignored. The app
deletes an image in `condition-icons/` once no Custom Condition or `fiveEIcons` entry names it.

Opening a Project adds each of its Custom Conditions the Library lacks, with its icon. A Condition the Library already
has keeps the Library's description and icon, and takes the Project's icon only when it has none. These were added
without a schema version change; other fields are kept when the app rewrites the file.

## Marker Textures

`library.json` may hold a `markerTextures` map (#286): the Marker Texture the DM chose for a damage type, in place of its
default. A Spell may have one of its own in `texture`, written the same way, which wins over its damage type's. The
built-in Spells Darkness and Fog Cloud have `darkness` and `smoke`; a Library Spell with such a name has only what its
`texture` says. The defaults for damage types are the built-in
texture of the same name for fire, cold, lightning, acid, necrotic, radiant, poison and psychic, and a plain line for the
other damage types. Each entry is a built-in texture, an upload, or a default put back. For example:

```json
"markerTextures": {
  "acid": { "default": true },
  "fire": { "builtIn": "fire", "colour": "#35c94a" },
  "force": { "builtIn": "smoke", "upload": { "image": "marker-texture-1b7e44a9-2048", "frames": 4, "layout": "column" } },
  "thunder": { "image": "marker-texture-5d1c22e0-48211", "frames": 8, "layout": "row" }
}
```

A built-in texture (#451):

| Field | Required | Meaning |
| --- | --- | --- |
| `builtIn` | yes | `fire`, `cold`, `lightning`, `acid`, `necrotic`, `radiant`, `poison`, `psychic`, `darkness` or `smoke`. An entry with any other name is ignored. |
| `colour` | no | `#rrggbb`, the colour it is repainted in; left out for its original colours. A wrong value is ignored, which leaves the original colours. |

An upload, which has no colour:

| Field | Required | Meaning |
| --- | --- | --- |
| `image` | yes | Names the sprite sheet `marker-textures/<image>.png`. The app makes the id from the file's content. |
| `frames` | yes | How many frames the sheet holds, 1 to 64; 1 is a still. |
| `layout` | yes | `row` when the frames lie side by side, `column` when they lie under each other. The sheet's width or height must divide evenly by `frames`. |

A default the DM put back is `{ "default": true }` (#447), for a damage type or as a Spell's `texture`. It draws the same as no entry,
but it is a choice: a Project that carries another texture does not change it. Without an entry the DM never chose, and
the open Project's texture is drawn.

A damage type's built-in texture or default may have an `upload` (#447): the image the DM uploaded for it before, written like any upload,
which the damage type's Marker Texture in the Vault offers as "Your upload". Choosing it puts it in the entry's place, a new upload replaces it, and
Back to default takes it off. A Spell keeps none. A wrong `upload`, or one whose image is missing, is not offered; the entry still counts. Uploading the same image again mends a missing or damaged file.

The app keeps an uploaded PNG as it is. It refuses any other kind of file, one over 25 MB, wider or higher than 8192 px
or over 16 megapixels. An entry that is not as above, or whose image is missing or does not divide evenly, is ignored.
The app deletes an image it wrote to `marker-textures/` once no damage type or Spell names it, a kept `upload` included. Exports leave textures
out and say so. A Project carries those its Effect Markers use, uploads with a copy of their image, but no kept ones; opening one never adds them to the Library,
and the Library's own win on this computer. When the DM chooses a built-in texture in place of an upload only the Project has, the
Library keeps that upload, unless it has one of its own, even with its image missing. These were added without a schema version change; an app
from before built-in entries ignores them, draws the defaults, and deletes a kept upload's image when it next cleans up.

## Editing in the app

The DM creates Stat Blocks from the Vault, and edits, duplicates and deletes them in their Item window. The app writes `library.json` safely (a
temporary file, then a rename), keeps fields it does not know and entries it skipped, and checks every change the way
loading does, so it never writes a file it cannot read. A new Stat Block gets an id made from its name, such as
`cave-troll`. Adding a Stat Block whose name is already taken (by creating, duplicating or importing) adds it as
`Goblin (copy)`, `Goblin (copy 2)` and so on, never replacing the one there. A duplicate gets its own copy of the
Token Image, and deleting a Stat Block deletes its image in `images/` once no other Stat Block names it. Tokens
already placed keep their own copy of the Stat Block, so editing or deleting it never changes them.

## Images

An image that is a web URL, or a local file that is not a `.webp` inside `images/`, is prepared on Reload. The app
shrinks it to at most 512 px on its longest side, saves it as `images/<id>.webp`, and rewrites the entry's `image` to
that path (ADR-0012). If a download fails, the entry keeps its URL and shows a warning, and the next Reload tries
again.

## Errors

A Stat Block with a missing or wrong field is skipped and listed under the Vault's "skipped" note with the reason.
The other Stat Blocks still load. A bad Spell, Feature Template or Lair Actions entry is skipped the same way, as are Lair Actions whose `id` another list already has. A `featureTemplates` or `lairActions` field that is not a list is listed once under the same note, and the rest loads; a `customConditions` field that is not a list reads as none. A Feature whose `template` is wrong is kept as plain text, without the template, and listed under the same note. A `spells` field that is not a list, or a file that is not JSON, or lacks `schemaVersion` or `statBlocks`, shows one error
instead of the list.

## Import and export

The Vault's "Import and export" section reads and writes other formats through a converter per format
(`src/core/converters/`). Each converter implements `LibraryConverter`: `importFile(text)` returns one report entry per
entry in the file, with a Stat Block or the reason it was skipped, and `exportFile(statBlocks)` returns the file text
plus notes on what the format cannot hold.

- Imported Stat Blocks are added to `library.json` the same way the editor adds them: written safely and checked
  like loading, with a taken name added as a copy, "Goblin (copy)", then "Goblin (copy 2)", so nothing is
  overwritten. An entry that fails the check is listed as skipped.
- Duplicates (ADR-0020): an entry identical to a Stat Block already in the Library, or to one added earlier in the
  same import, is skipped and reported as "Already in the Library". Identical means every field the same apart from
  `id`, `source` and `image`, with names matched ignoring case and a "(copy)" suffix, so importing the same file
  again adds nothing and never a second copy. An identical entry fills in the `source` of a Stat Block that has none,
  reported as "Already in the Library, source added" (ADR-0023).
- Image web URLs in an imported file are kept, and the next Reload downloads and shrinks them like any Token Image.
- Spells (ADR-0028): every format's file may hold spells next to its monsters, and they become Library Spells. The
  area comes from the format's fields where it has any (5etools: a self-centred `range` such as
  `{ "type": "line", "distance": { "type": "feet", "amount": 100 } }`, with `areaTags` telling a cylinder; Open5e v2:
  `shape_type`, `shape_size`, `shape_size_unit`), else from the spell's text the way feature text is read ("20-foot-radius
  sphere", "15-foot Emanation", "100-foot-long, 5-foot-wide Line"). A Line's width comes from the text, else 5 ft. The
  damage type comes from 5etools `damageInflict` or Open5e `damage_types` (the first 5e type), else the text; level, casting time, range,
  save, duration and concentration come from the format's fields, in the words above. A spell with no area after both is a Spell without one.
  A spell is compared with the Library's Spells of its name (ADR-0041): their area (a Line's missing width as 5) and `damageType`, their details
  by what they say and not their wording, and their `text`. What the file leaves blank is no difference, and nor is a detail or
  text the Library's Spell leaves blank. Then:
  - one that tells nothing new is skipped as "Already in the Library", whatever its `source`. A missing duration means instantaneous and a
    missing concentration none, so those are nothing new;
  - one that says the same as the Spell of its name and `source` fills in the details and text that one lacks, reported as "Filled in: level,
    casting time". Its area, `texture`, own text and everything else stay as written. A file that names no source fills in the first that says the same;
  - any other is added as its own entry, never as a copy.

  A spell that says the same as the built-in SRD 5.1 one of its name, and has no details that one lacks, is "Already in the Library"
  too, whatever its text. With more details it is added and so replaces the built-in one, and keeps its look (`texture`). Any spell of a built-in one's
  name that has no area gets that one's, so it can still be placed. Export writes the Library's Spells next to its
  Stat Blocks when the whole Library is exported (not when the DM chose Stat Blocks).
  A Spell exported and imported again is the same Spell, and "Already in the Library", in every format. Where a format has no field for something, the
  export writes it in words that its import reads back, and where a spell's text names an area or damage type the Spell does not have,
  the export says that it has none. What is lost, with a note on export where it is not blank: its `texture`; the `source` in 5etools; a Line's width other than
  5 ft that its text does not give in Open5e; and in 5etools and Improved Initiative a `save` that is not one or more abilities, such as "Varies".
- **5etools**: reads a `{ "monster": [...] }` file, as 5etools homebrew uses. Tagged text such as `{@hit 4}` becomes
  plain text, and spellcasting becomes a trait or action. Fluff, extra sizes, mythic actions, variants and pointers
  to lair actions are folded into `text`. A `{ "spell": [...] }` list (in the same file or its own) gives Spells:
  `entries` and `entriesHigherLevel` become `text`, `source` and `page` the `source`, and `duration` the duration
  ("Up to 1 minute" with concentration). `level`, `time` ("1 reaction, " plus its `condition`; several are a choice, "1 action or 8 hours"), `range` and
  `savingThrow` give the details; a self-centred range gives both the range, "Self (15-ft cone)", and the area. Export writes each Spell into a `spell` list with its shape in `areaTags`,
  `damageInflict` (an empty list: none, whatever the text says), its details in those same fields, and `text` as `entries`. The area is in a self-centred `range` when the Spell's
  `range` says it, else in words as the first entry ("20-foot-radius sphere", "60-foot line that is 10 feet wide", "No area"), which an import takes off the text again. Casting times and durations 5etools has no
  unit for are `special` with their words as the `condition`. It must have a range, so a blank one is a bare `{ "type": "special" }`, and other words are the `distance.type` of a special one. A 2024 monster's `initiative` becomes `initiativeBonus`: a number as it is,
  `{ "initiative": n }` as `n`, and `{ "proficiency": 1 }` (or `2` for expertise) as the Dex modifier plus that many
  times the proficiency bonus of its CR. `_copy` entries are skipped, since the monster they copy is not in the file. `source` and `page` become
  `source`, such as `"MM · p. 166"`.
  Export writes a homebrew file with source `DnDSplitter`, with `initiativeBonus` as a plain `initiative` number; `text` goes into the monster's `fluff`, and colour, lair
  actions, local images and `source` are left out (a homebrew file names its own source; `source` is left out without a note, as it is only attribution).
- **Open5e**: reads monster records shaped like Open5e's v1 `/monsters/` API or its v2 `/creatures/` API (both may
  be in one file), either a bare list or an API page (`{ "results": [...] }`). For v1 records: `type`, `subtype` and `alignment` become the type line,
  `armor_desc` the AC note, `hit_dice` the HP formula, the speed object (with `hover`) the speed line, and
  `special_abilities` the traits, and `initiative_bonus` the initiative bonus; `img_main` is the Token Image when it is a web URL, and `document__title` the `source` ("SRD 5.1" for the SRD, `document__slug` `wotc-srd`, as on v2). `desc` is folded into `text`.
  The standard legendary action intro only sets how many legendary actions per round; any other intro is folded into
  `text`. Export writes an API page (`count`, `next`, `previous`, `results`) with every v1 field, using `""` or `null`
  where the Stat Block has nothing, plus `initiative_bonus` when the Stat Block has one; `text` goes into `desc`,
  `source` into `document__title`, speeds that are not plain feet are left out, and colour, lair actions and local
  images are left out.
  For v2 records: the size and type objects, `armor_detail`, `ability_scores`, `saving_throws`, `skill_bonuses`, the
  `_display` defence texts and `languages.as_string` fill their fields; senses are built from the range fields and
  `passive_perception`; the numeric `challenge_rating` gives the challenge with its XP. `initiative_bonus` is kept
  only when it differs from the Dex modifier. Actions are put in `order_in_statblock` order and sorted by
  `action_type` into actions, bonus actions, reactions and legendary actions (unknown types are actions); a usage
  limit (`(3/Day)`, `(Recharge 5-6)`) or a legendary cost above 1 (`(Costs 2 Actions)`) is added to the name unless
  it already has a bracket. v2 has no legendary intro, so the per-round count is left at 3. A relative illustration
  URL is made absolute on `https://api.open5e.com` and becomes the Token Image, and the `document` gives `source`
  ("SRD 5.1", "SRD 5.2", or the document's name).
  A record with `casting_time` is a spell (v1 `/spells/` or v2 `/spells/`): `desc` and `higher_level` become `text`,
  the document the `source`, v2's lower-case `duration` plus `concentration` (or v1's `"yes"`, or
  `requires_concentration`) the duration and concentration. The level is v2's `level` or v1's `level_int` (or "2nd-level", "Cantrip"), the casting time
  `casting_time` with v2's `reaction_condition`, the range v2's `range_text` or v1's `range`, and the save v2's `saving_throw_ability`; v1 has none.
  Export writes each Spell after the monsters as a v2-shaped
  spell: `key`, `name`, `desc`, those fields, `duration` (without the "Up to" that `concentration` stands for), `concentration`,
  `shape_type`, `shape_size`, `shape_size_unit` `"feet"`, `damage_types` and `document.name`. A `shape_size` of 0 says that it has no area and a `damage_types` of `["none"]` no damage type, whatever
  its text says.
- **From Open5e on the web** (ADR-0021): "From Open5e…" lists every Open5e document that holds creatures or spells,
  with its creature and spell counts, publisher and licence, SRD 5.1 first and preselected, SRD 5.2 second, then the rest A-Z. The
  chosen document is downloaded whole through the v2 API (in pages of 100, with progress and Cancel) and goes through
  the Open5e converter and the duplicate rule like a file import. The Library is written once, at the end: a failed
  page or Cancel adds nothing and offers Retry. Every Stat Block gets a `source` such as
  `"SRD 5.1 · CC-BY-4.0, via Open5e"`. A Spells choice downloads the document's spells instead (ADR-0028), each Spell
  getting the same `source`.
- **Improved Initiative**: reads the app's "export all data" file, taking only its creatures (`Creatures.<id>`, or the
  older `ImprovedInitiative.Creatures.<id>` holding a JSON string) and its spells (`Spells.<id>`, or
  `ImprovedInitiative.Spells.<id>`), and leaving out player characters, encounters and settings. A plain list of
  Improved Initiative stat blocks or spells, or a single stat block, also imports. A spell's area and damage type come
  from its `Description`, its details from `Level`, `CastingTime` and `Range`, and a `Duration` starting "Concentration," or "Up to" makes it a concentration Spell. A `Level` of 0
  without a `School` is what a new spell there has, so it says nothing. The size comes
  from the start of `Type` and the rest is the type line; a type line with no size (some exports write `undefined`)
  makes the creature Medium, with a note. `Source` becomes `source` (an empty one is left out). The brackets around the `AC` and `HP` notes are dropped, list fields
  (speed, senses, languages, damage types) are joined with commas, and a feature's `Usage` is added to its name, such
  as "Plague Breath (Recharge 5-6)". `InitiativeModifier`, when not 0, gives `initiativeBonus` as the Dex modifier plus
  it, as Improved Initiative rolls it. A description paragraph that is only the legendary action intro sets how many
  legendary actions per round; the rest of `Description`, mythic actions, conditions, custom fields and initiative
  advantage are folded into `text`. A creature with 0 HP is skipped, and ability scores outside 1 to 30 are left out.
  Export writes the shape of Improved Initiative's own export, a `Creatures` id list plus one `Creatures.<id>` stat
  block each, with the standard legendary action intro in `Description`; colour, lair actions and local images are
  left out, `source` is written to `Source`, and a Stat Block without ability scores gets 10 in each. Spells are
  written as a `Spells` id list plus one `Spells.<id>` each, with what it has no field for as the first paragraph of
  `Description` ("Cantrip, 20-foot-radius sphere, fire damage, Dex save", or "No area"), which an import takes off the text again, and concentration as
  a `Duration` such as "Concentration, up to 1 minute".

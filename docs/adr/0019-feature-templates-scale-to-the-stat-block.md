# Feature Templates scale to the Stat Block they are added to

_Refines ADR-0011 (own Library Schema). Keeps ADR-0005 (a Project never depends on the Library)._

When building a monster in the Library, the DM wants to reuse the traits, attacks and other Features that already exist
across the whole Library, rather than retype them. A Goblin's "Scimitar: +4 to hit … 5 (1d6 + 2)" is only right for a
Goblin, though, so a reused Feature should fit the monster it is added to. We do this with Feature Templates: a
Feature's wording with placeholders for the numbers that depend on the monster, which the app fills in from that
monster's ability scores, challenge and name, and fills in again whenever those change.

## Decisions

- **Two sources of Feature Templates**:
  - **Parsed**: the app works them out from every Stat Block in the Library as it is, on the fly. For the Goblin's
    Scimitar it sees that +4 is Dex +2 plus proficiency +2 (CR 1/4) and that the damage +2 is Dex. Nothing is stored
    for these. A Feature whose numbers don't add up (homebrew, magic weapons) is still offered, marked "not scaled", and
    copied as written.
  - **Hand-made**: a `featureTemplates` list in `library.json`, each `{ name, section, template, effect? }`, with its
    own part of the Library drawer to create, edit and delete them. A parsed one can be kept with "Save as template".
- **Placeholders**: `{atk:str}` → "+6" (modifier plus proficiency), `{mod:str}` → "+4", `{dc:con}` → "14" (8 plus
  proficiency plus modifier), `{dmg:1d6+str}` → "7 (1d6 + 4)" with the average worked out, `{pb}` → the proficiency
  bonus, `{name}` → "the bugbear". `finesse` in place of an ability means the higher of Str and Dex. Dice, reach,
  range and damage types are never scaled. When a source Goblin's Str and Dex give the same modifier, its attack is
  treated as finesse unless another Stat Block in the group shows which one it uses.
- **Picker**: each section of the Stat Block editor has "Add from Library…" next to "Add". It searches Feature names
  and text across all sections and all Stat Blocks, groups them by name and then by version (the same text once the
  numbers are taken out), most used first, such as "Bite · 1d6 piercing · 14 monsters", with a preview scaled to the
  monster being edited. Hand-made templates are listed too. Several can be ticked and added at once, in the order
  ticked, into the section the picker was opened from. A Feature's `effect` comes along unchanged. Only Features are
  offered, not lines such as senses or languages.
- **Stored on the Feature**: a Feature added from a template gets its own copy of the template in an optional
  `template` field, next to `text`. Whenever the Stat Block's ability scores, challenge or name change, the app rewrites
  `text` from it. `text` is always the finished wording, so the Stat Block view, Tokens, Combat and every converter
  read and export `text` and ignore `template`. The field is optional, so `schemaVersion` stays 1.
- **Copy, not link**: editing or deleting a hand-made template, or the Stat Block a parsed one came from, never changes
  monsters that already used it. Each monster can tweak its own copy.
- **Editing**: the editor shows a templated Feature's template text, with the scaled result under it. "Detach" turns it
  back into plain text. An existing plain Feature gets a template only when the DM presses "Make template" on it;
  nothing is converted on its own.
- **Missing numbers**: a Stat Block without ability scores or a readable challenge can't be scaled. The picker says
  "Fill in ability scores and challenge to scale" and the Feature's `text` keeps its last filled-in wording (or the
  source wording) until they are there.
- **Tokens**: placed Tokens keep the Stat Block copy they were placed with (ADR-0005). Rescaling a Library Stat Block
  never changes Tokens already on a Map.

## Considered options

- Link a monster's Features to the Stat Block or template they came from, so one edit changes every monster: rejected.
  Deleting or renaming the source, exporting to other formats and copying into Projects would all have to resolve the
  links, and the same "Bite" is rarely meant to be identical on two monsters.
- Copy a picked Feature as written and let the DM fix the numbers: rejected, the numbers are exactly what is wrong.
- Only hand-made templates: rejected, the Library already holds over a thousand imported Stat Blocks to draw from.
- Only parsed templates: rejected, writing one's own with placeholders is cleaner than shaping a fake Stat Block.
- Store only `template` and work out `text` when shown: rejected, every reader of the Library (view, Tokens, Combat,
  converters, older app versions) would need to know about placeholders.
- Convert all existing Features to templates automatically: rejected, it would change wording the DM never touched.

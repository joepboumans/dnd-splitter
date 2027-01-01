# Spells and Lair Actions are found in the Library drawer

_Amended by v1.2 (#330, #337), and after it (#343, #394): the Library drawer is still where Library items are managed, but Search all (Ctrl+Space) also finds Stat Blocks, Spells, Lair Actions and Conditions, and an Item window can show and edit one. Ctrl+Enter there, or Place on the row, places a Stat Block or Spell as the drawer's Place does, without opening the drawer._

_Amended by ADR-0038, from v1.5: the Library drawer's tabs become sections of the Vault, and its items open in Item
windows._

_Amended by ADR-0041: a Spell may have no area. The Spells filters are then also Area and Level; Enter in the Spell search opens the top result when
that has no area, and the whole name typed comes first; such a Spell has no Place, and Ctrl+Enter does nothing on it._

_Amends ADR-0022 (where Spells are searched) and ADR-0013 (where lair actions come from). Decided in
[#181](https://github.com/joepboumans/dnd-splitter/issues/181), for [#175](https://github.com/joepboumans/dnd-splitter/issues/175)._

Placing a Spell meant picking an Effect Marker tool first and then searching in its panel, and the Library drawer only
listed the DM's own Spells, without a way to place them. Lair actions had no reusable home at all: they came from Stat
Blocks or were typed into each Project again. The Library drawer becomes the one place to find, manage and use both.

## Decisions

- **Tabs**: the Library drawer has three tabs, **Stat Blocks | Spells | Lair Actions**, each with its own search
  and filters. It reopens on the tab last used, until the app restarts. Hand-made Feature Templates stay in the Stat
  Blocks tab.
- **The Spell search moves to the Spells tab**, and the Effect Marker tools' panel keeps only their own options. The
  search keeps ADR-0022's rules: fuzzy over name, shape and damage type, Enter places the top result, Recent Spells
  first while it is empty, the same caster rule.
- **Every Spell is listed**, built-in SRD 5.1 ones included, marked as built-in. Editing a built-in Spell makes a
  Library copy, which replaces it by ADR-0022's same-name rule.
- **Place first in each line**, as for Stat Blocks; the drawer stays open while placing.
- **Spells filters**: Shape, Damage type, Source and Concentration, OR within one filter and AND between filters,
  lasting until the app restarts, like the Library filters (ADR-0023).
- **Lair Actions in the Library**: named lists of lair actions (such as "Haunted Crypt"), kept in `library.json`
  and shared by every Project. Their tab also lists the lair actions on Stat Blocks, read-only.
- **Add to Lair copies**: adding Lair Actions, or a Stat Block's lair actions, copies them into the Project's own lair
  actions, headed by their name, in or out of Combat. Changing the Library later never changes a Project (ADR-0005).

## Considered options

- Keep the Spell search in the Effect Marker panel as a second way in: rejected by the DM; one place to look.
- One scrolling drawer with sections: rejected, the Spells list grows long once built-in and imported Spells show.
- Only browsing the lair actions on Stat Blocks: kept, but alone it gives no home to a place's own lair actions.
- Linking Lair Actions into a Project instead of copying: rejected, a Project never depends on the Library.
- A key to open the drawer on the Spells tab: not needed, the drawer remembers its tab.

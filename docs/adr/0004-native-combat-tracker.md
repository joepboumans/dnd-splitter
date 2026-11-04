# Native combat tracker, importing a library JSON

The DM currently tracks combat in a separate initiative tracker app. The backlog combat tracker will be part of DnD Splitter and will import monsters and NPCs from the Library, a generic JSON file (see ADR-0011). We rejected embedding an external tracker's player view, because it needs that tracker's server, keeps two apps at the table, and gives the Map no combat data. We also rejected reading an external tracker's live state. A built-in tracker keeps everything in one overview, works offline, and lets Tokens link to Combatants.

## Considered options

- Embed an external tracker's player view in the Player Screen
- Read an external tracker's live state over its network protocol
- Fork an open-source tracker's code into the app

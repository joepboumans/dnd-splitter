# Native combat tracker, importing from Improved Initiative

The DM currently tracks combat in Improved Initiative. Rather than embedding its Player View (needs its server, keeps two apps at the table, and gives the Map no combat data) or reading its undocumented socket state, the backlog combat tracker will be built into DnD Splitter and import the DM's Improved Initiative library JSON export. This keeps one overview, works offline, and lets future monster tokens link to Combatants.

## Considered Options

- Embed Improved Initiative's Player View in the Player Screen
- Read its live state over its undocumented socket.io protocol
- Fork its MIT-licensed tracker code into the app

# Native combat tracker, importing from Improved Initiative

The DM currently tracks combat in Improved Initiative. The backlog combat tracker will be part of DnD Splitter and will import the DM's Improved Initiative library JSON export. We rejected embedding Improved Initiative's Player View, because it needs its own server, keeps two apps at the table, and gives the Map no combat data. We also rejected reading its undocumented socket state. A built-in tracker keeps everything in one overview, works offline, and lets future monster tokens link to Combatants.

## Considered options

- Embed Improved Initiative's Player View in the Player Screen
- Read its live state over its undocumented socket.io protocol
- Fork its MIT-licensed tracker code into the app

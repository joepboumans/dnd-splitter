# Our own Library Schema, with converters for other formats

_Refines ADR-0004._

The Library is a folder the DM picks, holding a `library.json` in DnD Splitter's own Library Schema plus an `images/` folder. We chose our own small schema over reading 5etools or Open5e directly. It holds only what the app uses (name, size, AC, HP, speed, optional colour and Token Image, free-text rules), so it is easy to write by hand and to test. Each outside format gets its own converter that both imports into and exports from the Library Schema. An outside format's quirks then stay in its converter.

## Considered options

- Read the 5etools format directly. It is the richest, but it is large, changes often, and its data is not freely licensed.
- Read the Open5e API format directly. It is cleaner, but it is shaped for a web API and still carries much we don't use.

## Consequences

- `library.json` has a `schemaVersion` field from the start, so the schema can change without breaking old Libraries.
- The app ships a small sample Library made from SRD 5.1 creatures (CC-BY-4.0) for tests and first use. It never ships 5etools data; it only reads files the DM provides.
- A Stat Block may name a Token Image as a path inside `images/` or as a web URL. The app downloads a URL into `images/` and rewrites the entry to the local path, so the Library always works offline. If the download fails, the entry keeps the URL, its Tokens use the coloured circle, and the next Reload tries again.
- Placing a Token copies its Stat Block into the Project, so a Project never depends on the Library (ADR-0005).

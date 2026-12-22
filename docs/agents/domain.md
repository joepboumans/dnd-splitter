# Domain docs

How the engineering skills should read this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- `GLOSSARY.md` at the repo root: its Screens section, then the sections for the area you're working in (Map, Visibility, Tokens, Library, Effects, Combat, Notes).
- `docs/adr/`. Read the ADRs that touch the area you're about to work in.

The `/domain-modeling` skill adds terms and decisions as they get resolved.

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, a test name), use the term as defined in `GLOSSARY.md`. Don't drift to synonyms the glossary explicitly avoids.

If the concept you need isn't in the glossary yet, either you're inventing language the project doesn't use, so reconsider, or the glossary has a gap, so note it for `/domain-modeling`.

## Flag ADR conflicts

If your output contradicts an existing ADR, say so instead of overriding it without comment, for example:

> _Contradicts ADR-0007 (event-sourced orders), but worth reopening because…_

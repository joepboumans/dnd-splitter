import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

// PROTOTYPE (#303), throwaway: a rich sample Notes folder in a fresh temp dir, loaded with NOTES_SAMPLE=1.
const NOTES: Record<string, string> = {
  'Campaign.md': `# Campaign: The Sunken Crown

Start here. The party is level 3 and owes [[Mira Thorn|Mira]] a favour.

## Sessions
- [[Session 1]]
- [[Session 2#Loose ends]]

## Places
- [[Saltmarsh]], the harbour town
- [[Sunken Temple]]

> [!tip] Prep
> Read [[Session 2]] and roll for the weather.
`,
  'Sessions/Session 1.md': `# Session 1: Fog on the docks

The party arrives in [[Saltmarsh]] at dusk.

## Recap
The fog rolled in. [[Mira Thorn]] met them at the Drowned Rat.

## Loot
| Item | Value | Who |
| --- | --- | --- |
| Silver locket | 25 gp | Ash |
| Sea chart | 10 gp | Bree |
| Potion of healing | 50 gp | Party |

## Tasks
- [x] Introduce Mira
- [ ] Hint at the temple
- [ ] Give the sea chart
`,
  'Sessions/Session 2.md': `# Session 2: Into the temple

![[sunken-temple-map.png]]

## Plan
1. Boat to the reef
2. Read the inscription (see [[Sunken Temple#Inscription]])
3. Fight the **sahuagin**

## Loose ends
- [ ] Who sent the letter?
- [ ] Mira's debt to the *Harbourmaster*

\`\`\`
DC 14 Perception: the statue's eyes follow you
\`\`\`
`,
  'Places/Saltmarsh.md': `# Saltmarsh

A fishing town. See [[Mira Thorn]] and the [[Harbourmaster]].

## Inns
- The Drowned Rat
- The Wicker Goat
`,
  'Places/Sunken Temple.md': `# Sunken Temple

## Inscription
> The crown sleeps where the tide forgets.

## Rooms
| Room | Monster | Treasure |
| --- | --- | --- |
| Hall | 2 sahuagin | none |
| Shrine | Priestess | Sunken crown |
`,
  'NPCs/Mira Thorn.md': `# Mira Thorn

Smuggler, friendly. Lives in [[Saltmarsh]].

## Secrets
> [!warning] Do not tell the players
> She works for the [[Harbourmaster]].
`,
  'NPCs/Villains/Harbourmaster.md': `# The Harbourmaster

Runs Saltmarsh's docks. Wants the crown from the [[Sunken Temple]].
`,
  'Inbox.md': `Ideas to sort:

- A storm at sea
- [[Mira Thorn]] gets arrested
`,
}

/** Writes the sample folder and returns its path; `image` is a PNG copied in as the temple map. */
export function writeNotesSample(image: string): string {
  const folder = mkdtempSync(join(tmpdir(), 'PROTOTYPE-notes-sample-'))
  for (const [path, text] of Object.entries(NOTES)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true })
    writeFileSync(join(folder, path), text)
  }
  mkdirSync(join(folder, 'Maps'))
  copyFileSync(image, join(folder, 'Maps', 'sunken-temple-map.png'))
  mkdirSync(join(folder, 'Handouts'))
  return folder
}

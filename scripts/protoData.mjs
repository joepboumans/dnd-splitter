// PROTOTYPE (#355): user data with a demo Notes folder, for `npm run proto` and the pictures.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const NOTES = {
  'The Ruined Hall.md': '# The Ruined Hall\n\n> [!note] Read aloud\n> Moss covers the broken pillars, and somewhere above you a chain creaks. The air smells of wet ash.\n\nThree [[@Goblin]]s keep watch from the balcony. They are bored, and **more afraid of the dragon** than of the party.\n\n## What the party can find\n\n- A cracked **sun medallion** under the third pillar (DC 13 Investigation). It is warm to the touch and glows when [[Old Marrow]] is near\n- Fresh claw marks, far too large for a goblin\n- The trapdoor to the [[Cellar]]\n\n## When the alarm sounds\n\n1. The goblins drop the chandelier: DC 14 Dexterity, 2d6 bludgeoning\n2. One of them runs for the bell\n3. The [[@Ancient Red Dragon]] wakes in 1d4 Rounds\n\n> [!warning] Not a fair fight\n> Give them a way out before the dragon lands.\n\n## Loot\n\n| Where | What | Worth |\n| --- | --- | --- |\n| Balcony | Silver whistle | 25 gp |\n| Third pillar | Sun medallion | priceless |\n\n### Still to prepare\n\n- [x] Draw the balcony\n- [ ] Pick music for the dragon\n',
  'Cellar.md': '# Cellar\n\nCold and wet. The door is stuck: DC 15 Strength.\n\nBehind the barrels sits [[Old Marrow]], who only wants to go home.\n',
  'Session 12.md': '# Session 12\n\n1. Recap: the party left [[Camp]] at dusk\n2. [[The Ruined Hall]]\n3. The deal with [[Old Marrow]]\n\n> If they are low on spells, let them rest in the well.\n',
  'Places/Camp.md': '# Camp\n\nGoblin scouts watch the treeline after dusk.\n',
  'Places/Old well.md': '# Old well\n\n30 ft deep. A safe place for a short rest.\n',
  'People/Old Marrow.md': '# Old Marrow\n\nA retired gravedigger. Speaks slowly, lies badly.\n',
  "Handouts/Lord's letter.md": "# Lord's letter\n\nBring me the medallion, and the forest is yours.\n",
}

export function prepare(dir) {
  const notes = join(dir, 'notes')
  for (const [path, text] of Object.entries(NOTES)) {
    const file = join(notes, path)
    mkdirSync(dirname(file), { recursive: true })
    if (!existsSync(file)) writeFileSync(file, text)
  }
  const settings = join(dir, 'settings.json')
  if (!existsSync(settings)) writeFileSync(settings, JSON.stringify({ tourSeen: true, lastNotesFolder: notes }))
}

// PROTOTYPE (#355): user data with a demo Notes folder, for `npm run proto` and the pictures.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const NOTES = {
  'The Ruined Hall.md': '# The Ruined Hall\n\nMoss covers the broken pillars. Three [[@Goblin]]s keep watch from the balcony.\n\n## What the party can find\n\n- A cracked **sun medallion** under the third pillar (DC 13 Investigation)\n- Fresh claw marks, far too large for a goblin\n- The trapdoor to the [[Cellar]]\n\n## When the alarm sounds\n\nThe [[@Ancient Red Dragon]] wakes in 1d4 Rounds.\n\n![[@Goblin]]\n',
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

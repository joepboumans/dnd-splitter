// A Library item's card as HTML (#327): in full for the DM (Library reference hovers and Embeds), and cut down for a
// Handout, where players never get a Stat Block's or Lair Actions' stats beyond a Stat Block's AC and HP when shown.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { LibraryEntry } from '../../../core/libraryRefs'
import { spellSummary } from './spellSearch'
import { StatBlockView } from './StatBlockView'

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * `full` on the DM Screen; `players` for a Handout, `players+stats` for one with Show HP and AC. Spells and Conditions
 * show in full either way.
 */
export type CardFor = 'full' | 'players' | 'players+stats'

export function libraryCardHtml(entry: LibraryEntry, cardFor: CardFor): string {
  const title = `<h4>${escape(entry.name)}</h4>`
  switch (entry.kind) {
    case 'Stat Block': {
      const s = entry.statBlock
      if (cardFor === 'full') return renderToStaticMarkup(createElement(StatBlockView, { statBlock: s }))
      return title + (cardFor === 'players+stats' ? `<p>Armor Class ${escape(String(s.ac))} · Hit Points ${escape(String(s.hp))}</p>` : '')
    }
    case 'Lair Actions':
      if (cardFor !== 'full') return title
      return `${title}<ul>${entry.lairActions.actions.map((a) => `<li><strong>${escape(a.name)}.</strong> ${escape(a.text)}</li>`).join('')}</ul>`
    case 'Spell': {
      const s = entry.spell
      const summary = spellSummary(s) + (s.duration ? ` · ${s.duration}` : '') + (s.concentration ? ' · Concentration' : '')
      return `${title}<p><em>${escape(summary)}</em></p>${s.text ? `<p>${escape(s.text)}</p>` : ''}`
    }
    case 'Condition':
      return title + (entry.description ? `<p>${escape(entry.description)}</p>` : '')
  }
}

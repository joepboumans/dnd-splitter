import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { CombatView, DmViewModel } from '../../../core/types'
import { emptySelection } from './selectTool'

// The renderer's api reads window.dndSplitter on import; rendering to markup never calls it.
vi.stubGlobal('window', {})
const { CombatTracker } = await import('./CombatTracker')

const round3: CombatView = { round: 3, combatants: [], groups: [], ended: [], concentrationNotices: [] }

/** The Combat Tracker as the DM View renders it, with no rows: only its header and foot. */
function render(combat: CombatView | null): { header: string; foot: string } {
  const model = { combat, tokens: [], pcs: [], lairActions: [], openMapId: null } as unknown as DmViewModel
  const noop = () => {}
  const html = renderToStaticMarkup(
    createElement(CombatTracker, {
      model,
      dispatch: async () => ({ ok: true }) as never,
      selection: emptySelection,
      setSelection: noop,
      onShowToken: noop,
      onTurn: noop,
      onStartCombat: noop,
      onPcFromSheet: async () => {},
      onGroup: noop,
      canGroup: false, detailsShow: false,
      onClose: noop,
    }),
  )
  const header = html.slice(html.indexOf('<header'), html.indexOf('</header>'))
  const foot = html.includes('<footer') ? html.slice(html.indexOf('<footer'), html.indexOf('</footer>')) : ''
  return { header, foot }
}

const labels = (html: string) => [...html.matchAll(/<(?:button|summary)[^>]*aria-label="([^"]+)"/g)].map((m) => m[1])

describe('the Combat Tracker header (ADR-0033): one row of icons', () => {
  it('during Combat: the Round, then icons for Add PC, Lair actions, Group, End combat and close; no Previous or Next', () => {
    const { header } = render(round3)
    expect(header).toContain('Round 3')
    expect(labels(header)).toEqual(['Add PC', 'Lair actions', 'Group', 'End combat', 'Close the Combat Tracker'])
  })

  it('outside Combat: Start combat, then Add PC, Lair actions and close', () => {
    const { header } = render(null)
    expect(header).toContain('Start combat')
    expect(labels(header)).toEqual(['Add PC', 'Lair actions', 'Close the Combat Tracker'])
  })

  it('has no Swap side: the Table View settings set the Turn Order Strip’s edge', () => {
    expect(render(round3).header).not.toContain('Swap')
    expect(render(null).header).not.toContain('Swap')
  })
})

describe('the Combat Tracker’s foot (ADR-0033)', () => {
  it('during Combat holds Previous turn and a Next turn button', () => {
    const { foot } = render(round3)
    expect(labels(foot)).toEqual(['Previous turn', 'Next turn'])
    expect(foot).toContain('aria-label="Next turn">Next turn <svg')
  })

  it('is not there outside Combat', () => {
    expect(render(null).foot).toBe('')
  })
})

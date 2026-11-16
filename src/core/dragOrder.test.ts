import { describe, expect, it } from 'vitest'
import { draggedKeys, dragLines, dropAt, groupsTogether, lineKey, moveBlock, nearestGap, planDrag, type Dragged, type DragPlan, type DragRow, type Gap } from './dragOrder'

const monster = (id: string, groupId: string | null = null): DragRow => ({ id, kind: 'monster', groupId })
const pc = (id: string): DragRow => ({ id, kind: 'pc', groupId: null })
const lair: DragRow = { id: 'lair', kind: 'lair', groupId: null }

// Aria, [G: g1 g2 g3], ogre, Lair: on screen Aria, the G header, g1, g2, g3, ogre, Lair.
const order: DragRow[] = [pc('aria'), monster('g1', 'G'), monster('g2', 'G'), monster('g3', 'G'), monster('ogre'), lair]

/** A gap as text: the line it opens above ("end" at the bottom), with "in G" when it is inside Group G. */
function describeGap(plan: DragPlan, gap: Gap): string {
  const line = plan.lines[gap.at]
  return `${line ? lineKey(line) : 'end'}${gap.groupId ? ` in ${gap.groupId}` : ''}`
}
const gaps = (dragged: Dragged, rows = order) => {
  const plan = planDrag(rows, dragged)!
  return plan.gaps.map((g) => describeGap(plan, g))
}
/** What dropping `dragged` into the gap described as in `describeGap` does. */
function dropInto(dragged: Dragged, gap: string, rows = order) {
  const plan = planDrag(rows, dragged)!
  const found = plan.gaps.find((g) => describeGap(plan, g) === gap)
  if (!found) throw new Error(`No gap ${gap}`)
  return dropAt(plan, found)
}

describe('the lines a drag works over (ADR-0018)', () => {
  it('puts each Group’s header above its first member', () => {
    expect(dragLines(order).map(lineKey)).toEqual(['row:aria', 'group:G', 'row:g1', 'row:g2', 'row:g3', 'row:ogre', 'row:lair'])
  })

  it('a row moves alone; a Group moves with its header and members', () => {
    expect(draggedKeys(order, { rowId: 'g2' })).toEqual(['row:g2'])
    expect(draggedKeys(order, { groupId: 'G' })).toEqual(['group:G', 'row:g1', 'row:g2', 'row:g3'])
  })
})

describe('where the gap can open (ADR-0018)', () => {
  it('for a monster: inside a Group just under its header, between members and under its last member, and outside it above the header and below that', () => {
    expect(gaps({ rowId: 'ogre' })).toEqual(['row:aria', 'group:G', 'row:g1 in G', 'row:g2 in G', 'row:g3 in G', 'row:lair in G', 'row:lair', 'end'])
  })

  it('a PC and the Lair skip over Groups', () => {
    expect(gaps({ rowId: 'aria' })).toEqual(['group:G', 'row:ogre', 'row:lair', 'end'])
    expect(gaps({ rowId: 'lair' })).toEqual(['row:aria', 'group:G', 'row:ogre', 'end'])
  })

  it('a dragged Group skips over other Groups', () => {
    const two = [monster('g1', 'G'), monster('g2', 'G'), monster('w1', 'W'), monster('w2', 'W'), pc('aria')]
    expect(gaps({ groupId: 'G' }, two)).toEqual(['group:W', 'row:aria', 'end'])
    expect(gaps({ groupId: 'W' }, two)).toEqual(['group:G', 'row:aria', 'end'])
  })

  it('starts where the dragged row or Group was', () => {
    const plan = (d: Dragged) => planDrag(order, d)!
    expect(describeGap(plan({ rowId: 'ogre' }), plan({ rowId: 'ogre' }).start)).toBe('row:lair')
    expect(describeGap(plan({ rowId: 'g3' }), plan({ rowId: 'g3' }).start)).toBe('row:ogre in G')
    expect(describeGap(plan({ groupId: 'G' }), plan({ groupId: 'G' }).start)).toBe('row:ogre')
  })

  it('nothing to drag when it is not in the list', () => {
    expect(planDrag(order, { rowId: 'gone' })).toBeNull()
  })
})

describe('what a drop does (ADR-0018)', () => {
  it('a monster whose gap is inside a Group joins it there', () => {
    expect(dropInto({ rowId: 'ogre' }, 'row:g1 in G')).toEqual({ toIndex: 1, groupId: 'G' })
    expect(dropInto({ rowId: 'ogre' }, 'row:g3 in G')).toEqual({ toIndex: 3, groupId: 'G' })
    expect(dropInto({ rowId: 'ogre' }, 'row:lair in G')).toEqual({ toIndex: 4, groupId: 'G' })
  })

  it('a gap just above the header, or below the last member, is outside the Group', () => {
    expect(dropInto({ rowId: 'ogre' }, 'group:G')).toEqual({ toIndex: 1, groupId: null })
    expect(dropInto({ rowId: 'lair' }, 'row:ogre')).toEqual({ toIndex: 4, groupId: null })
  })

  it('a member dropped outside its Group leaves it and lands exactly there', () => {
    expect(dropInto({ rowId: 'g2' }, 'row:aria')).toEqual({ toIndex: 0, groupId: null })
    expect(dropInto({ rowId: 'g2' }, 'group:G')).toEqual({ toIndex: 1, groupId: null })
    expect(dropInto({ rowId: 'g3' }, 'row:ogre')).toEqual({ toIndex: 3, groupId: null })
  })

  it('a member dropped between its own Group’s members reorders it in the Group', () => {
    expect(dropInto({ rowId: 'g3' }, 'row:g1 in G')).toEqual({ toIndex: 1, groupId: 'G' })
  })

  it('a Group moves as a block, between rows', () => {
    expect(dropInto({ groupId: 'G' }, 'row:aria')).toEqual({ toIndex: 0, groupId: null })
    expect(dropInto({ groupId: 'G' }, 'end')).toEqual({ toIndex: 3, groupId: null })
  })

  it('dropping where it started changes nothing', () => {
    expect(dropInto({ rowId: 'ogre' }, 'row:lair')).toBeNull()
    expect(dropInto({ rowId: 'g3' }, 'row:ogre in G')).toBeNull()
    expect(dropInto({ groupId: 'G' }, 'row:ogre')).toBeNull()
  })
})

describe('which gap the dragged row is over (ADR-0018)', () => {
  // Every line 10 high; the dragged row too.
  const plan = planDrag(order, { rowId: 'ogre' })!
  const heights = plan.lines.map(() => 10)
  const at = (centre: number) => describeGap(plan, nearestGap(plan, heights, 10, centre))

  it('is the gap nearest the dragged row’s middle', () => {
    expect(at(-50)).toBe('row:aria')
    expect(at(5)).toBe('row:aria')
    expect(at(14)).toBe('group:G')
    expect(at(26)).toBe('row:g1 in G')
    expect(at(500)).toBe('end')
  })

  it('just under a Group’s last member, the upper half is inside the Group and the lower half outside', () => {
    // The last member, g3, ends at 50.
    expect(at(52)).toBe('row:lair in G')
    expect(at(58)).toBe('row:lair')
  })
})

describe('moving a block of rows', () => {
  const group = (r: DragRow) => r.groupId
  it('puts the block at the index counted without it', () => {
    expect(moveBlock(order, (r) => r.groupId === 'G', 0, group).map((r) => r.id)).toEqual(['g1', 'g2', 'g3', 'aria', 'ogre', 'lair'])
    expect(moveBlock(order, (r) => r.id === 'aria', 4, group).map((r) => r.id)).toEqual(['g1', 'g2', 'g3', 'ogre', 'aria', 'lair'])
  })

  it('refuses to split a Group', () => {
    expect(() => moveBlock(order, (r) => r.id === 'aria', 2, group)).toThrow(/stay together/)
  })

  it('knows when every Group stands together', () => {
    expect(groupsTogether(order, group)).toBe(true)
    expect(groupsTogether([monster('a', 'G'), pc('p'), monster('b', 'G')], group)).toBe(false)
  })
})

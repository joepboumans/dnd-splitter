import { describe, expect, it } from 'vitest'
import { CompletionContext, type Completion, type CompletionResult } from '@codemirror/autocomplete'
import { EditorState } from '@codemirror/state'
import { noteLinkSource } from './noteCompletion'

const PATHS = ['Session 1.md', 'Session 2.md', 'NPCs/Bob.md', 'Places/Bob.md', 'Rules.md', 'maps/Cave.png', 'Cave.md', 'Story/Cave.canvas', 'Story/Chapter 1.canvas', 'Files/rules.pdf', '.trash/Session 0.md', '.trash/old.png']
const NOTES: Record<string, string> = { 'Session 1.md': '# Session 1\n\n## The ambush\n\n```\n# not a heading\n```\n' }

/** What the picker offers with the DM's text typed up to the cursor, in the Note at `from`. */
async function pick(typed: string, from = 'Rules.md', doc = typed) {
  const source = noteLinkSource({ path: from, paths: () => PATHS, readNote: async (p) => NOTES[p] ?? null })
  const result = (await source(new CompletionContext(EditorState.create({ doc }), typed.length, false))) as CompletionResult | null
  const opts = (result?.options ?? []) as (Completion & { inserted?: string })[]
  return { result, labels: opts.map((o) => o.label), inserted: opts.map((o) => o.inserted), details: opts.map((o) => o.detail) }
}

describe('the [[ picker', () => {
  it('lists Notes by name with their folder and the exact link, best fuzzy match first, nothing from .trash', async () => {
    const { labels, details, inserted } = await pick('See [[Sess')
    expect(labels).toEqual(['Session 1', 'Session 2'])
    expect(details).toEqual(['Notes folder', 'Notes folder'])
    expect(inserted).toEqual(['[[Session 1]]', '[[Session 2]]'])
    expect((await pick('[[ses2')).labels[0]).toBe('Session 2')
  })

  it('lists every Note and Story Board, no images or other files, for a bare [[', async () => {
    expect((await pick('[[')).labels.sort()).toEqual(['Bob', 'Bob', 'Cave', 'Cave', 'Chapter 1', 'Rules', 'Session 1', 'Session 2'])
  })

  it('shows a Story Board by its name without .canvas, and links it with it, as Obsidian does (#531)', async () => {
    const { labels, details, inserted } = await pick('[[Chap')
    expect({ labels, details, inserted }).toEqual({ labels: ['Chapter 1'], details: ['Story'], inserted: ['[[Chapter 1.canvas]]'] })
    // A Note of the same name keeps its own link.
    expect((await pick('[[Cave')).inserted).toEqual(['[[Cave]]', '[[Cave.canvas]]'])
  })

  it('adds the folder when two Notes share a name', async () => {
    const { inserted, details } = await pick('[[Bob')
    expect(inserted).toEqual(['[[NPCs/Bob]]', '[[Places/Bob]]'])
    expect(details).toEqual(['NPCs', 'Places'])
  })

  it('stays quiet outside a [[', async () => {
    expect((await pick('a [Sess')).result).toBeNull()
    expect((await pick('[[Bob]] and')).result).toBeNull()
  })

  it('lists the headings of the named Note after #, not those in code blocks', async () => {
    const { result, labels, inserted } = await pick('[[Session 1#')
    expect(labels).toEqual(['Session 1', 'The ambush'])
    expect(inserted).toEqual(['[[Session 1#Session 1]]', '[[Session 1#The ambush]]'])
    expect(result!.from).toBe('[[Session 1#'.length)
  })

  it('lists the headings of this Note for [[#', async () => {
    const doc = '# Rules\n\n## Grappling\n\n[[#'
    expect((await pick(doc, 'Rules.md', doc)).labels).toEqual(['Rules', 'Grappling'])
  })

  it('offers no headings for a Note that is not there', async () => {
    expect((await pick('[[Nobody#')).result).toBeNull()
  })
})

describe('the ![[ picker', () => {
  it('lists images and Notes to embed, and no Story Board, which shows as a link', async () => {
    const { labels, inserted } = await pick('![[Cave')
    expect(labels.sort()).toEqual(['Cave', 'Cave.png'])
    expect(inserted.sort()).toEqual(['![[Cave.png]]', '![[Cave]]'])
  })
})

describe('typing on with the picker open', () => {
  it('refilters at once, so Enter right after a keystroke picks rather than waiting on the source', async () => {
    const { result } = await pick('[[S')
    const typed = '[[Ses2'
    const next = result!.update!(result!, result!.from, typed.length, new CompletionContext(EditorState.create({ doc: typed }), typed.length, false))
    expect(next!.options[0].label).toBe('Session 2')
    // A # moves on to headings, which the source answers.
    const hashed = '[[Session 1#'
    expect(result!.update!(result!, result!.from, hashed.length, new CompletionContext(EditorState.create({ doc: hashed }), hashed.length, false))).toBeNull()
  })
})

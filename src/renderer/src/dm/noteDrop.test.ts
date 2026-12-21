import { describe, expect, it } from 'vitest'
import { fileLink, linksText, pastedImageName } from './noteDrop'

describe('linking a dropped or pasted file (#326)', () => {
  it('embeds an image and links any other file, by name when that finds it', () => {
    const paths = ['Session 1.md', 'map.png', 'Handout.pdf', 'Old notes.md']
    expect(fileLink('map.png', 'Session 1.md', paths)).toBe('![[map.png]]')
    expect(fileLink('Handout.pdf', 'Session 1.md', paths)).toBe('[[Handout.pdf]]')
    // A dropped Note is linked as Notes are, without .md.
    expect(fileLink('Old notes.md', 'Session 1.md', paths)).toBe('[[Old notes]]')
  })

  it('writes the path when the name alone would find another file', () => {
    const paths = ['map.png', 'Towns/Inn.md', 'Towns/map.png']
    expect(fileLink('Towns/map.png', 'Towns/Inn.md', paths)).toBe('![[Towns/map.png]]')
  })

  it('names a pasted image by when it was pasted', () => {
    expect(pastedImageName(new Date(2026, 11, 20, 9, 5, 7), 'image/png')).toBe('Pasted image 20261220090507.png')
  })

  it('gives a pasted image the extension of its type', () => {
    const at = new Date(2026, 11, 20, 9, 5, 7)
    expect(pastedImageName(at, 'image/jpeg')).toBe('Pasted image 20261220090507.jpg')
    expect(pastedImageName(at, 'image/gif')).toBe('Pasted image 20261220090507.gif')
    expect(pastedImageName(at, 'image/webp')).toBe('Pasted image 20261220090507.webp')
    expect(pastedImageName(at, 'image/x-unknown')).toBe('Pasted image 20261220090507.png')
  })

  it('separates inserted links from the text before them and from each other with a space', () => {
    expect(linksText(['[[a]]', '![[b.png]]'], 'Drop here.')).toBe(' [[a]] ![[b.png]]')
    expect(linksText(['[[a]]'], 'Drop here ')).toBe('[[a]]')
    expect(linksText(['[[a]]'], 'line\n')).toBe('[[a]]')
    expect(linksText(['[[a]]'], '')).toBe('[[a]]')
  })
})

/** PROTOTYPE (#297): the Notes and images the cards show, read once and shared, so a Note on two cards is one text. */
import { useEffect, useState } from 'react'
import { api } from '../../api'

const texts = new Map<string, string>()
const images = new Map<string, string>()
const told = new Set<() => void>()
const tell = () => told.forEach((t) => t())
function useTold() {
  const [, draw] = useState(0)
  useEffect(() => {
    const t = () => draw((n) => n + 1)
    told.add(t)
    return () => void told.delete(t)
  }, [])
}
const read = (path: string) => void api.readNote(path).then((r) => r.ok && texts.get(path) !== r.value && (texts.set(path, r.value), tell()))
/** Reads them all again, after the DM typed in a Note's own window. */
export const readAgain = () => texts.forEach((_, path) => read(path))

/** A Note's text and how to save it; null while it is read, or without a path. */
export function noteText(path: string | null): [string | null, (text: string) => void] {
  useTold()
  useEffect(() => {
    if (path && !texts.has(path)) read(path)
  }, [path])
  return [path ? (texts.get(path) ?? null) : null, (text) => path && (texts.set(path, text), tell(), void api.writeNote(path, text))]
}
export function useImage(path: string): string | null {
  useTold()
  useEffect(() => {
    if (images.has(path)) return
    images.set(path, '')
    void api.readNoteFile(path).then((r) => r.ok && (images.set(path, URL.createObjectURL(new Blob([r.value as Uint8Array<ArrayBuffer>]))), tell()))
  }, [path])
  return images.get(path) || null
}

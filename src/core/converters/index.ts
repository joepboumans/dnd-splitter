import type { LibraryConverter } from './converter'
import { fivetools } from './fivetools'
import { improvedInitiative } from './improvedInitiative'
import { open5e } from './open5e'

export * from './converter'

/** Every outside format the Library imports and exports (ADR-0011). A new format adds its converter here. */
export const CONVERTERS: readonly LibraryConverter[] = [fivetools, open5e, improvedInitiative]

export function converterById(id: string): LibraryConverter {
  const converter = CONVERTERS.find((c) => c.id === id)
  if (!converter) throw new Error(`No converter for the format "${id}"`)
  return converter
}

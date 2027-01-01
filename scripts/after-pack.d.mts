/** The part of electron-builder's `AfterPackContext` the hook reads. */
export interface Packed {
  electronPlatformName: string
  appOutDir: string
  packager: { executableName?: string }
}

export function afterPack(packed: Packed, launcher?: string): void

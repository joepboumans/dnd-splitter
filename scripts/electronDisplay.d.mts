export interface Host {
  platform: string
  env: Record<string, string | undefined>
  procVersion?: string
}

export interface ElectronDisplaySetup {
  /** Environment variables to add when starting Electron. */
  env: Record<string, string>
  /** Switches to pass to Electron. */
  args: string[]
}

export function isWsl(host: Host): boolean
export function electronDisplaySetup(host: Host): ElectronDisplaySetup
export function currentElectronDisplaySetup(): ElectronDisplaySetup
export function gpuSetup(host: Host): ElectronDisplaySetup
export function currentGpuSetup(): ElectronDisplaySetup
export function withElectronArgs(cliArgs: string[], electronArgs: string[]): string[]

import { describe, expect, it } from 'vitest'
import { electronDisplaySetup, gpuSetup, withElectronArgs } from './electronDisplay.mjs'

const WSL_PROC = 'Linux version 6.6.87.2-microsoft-standard-WSL2 (root@...)'
const UBUNTU_PROC = 'Linux version 6.8.0-45-generic (buildd@lcy02-amd64-115)'

describe('electronDisplaySetup', () => {
  it('runs native Linux Wayland desktops through XWayland', () => {
    const setup = electronDisplaySetup({
      platform: 'linux',
      env: { XDG_SESSION_TYPE: 'wayland', WAYLAND_DISPLAY: 'wayland-0', DISPLAY: ':0' },
      procVersion: UBUNTU_PROC,
    })
    expect(setup).toEqual({ env: {}, args: ['--ozone-platform=x11'] })
  })

  it('leaves native Linux on Wayland when XWayland is not available', () => {
    const env = { XDG_SESSION_TYPE: 'wayland', WAYLAND_DISPLAY: 'wayland-0' }
    expect(electronDisplaySetup({ platform: 'linux', env, procVersion: UBUNTU_PROC })).toEqual({ env: {}, args: [] })
  })

  it('changes nothing on an X11 desktop', () => {
    const env = { XDG_SESSION_TYPE: 'x11', DISPLAY: ':0' }
    expect(electronDisplaySetup({ platform: 'linux', env, procVersion: UBUNTU_PROC })).toEqual({ env: {}, args: [] })
  })

  it('keeps WSL on Wayland, even though WSLg also offers X11', () => {
    const env = { WAYLAND_DISPLAY: 'wayland-0', DISPLAY: ':0' }
    const wayland = { env: { XDG_SESSION_TYPE: 'wayland' }, args: [] }
    expect(electronDisplaySetup({ platform: 'linux', env, procVersion: WSL_PROC })).toEqual(wayland)
    expect(electronDisplaySetup({ platform: 'linux', env: { ...env, WSL_DISTRO_NAME: 'Ubuntu' } })).toEqual(wayland)
  })

  it('respects a session type already set on WSL', () => {
    const env = { WAYLAND_DISPLAY: 'wayland-0', XDG_SESSION_TYPE: 'x11', WSL_DISTRO_NAME: 'Ubuntu' }
    expect(electronDisplaySetup({ platform: 'linux', env })).toEqual({ env: {}, args: [] })
  })

  it('changes nothing off Linux', () => {
    for (const platform of ['win32', 'darwin']) {
      const env = { WAYLAND_DISPLAY: 'wayland-0', DISPLAY: ':0' }
      expect(electronDisplaySetup({ platform, env })).toEqual({ env: {}, args: [] })
    }
  })
})

describe('withElectronArgs', () => {
  it('hands the switches to Electron after --', () => {
    expect(withElectronArgs(['dev'], ['--ozone-platform=x11'])).toEqual(['dev', '--', '--ozone-platform=x11'])
  })

  it('keeps Electron arguments the user passed', () => {
    expect(withElectronArgs(['dev', '--', '--ignore-gpu-blocklist'], ['--ozone-platform=x11'])).toEqual([
      'dev',
      '--',
      '--ozone-platform=x11',
      '--ignore-gpu-blocklist',
    ])
  })

  it('leaves the arguments alone when there are no switches', () => {
    expect(withElectronArgs(['preview'], [])).toEqual(['preview'])
  })
})

describe('gpuSetup', () => {
  it('turns the GPU on through D3D12 on WSL only', () => {
    expect(gpuSetup({ platform: 'linux', env: {}, procVersion: WSL_PROC })).toEqual({ env: { GALLIUM_DRIVER: 'd3d12' }, args: ['--ignore-gpu-blocklist'] })
    expect(gpuSetup({ platform: 'linux', env: {}, procVersion: UBUNTU_PROC })).toEqual({ env: {}, args: [] })
    expect(gpuSetup({ platform: 'win32', env: {} })).toEqual({ env: {}, args: [] })
  })

  it('keeps a GALLIUM_DRIVER already set', () => {
    expect(gpuSetup({ platform: 'linux', env: { GALLIUM_DRIVER: 'llvmpipe' }, procVersion: WSL_PROC }).env).toEqual({})
  })
})

// The built-in Marker Textures the graphics card draws live (#449). Each is drawn into a strip of outline that tiles
// along it, once for every marker and preview that shows it at about the same size, so ten markers cost no more than one.
import { CanvasSource, Texture } from 'pixi.js'
import { LIVE_LOOKS, PERIOD } from './liveLooks'

/** A built-in Marker Texture that is drawn live. */
export type LiveTexture = keyof typeof LIVE_LOOKS

export const isLiveTexture = (name: string): name is LiveTexture => name in LIVE_LOOKS

const FRAMES_PER_SECOND = 30
/** After how many frames every texture starts again: 6 seconds. */
const LOOP_FRAMES = 180

/** How many times as long as it is high a tile of a live texture is. */
export const liveAspect = (name: LiveTexture) => PERIOD / (1 - LIVE_LOOKS[name].start)

const MIN_HEIGHT = 16
const MAX_HEIGHT = 512
/** The height strips are made in to be shown `px` high: at least that, in steps, so that zooming does not make one for every size. */
const stripHeight = (px: number) => Math.round(2 ** (Math.ceil(2 * Math.log2(Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, px)))) / 2))

/** One tile of a live texture, its outer edge at the top. */
interface Strip {
  canvas: HTMLCanvasElement
  texture: Texture
  /** The frame it holds, or -1. */
  frame: number
  usedAt: number
}
/** By name and height. */
const strips = new Map<string, Strip>()
/** How long a strip nothing shows any more is kept, in ms. */
const KEEP_MS = 2000

/** A live texture's tile as it looks now, to be shown about `px` pixels high; drawn again only when its next frame is due. */
export function liveStrip(name: LiveTexture, px: number): Strip {
  const now = performance.now()
  const height = stripHeight(px)
  const key = `${name} ${height}`
  let strip = strips.get(key)
  if (!strip) {
    for (const [old, { texture, usedAt }] of strips) {
      if (now - usedAt < KEEP_MS) continue
      texture.destroy(true)
      strips.delete(old)
    }
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(height * liveAspect(name))
    canvas.height = height
    strip = { canvas, texture: new Texture({ source: new CanvasSource({ resource: canvas, addressModeU: 'repeat' }) }), frame: -1, usedAt: now }
    strips.set(key, strip)
  }
  strip.usedAt = now
  const frame = Math.floor((now / 1000) * FRAMES_PER_SECOND) % LOOP_FRAMES
  if (frame !== strip.frame) {
    strip.frame = frame
    painter ??= makePainter()
    painter?.paint(name, frame / LOOP_FRAMES, strip.canvas)
    strip.texture.source.update()
  }
  return strip
}

/** Draws looks with a WebGL context of its own, so that the previews, outside Pixi, can use it too. */
interface Painter {
  paint(name: LiveTexture, time: number, to: HTMLCanvasElement): void
}
let painter: Painter | null = null

const vertex = /* glsl */ `#version 300 es
void main() { gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0); }
`

function makePainter(): Painter | null {
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl2', { depth: false, antialias: false })
  if (!gl) return null
  // The next paint starts afresh.
  canvas.addEventListener('webglcontextlost', () => (painter = null))
  const programs = new Map<LiveTexture, WebGLProgram>()
  const program = (name: LiveTexture) => {
    const known = programs.get(name)
    if (known) return known
    const made = gl.createProgram()
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, LIVE_LOOKS[name].fragment]] as const) {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(made, shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.error(`Marker Texture ${name}: ${gl.getShaderInfoLog(shader)}`)
    }
    gl.linkProgram(made)
    programs.set(name, made)
    return made
  }
  return {
    paint(name, time, to) {
      const { width, height } = to
      // It only grows: strips of several sizes take turns.
      if (canvas.width < width) canvas.width = width
      if (canvas.height < height) canvas.height = height
      const used = program(name)
      gl.useProgram(used)
      gl.viewport(0, 0, width, height)
      gl.uniform2f(gl.getUniformLocation(used, 'uSize'), width, height)
      gl.uniform1f(gl.getUniformLocation(used, 'uTime'), time)
      gl.uniform1f(gl.getUniformLocation(used, 'uStart'), LIVE_LOOKS[name].start)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      const context = to.getContext('2d')!
      context.clearRect(0, 0, width, height)
      context.drawImage(canvas, 0, canvas.height - height, width, height, 0, 0, width, height)
    },
  }
}

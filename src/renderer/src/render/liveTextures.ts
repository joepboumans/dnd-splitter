// The built-in Marker Textures the graphics card draws live (#449). Each is drawn into a strip of outline that tiles
// along it, once for every marker and preview that shows it in the same colour at about the same size, so ten markers cost
// no more than one.
import { CanvasSource, Texture } from 'pixi.js'
import type { BuiltInMarkerTexture, BuiltInTexture } from '../../../core/markerTexture'
import { LIVE_LOOKS, PERIOD, STILLS, type Still } from './liveLooks'

/** A `#rrggbb` colour's red, green and blue, 0 to 1. */
const rgbOf = (colour: string) => [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16) / 255)

const FRAMES_PER_SECOND = 30
/** After how many frames every texture starts again: 6 seconds. */
const LOOP_FRAMES = 180

/** How many times as long as it is high a tile of a live texture is. */
export const liveAspect = ({ builtIn }: BuiltInMarkerTexture) => PERIOD / (1 - LIVE_LOOKS[builtIn].start)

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
/** By name, colour and height. */
const strips = new Map<string, Strip>()
/** How long a strip nothing shows any more is kept, in ms. */
const KEEP_MS = 2000

/** A live texture's tile as it looks now, to be shown about `px` pixels high; drawn again only when its next frame is due. */
export function liveStrip(texture: BuiltInMarkerTexture, px: number): Strip {
  const now = performance.now()
  const height = stripHeight(px)
  const key = `${texture.builtIn} ${texture.colour ?? ''} ${height}`
  let strip = strips.get(key)
  if (!strip) {
    for (const [old, { texture, usedAt }] of strips) {
      if (now - usedAt < KEEP_MS) continue
      texture.destroy(true)
      strips.delete(old)
    }
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(height * liveAspect(texture))
    canvas.height = height
    strip = { canvas, texture: new Texture({ source: new CanvasSource({ resource: canvas, addressModeU: 'repeat' }) }), frame: -1, usedAt: now }
    strips.set(key, strip)
  }
  strip.usedAt = now
  const frame = Math.floor((now / 1000) * FRAMES_PER_SECOND) % LOOP_FRAMES
  if (frame !== strip.frame) {
    painter ??= makePainter()
    // Not drawn yet while its shaders compile: tried again the next time it is shown.
    if (painter?.paint(texture, frame / LOOP_FRAMES, strip.canvas)) {
      strip.frame = frame
      strip.texture.source.update()
    }
  }
  return strip
}

/** Draws looks with a WebGL context of its own, so that the previews, outside Pixi, can use it too. */
interface Painter {
  /** False, with nothing drawn, while the look's shaders are still compiling. */
  paint(texture: BuiltInMarkerTexture, time: number, to: HTMLCanvasElement): boolean
}
let painter: Painter | null = null

const wholeStrip = /* glsl */ `#version 300 es
void main() { gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0); }
`

function makePainter(): Painter | null {
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl2', { depth: false, antialias: false })
  if (!gl) return null
  // The next paint starts afresh.
  canvas.addEventListener('webglcontextlost', () => (painter = null))
  // Lets shaders compile in the background. Asking how one went before it is done would make both screens wait for it.
  const parallel = gl.getExtension('KHR_parallel_shader_compile')
  /** By fragment shader. */
  const programs = new Map<string, { made: WebGLProgram; ready: boolean }>()
  /** Null while it is compiling. */
  const program = (name: BuiltInTexture, fragment: string, vertex = wholeStrip): WebGLProgram | null => {
    const known = programs.get(fragment)
    if (known) {
      if (!known.ready && parallel && !gl.getProgramParameter(known.made, parallel.COMPLETION_STATUS_KHR)) return null
      if (!known.ready && !gl.getProgramParameter(known.made, gl.LINK_STATUS)) {
        const logs = (gl.getAttachedShaders(known.made) ?? []).map((shader) => gl.getShaderInfoLog(shader))
        console.error(`Marker Texture ${name}: ${[gl.getProgramInfoLog(known.made), ...logs].join(' ')}`)
      }
      known.ready = true
      return known.made
    }
    const made = gl.createProgram()
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(made, shader)
    }
    gl.linkProgram(made)
    programs.set(fragment, { made, ready: false })
    return null
  }
  /** Makes a program ready to draw a strip of this size. */
  const use = (used: WebGLProgram, name: BuiltInTexture, width: number, height: number) => {
    gl.useProgram(used)
    gl.viewport(0, 0, width, height)
    gl.uniform2f(gl.getUniformLocation(used, 'uSize'), width, height)
    gl.uniform1f(gl.getUniformLocation(used, 'uStart'), LIVE_LOOKS[name].start)
  }

  /** The parts of looks that stand still, by look and size, for every colour: drawn once, and kept as long as strips are. */
  const stills = new Map<string, { textures: WebGLTexture[]; usedAt: number }>()
  const still = (name: BuiltInTexture, drawn: WebGLProgram, count: number, width: number, height: number): WebGLTexture[] => {
    const now = performance.now()
    const key = `${name} ${width} ${height}`
    const known = stills.get(key)
    if (known) {
      known.usedAt = now
      return known.textures
    }
    for (const [old, { textures, usedAt }] of stills) {
      if (now - usedAt < KEEP_MS) continue
      for (const texture of textures) gl.deleteTexture(texture)
      stills.delete(old)
    }
    const target = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, target)
    const textures = STILLS.map((_, i) => {
      const texture = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, texture)
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, texture, 0)
      return texture
    })
    gl.drawBuffers(STILLS.map((_, i) => gl.COLOR_ATTACHMENT0 + i))
    use(drawn, name, width, height)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count)
    gl.disable(gl.BLEND)
    gl.deleteFramebuffer(target)
    stills.set(key, { textures, usedAt: now })
    return textures
  }
  return {
    paint({ builtIn, colour }, time, to) {
      const { width, height } = to
      const look: { fragment: string; still?: Still } = LIVE_LOOKS[builtIn]
      const used = program(builtIn, look.fragment)
      const usedStill = look.still && program(builtIn, look.still.fragment, look.still.vertex)
      if (!used || usedStill === null) return false
      // It only grows: strips of several sizes take turns.
      if (canvas.width < width) canvas.width = width
      if (canvas.height < height) canvas.height = height
      const textures = look.still && usedStill ? still(builtIn, usedStill, look.still.count, width, height) : []
      use(used, builtIn, width, height)
      textures.forEach((texture, i) => {
        gl.activeTexture(gl.TEXTURE0 + i)
        gl.bindTexture(gl.TEXTURE_2D, texture)
        gl.uniform1i(gl.getUniformLocation(used, STILLS[i]), i)
      })
      gl.uniform1f(gl.getUniformLocation(used, 'uTime'), time)
      const { mid, white } = LIVE_LOOKS[builtIn]
      gl.uniform1f(gl.getUniformLocation(used, 'uMid'), mid)
      gl.uniform1f(gl.getUniformLocation(used, 'uWhite'), white)
      gl.uniform3fv(gl.getUniformLocation(used, 'uColour'), colour ? rgbOf(colour) : [-1, -1, -1])
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      const context = to.getContext('2d')!
      context.clearRect(0, 0, width, height)
      context.drawImage(canvas, 0, canvas.height - height, width, height, 0, 0, width, height)
      return true
    },
  }
}

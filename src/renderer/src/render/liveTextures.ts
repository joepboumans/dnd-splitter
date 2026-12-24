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
/** How long what nothing shows any more is kept, in ms. */
const KEEP_MS = 2000

/** Frees what was last used too long ago to keep. */
function dropUnused<T extends { usedAt: number }>(kept: Map<string, T>, now: number, free: (unused: T) => void) {
  for (const [key, one] of kept) {
    if (now - one.usedAt < KEEP_MS) continue
    free(one)
    kept.delete(key)
  }
}

/**
 * Whether a live texture can be drawn: 'loading' while its shaders compile, which this starts, and 'failed' for good
 * when they do not or there is no WebGL 2. Until 'ready' its strips are empty.
 */
export type LiveState = 'ready' | 'loading' | 'failed'
export function liveState({ builtIn }: BuiltInMarkerTexture): LiveState {
  if (painter === undefined) painter = makePainter()
  return painter ? painter.state(builtIn) : 'failed'
}

/**
 * A live texture's tile, to be shown about `px` pixels high, as it looks now, or in its first frame when `still`; drawn
 * again only when its next frame is due.
 */
export function liveStrip(texture: BuiltInMarkerTexture, px: number, still = false): Strip {
  const now = performance.now()
  const height = stripHeight(px)
  const key = `${texture.builtIn} ${texture.colour ?? ''} ${height}`
  let strip = strips.get(key)
  if (!strip) {
    dropUnused(strips, now, ({ texture }) => texture.destroy(true))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(height * liveAspect(texture))
    canvas.height = height
    strip = { canvas, texture: new Texture({ source: new CanvasSource({ resource: canvas, addressModeU: 'repeat' }) }), frame: -1, usedAt: now }
    strips.set(key, strip)
  }
  strip.usedAt = now
  const frame = still ? 0 : Math.floor((now / 1000) * FRAMES_PER_SECOND) % LOOP_FRAMES
  // While its shaders compile it is tried again the next time it is shown.
  if (frame !== strip.frame && liveState(texture) === 'ready') {
    painter!.paint(texture, frame / LOOP_FRAMES, strip.canvas)
    strip.frame = frame
    strip.texture.source.update()
  }
  return strip
}

/** Draws looks with a WebGL context of its own, so that the previews, outside Pixi, can use it too. */
interface Painter {
  /** Whether the look can be painted; starts compiling its shaders the first time. */
  state(name: BuiltInTexture): LiveState
  /** Only once the look is 'ready'. */
  paint(texture: BuiltInMarkerTexture, time: number, to: HTMLCanvasElement): void
}
/** Undefined until something needs it, null when there is no WebGL 2. */
let painter: Painter | null | undefined

const wholeStrip = /* glsl */ `#version 300 es
void main() { gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0); }
`

function makePainter(): Painter | null {
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl2', { depth: false, antialias: false })
  if (!gl) return null
  // The next paint starts afresh.
  canvas.addEventListener('webglcontextlost', () => (painter = undefined))
  // Lets shaders compile in the background. Asking how one went before it is done would make both screens wait for it.
  const parallel = gl.getExtension('KHR_parallel_shader_compile')
  /** By fragment shader. */
  const programs = new Map<string, { made: WebGLProgram; state: LiveState }>()
  const program = (name: BuiltInTexture, fragment: string, vertex = wholeStrip) => {
    const known = programs.get(fragment)
    if (known) {
      if (known.state !== 'loading' || (parallel && !gl.getProgramParameter(known.made, parallel.COMPLETION_STATUS_KHR))) return known
      known.state = gl.getProgramParameter(known.made, gl.LINK_STATUS) ? 'ready' : 'failed'
      if (known.state === 'failed') {
        const logs = (gl.getAttachedShaders(known.made) ?? []).map((shader) => gl.getShaderInfoLog(shader))
        console.error(`Marker Texture ${name}: ${[gl.getProgramInfoLog(known.made), ...logs].join(' ')}`)
      }
      return known
    }
    const made = gl.createProgram()
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(made, shader)
    }
    gl.linkProgram(made)
    const compiling = { made, state: 'loading' as LiveState }
    programs.set(fragment, compiling)
    return compiling
  }
  const lookOf = (name: BuiltInTexture): { fragment: string; mid: number; white: number; still?: Still } => LIVE_LOOKS[name]
  const programsOf = (name: BuiltInTexture) => {
    const { fragment, still } = lookOf(name)
    return { whole: program(name, fragment), still: still && program(name, still.fragment, still.vertex) }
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
    dropUnused(stills, now, ({ textures }) => textures.forEach((texture) => gl.deleteTexture(texture)))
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
    state(name) {
      const states = Object.values(programsOf(name)).map((made) => made?.state ?? 'ready')
      return states.find((state) => state === 'failed') ?? states.find((state) => state === 'loading') ?? 'ready'
    },
    paint({ builtIn, colour }, time, to) {
      const { width, height } = to
      const { mid, white, still: drawnOnce } = lookOf(builtIn)
      const programs = programsOf(builtIn)
      const used = programs.whole.made
      // It only grows: strips of several sizes take turns.
      if (canvas.width < width) canvas.width = width
      if (canvas.height < height) canvas.height = height
      const textures = drawnOnce && programs.still ? still(builtIn, programs.still.made, drawnOnce.count, width, height) : []
      use(used, builtIn, width, height)
      textures.forEach((texture, i) => {
        gl.activeTexture(gl.TEXTURE0 + i)
        gl.bindTexture(gl.TEXTURE_2D, texture)
        gl.uniform1i(gl.getUniformLocation(used, STILLS[i]), i)
      })
      gl.uniform1f(gl.getUniformLocation(used, 'uTime'), time)
      gl.uniform1f(gl.getUniformLocation(used, 'uMid'), mid)
      gl.uniform1f(gl.getUniformLocation(used, 'uWhite'), white)
      gl.uniform3fv(gl.getUniformLocation(used, 'uColour'), colour ? rgbOf(colour) : [-1, -1, -1])
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      const context = to.getContext('2d')!
      context.clearRect(0, 0, width, height)
      context.drawImage(canvas, 0, canvas.height - height, width, height, 0, 0, width, height)
    },
  }
}

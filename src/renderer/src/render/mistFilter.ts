import { defaultFilterVert, Filter, GlProgram, RenderTexture, UniformGroup, type Renderer } from 'pixi.js'
import { fullTargetPass } from './distanceField'
import { noiseGlsl } from './noise'

/** Screen pixels to a texel of the mist, each way: it is too soft to show the difference, and its noise is what costs. */
const COARSE = 4

// Animated dark mist, opaque. Without the version line Pixi compiles it as GLSL ES 1.00, which has no uint.
const mistFragment = /* glsl */ `#version 300 es
out vec4 finalColor;

uniform float uTime;
uniform float uNoiseScale;

${noiseGlsl}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(17.0, 9.0);
    a *= 0.5;
  }
  return v;
}

void main() {
  // Screen-space noise.
  vec2 pos = gl_FragCoord.xy * ${COARSE}.0 / uNoiseScale;
  float t = uTime * 0.04;
  vec2 q = vec2(fbm(pos + vec2(t, -t * 0.6)), fbm(pos + vec2(-t * 0.8, t * 0.3) + 5.2));
  float n = fbm(pos + 2.5 * q + vec2(t * 0.5, t * 0.2));
  vec3 deep = vec3(0.015, 0.016, 0.028);
  vec3 wisp = vec3(0.20, 0.21, 0.26);
  finalColor = vec4(mix(deep, wisp, smoothstep(0.25, 0.95, n)), 1.0);
}
`

// The input's alpha says where Fog is (1 = fully covered); the output is opaque there, so nothing underneath ever shows
// through to players. Don't redeclare the vertex stage's uniforms here: a precision mismatch fails linking.
const fragment = /* glsl */ `#version 300 es
in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform sampler2D uMist;

void main() {
  float cover = texture(uTexture, vTextureCoord).a;
  vec3 mist = texture(uMist, gl_FragCoord.xy / (vec2(textureSize(uMist, 0)) * ${COARSE}.0)).rgb;
  finalColor = vec4(mist * cover, cover);
}
`

export class MistFilter extends Filter {
  private readonly mist: RenderTexture
  private readonly uniforms: UniformGroup
  private readonly scene: ReturnType<typeof fullTargetPass>['scene']

  constructor() {
    const mist = RenderTexture.create({ dynamic: true })
    const uniforms = new UniformGroup({ uTime: { value: 0, type: 'f32' }, uNoiseScale: { value: 180, type: 'f32' } })
    super({
      // Pixel for pixel, also on a screen with more than one to a CSS pixel, so the Fog does not bleed out when enlarged.
      resolution: 'inherit',
      // The Fog goes on past the Map edge for up to this many pixels (`FogEdgeShader.setClips`), of which Pixi does not know.
      padding: 2,
      // At Pixi's default, mediump, GPUs that honour it (16-bit floats) cannot tell pixels next to each other apart.
      glProgram: GlProgram.from({ vertex: defaultFilterVert, fragment, name: 'mist-filter', preferredFragmentPrecision: 'highp' }),
      resources: { uMist: mist.source },
    })
    this.mist = mist
    this.uniforms = uniforms
    // `fullTargetPass` compiles at full precision too, or the noise loses its fraction and the mist breaks into flat, axis-aligned
    // blocks. WebGL2 guarantees highp in fragment shaders.
    this.scene = fullTargetPass(mistFragment, 'mist', { mistUniforms: uniforms }).scene
  }

  /** Draws the mist as it is at a time, over the whole screen; call it before each frame that shows it. */
  draw(renderer: Renderer, seconds: number) {
    const { width, height, resolution } = renderer
    this.uniforms.uniforms.uTime = seconds
    this.mist.resize(Math.ceil((width * resolution) / COARSE), Math.ceil((height * resolution) / COARSE))
    renderer.render({ container: this.scene, target: this.mist, clear: true })
  }
}

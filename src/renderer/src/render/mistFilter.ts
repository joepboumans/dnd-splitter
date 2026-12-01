import { defaultFilterVert, Filter, GlProgram, UniformGroup } from 'pixi.js'

// Animated dark mist. The input's alpha says where Fog is (1 = fully covered); the output is opaque there,
// so nothing underneath ever shows through to players. Without the version line Pixi compiles it as GLSL ES 1.00, which
// has no uint.
const fragment = /* glsl */ `#version 300 es
in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform float uTime;
uniform float uNoiseScale;

precision highp int;

// Integer, so neighbouring cells get the same value for the corner they share; a float hash can round differently per
// cell and show seams. Via ivec2, as a negative float has no defined uint value.
float hash(vec2 corner) {
  uvec2 q = uvec2(ivec2(corner)) * uvec2(1597334677u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334677u;
  n ^= n >> 15;
  n *= 2246822519u;
  n ^= n >> 13;
  return float(n >> 8) / 16777216.0;
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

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
  float cover = texture(uTexture, vTextureCoord).a;
  // Screen-space noise. Don't redeclare the vertex stage's uniforms here: a precision mismatch fails linking.
  vec2 pos = gl_FragCoord.xy / uNoiseScale;
  float t = uTime * 0.04;
  vec2 q = vec2(fbm(pos + vec2(t, -t * 0.6)), fbm(pos + vec2(-t * 0.8, t * 0.3) + 5.2));
  float n = fbm(pos + 2.5 * q + vec2(t * 0.5, t * 0.2));
  vec3 deep = vec3(0.015, 0.016, 0.028);
  vec3 wisp = vec3(0.20, 0.21, 0.26);
  vec3 colour = mix(deep, wisp, smoothstep(0.25, 0.95, n));
  finalColor = vec4(colour * cover, cover);
}
`

export class MistFilter extends Filter {
  constructor() {
    super({
      // Full precision: Pixi compiles filters at mediump by default, and on GPUs that honour it (16-bit floats) the
      // noise loses its fraction, so the mist breaks into flat, axis-aligned blocks.
      // WebGL2 guarantees highp in fragment shaders.
      glProgram: GlProgram.from({ vertex: defaultFilterVert, fragment, name: 'mist-filter', preferredFragmentPrecision: 'highp' }),
      resources: {
        mistUniforms: new UniformGroup({
          uTime: { value: 0, type: 'f32' },
          uNoiseScale: { value: 180, type: 'f32' },
        }),
      },
    })
  }

  set time(seconds: number) {
    this.resources.mistUniforms.uniforms.uTime = seconds
  }
}

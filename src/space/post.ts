// The post layer: what happens to the scene's picture between drawing it and showing it.
//
// The scene is drawn in high dynamic range, into an RGBA16F picture: linear light as bright as it comes, not tone
// mapped, with the ray's distance in alpha (contents.ts, sceneOut). Where the machine can't draw into floats
// (no EXT_color_buffer_float), it's RGBA8 instead, and the scene tone maps itself, since 8 bits can't hold the light.
//
// Bloom (float pictures only): the light over a soft threshold is copied down a chain of BLOOM_LEVELS pictures, each
// half the size of the one before (13 taps a copy), then back up (a 3×3 tent), each level added into the one above.
//
// The composite pass draws the screen, in this order: the picture stretched up, plus the bloom; exposure; the AgX
// tone map; the grade (contrast, saturation, tints for shadows and highlights); chromatic aberration; vignette;
// grain and dither. An RGBA8 picture arrives tone mapped, so it has no bloom, exposure or AgX.
//
// The scene is drawn at the size the automatic sharpness allows, then stretched to the screen's own pixels through a
// Catmull-Rom filter. That keeps edges crisp where the browser's own stretch (bilinear) would blur them into blocks;
// it's the usual cheap answer to a picture too costly to draw at full size. Catmull-Rom from five bilinear taps: the
// four corner taps of the full 4×4 weigh so little they're left out. Each tap of linear light is squeezed into 0–1
// (c / (1 + c)) before it's weighed, and unsqueezed after, so a very bright texel doesn't ring or bleed through.

// the soft roll-off and the screen's gamma: the scene's own tone map, for an 8-bit picture
export const TONE_GLSL = `
vec3 toneOf(vec3 c) {
  c = max(c, 0.); // the hue shift can take a channel a little below nought
  return pow(c / (1. + c), vec3(1. / 2.2));
}
`

export const BLOOM_LEVELS = 5

// the chain's sizes, each half the one before, from half the picture's
export function bloomSizes(width: number, height: number) {
  return Array.from({ length: BLOOM_LEVELS }, (_, i) => ({
    width: Math.max(1, width >> (i + 1)),
    height: Math.max(1, height >> (i + 1)),
  }))
}

// a tint: the colour at this hue round the wheel, less its own brightness, so it colours without lifting
export function tintOf(hue: number, amount: number): [number, number, number] {
  const c = [0, 1 / 3, 2 / 3].map((o) => Math.cos(2 * Math.PI * (hue - o)))
  const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  return [(c[0] - l) * amount, (c[1] - l) * amount, (c[2] - l) * amount]
}

const head = `#version 300 es
precision highp float;
precision highp int;
`

// one step down the chain: 13 taps of uImage, as five overlapping 2×2 boxes. The first step (uFirst) also keeps only
// the light over the threshold, and weighs each box down by its brightness, so a lone bright speck doesn't flicker.
export const BLOOM_DOWN = `${head}
uniform sampler2D uImage;
uniform vec2 uTo;        // the size drawn into
uniform float uFirst;    // 1: the first step, from the scene's picture
uniform float uThreshold;
out vec4 outColour;
vec3 tap(vec2 uv, vec2 by) { return clamp(texture(uImage, uv + by / vec2(textureSize(uImage, 0))).rgb, 0., 64.); }
vec4 box(vec3 a, vec3 b, vec3 c, vec3 d, float weight) {
  vec3 m = (a + b + c + d) * .25;
  weight /= 1. + uFirst * max(m.r, max(m.g, m.b));
  return vec4(m * weight, weight);
}
void main() {
  vec2 uv = gl_FragCoord.xy / uTo;
  vec3 a = tap(uv, vec2(-2, 2)), b = tap(uv, vec2(0, 2)), c = tap(uv, vec2(2, 2));
  vec3 d = tap(uv, vec2(-2, 0)), e = tap(uv, vec2(0, 0)), f = tap(uv, vec2(2, 0));
  vec3 g = tap(uv, vec2(-2, -2)), h = tap(uv, vec2(0, -2)), i = tap(uv, vec2(2, -2));
  vec3 j = tap(uv, vec2(-1, 1)), k = tap(uv, vec2(1, 1)), l = tap(uv, vec2(-1, -1)), m = tap(uv, vec2(1, -1));
  vec4 sum = box(j, k, l, m, .5) + box(a, b, d, e, .125) + box(b, c, e, f, .125)
           + box(d, e, g, h, .125) + box(e, f, h, i, .125);
  vec3 col = sum.rgb / sum.a;
  if (uFirst > .5) {
    // a soft threshold: nothing below it less the knee, all of the excess above it plus the knee, a curve between
    float bright = max(col.r, max(col.g, col.b));
    float knee = .5 * uThreshold + 1e-4;
    float soft = clamp(bright - uThreshold + knee, 0., 2. * knee);
    col *= max(soft * soft / (4. * knee), bright - uThreshold) / max(bright, 1e-4);
  }
  outColour = vec4(col, 1);
}
`

// one step up: a 3×3 tent of the smaller level, added (by blending) into the larger
export const BLOOM_UP = `${head}
uniform sampler2D uImage;
uniform vec2 uTo;
out vec4 outColour;
vec3 tap(vec2 uv, vec2 by) { return texture(uImage, uv + by / vec2(textureSize(uImage, 0))).rgb; }
void main() {
  vec2 uv = gl_FragCoord.xy / uTo;
  vec3 c = tap(uv, vec2(0)) * 4.
         + (tap(uv, vec2(-1, 0)) + tap(uv, vec2(1, 0)) + tap(uv, vec2(0, -1)) + tap(uv, vec2(0, 1))) * 2.
         + tap(uv, vec2(-1, -1)) + tap(uv, vec2(1, -1)) + tap(uv, vec2(-1, 1)) + tap(uv, vec2(1, 1));
  outColour = vec4(c / 16., 1);
}
`

// AgX (Troy Sobotka's), in Benjamin Wrensch's small form: linear sRGB in, the screen's own values out
const AGX_GLSL = `
vec3 agx(vec3 c) {
  const mat3 inset = mat3(.842479062253094, .0423282422610123, .0423756549057051,
                          .0784335999999992, .878468636469772, .0784336,
                          .0792237451477643, .0791661274605434, .879142973793104);
  const mat3 outset = mat3(1.19687900512017, -.0528968517574562, -.0529716355144438,
                           -.0980208811401368, 1.15190312639708, -.0980434501171241,
                           -.0990297440797205, -.0989611768448433, 1.15107367264116);
  const float lo = -12.47393, hi = 4.026069; // the stops it covers
  c = inset * max(c, 0.);
  c = (clamp(log2(max(c, 1e-10)), lo, hi) - lo) / (hi - lo);
  vec3 c2 = c * c, c4 = c2 * c2;
  c = 15.5 * c4 * c2 - 40.14 * c4 * c + 31.96 * c4 - 6.868 * c2 * c + .4298 * c2 + .1191 * c - .00232;
  return clamp(outset * c, 0., 1.);
}
`

// hdr: the picture holds linear light, to be bloomed and tone mapped here; else it arrives tone mapped
export const postFragment = (hdr: boolean) => `${head}#define HDR ${hdr ? 1 : 0}
uniform sampler2D uImage;
uniform vec2 uFrom; // the drawn picture's size
uniform vec2 uTo;   // the screen's
#if HDR
uniform sampler2D uBloom;
uniform float uStrength, uExposure;
${hdr ? AGX_GLSL : ''}
#endif
uniform float uContrast, uSaturation, uAberration, uVignette, uGrain;
uniform vec3 uShadow, uHighlight; // the tints (tintOf)
uniform uint uFrame;
out vec4 outColour;
vec3 tap(vec2 uv) {
  vec3 c = max(texture(uImage, uv).rgb, 0.);
#if HDR
  c /= 1. + c;
#endif
  return c;
}
// the picture stretched to the screen's pixel px
vec3 upscaled(vec2 px) {
  vec2 at = px / uTo * uFrom;
  vec2 c1 = floor(at - .5) + .5, f = at - c1;
  vec2 w0 = f * (-.5 + f * (1. - .5 * f));
  vec2 w1 = 1. + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (.5 + f * (2. - 1.5 * f));
  vec2 w3 = f * f * (-.5 + .5 * f);
  vec2 w12 = w1 + w2;
  vec2 c0 = (c1 - 1.) / uFrom, c3 = (c1 + 2.) / uFrom, c12 = (c1 + w2 / w12) / uFrom;
  vec3 c = tap(vec2(c12.x, c0.y)) * (w12.x * w0.y)
         + tap(vec2(c0.x, c12.y)) * (w0.x * w12.y)
         + tap(c12) * (w12.x * w12.y)
         + tap(vec2(c3.x, c12.y)) * (w3.x * w12.y)
         + tap(vec2(c12.x, c3.y)) * (w12.x * w3.y);
  float w = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  c = max(c / w, 0.);
#if HDR
  c = min(c, .999);
  c /= 1. - c;
#endif
  return c;
}
float lumaOf(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
// the colour at px: upscale and bloom, exposure, tone map, grade
vec3 graded(vec2 px) {
  vec3 c = upscaled(px);
#if HDR
  c += uStrength * texture(uBloom, px / uTo).rgb;
  c = agx(c * uExposure);
#endif
  c = clamp((c - .5) * uContrast + .5, 0., 1.);
  c = mix(vec3(lumaOf(c)), c, uSaturation);
  float l = clamp(lumaOf(c), 0., 1.);
  return clamp(c + uShadow * (1. - l) * (1. - l) + uHighlight * l * l, 0., 1.);
}
// an even random number, 0 to 1, for this pixel, this frame
float random(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z;
  return float(v.x >> 8u) / 16777216.;
}
void main() {
  vec2 px = gl_FragCoord.xy;
  vec2 d = (px - .5 * uTo) / (.5 * length(uTo)); // from the centre: 1 at a corner
  float r = length(d);
  vec3 c = graded(px);
  // chromatic aberration: red is taken from further in and blue from further out, more towards the corners
  if (uAberration > 0.) {
    vec2 by = d * r * r * uAberration * .5 * length(uTo);
    c.r = graded(px - by).r;
    c.b = graded(px + by).b;
  }
  c *= 1. - uVignette * smoothstep(.3, 1.1, r);
  // grain (less in the highlights), then a step of dither against banding; both triangular, both new each frame
  uvec3 seed = uvec3(px, uFrame);
  float grain = random(seed) + random(seed + 17u) - 1.;
  float dither = random(seed + 31u) + random(seed + 47u) - 1.;
  c += grain * uGrain * (1. - .7 * lumaOf(c)) + dither / 255.;
  outColour = vec4(c, 1);
}
`

// the knobs the post layer reads (knobs.ts)
export const POST_KNOBS = [
  'exposure',
  'bloom',
  'bloomThreshold',
  'contrast',
  'saturation',
  'shadowHue',
  'shadowTint',
  'highlightHue',
  'highlightTint',
  'aberration',
  'vignette',
  'grain',
] as const
export type Look = Record<(typeof POST_KNOBS)[number], number>

type Program = { program: WebGLProgram; u: (name: string) => WebGLUniformLocation | null }
const FRAMES = 4096 // the grain's frame count wraps here, so it can run for months

// the passes, on a context. link builds a program from a fragment shader and the full-screen triangle's vertex one.
export function postLayer(gl: WebGL2RenderingContext, link: (fragment: string) => Program, hdr: boolean) {
  const composite = link(postFragment(hdr))
  const down = hdr ? link(BLOOM_DOWN) : null
  const up = hdr ? link(BLOOM_UP) : null
  const chain = hdr
    ? Array.from({ length: BLOOM_LEVELS }, () => ({
        texture: gl.createTexture(),
        frame: gl.createFramebuffer(),
        width: 0,
        height: 0,
      }))
    : []
  let frame = 0

  function sizeChain(width: number, height: number) {
    bloomSizes(width, height).forEach((size, i) => {
      const level = chain[i]
      if (level.width === size.width && level.height === size.height) return
      Object.assign(level, size)
      gl.bindTexture(gl.TEXTURE_2D, level.texture)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, size.width, size.height, 0, gl.RGBA, gl.HALF_FLOAT, null)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      gl.bindFramebuffer(gl.FRAMEBUFFER, level.frame)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, level.texture, 0)
    })
  }

  // one full-screen step: from's texture, through the program in use, into level
  function step(p: Program, from: WebGLTexture, level: (typeof chain)[number]) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, level.frame)
    gl.viewport(0, 0, level.width, level.height)
    gl.bindTexture(gl.TEXTURE_2D, from)
    gl.uniform2f(p.u('uTo'), level.width, level.height)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  function bloom(picture: WebGLTexture, threshold: number) {
    gl.useProgram(down!.program)
    gl.uniform1i(down!.u('uImage'), 0)
    gl.uniform1f(down!.u('uThreshold'), threshold)
    chain.forEach((level, i) => {
      gl.uniform1f(down!.u('uFirst'), i === 0 ? 1 : 0)
      step(down!, i === 0 ? picture : chain[i - 1].texture, level)
    })
    gl.useProgram(up!.program)
    gl.uniform1i(up!.u('uImage'), 0)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    for (let i = chain.length - 1; i > 0; i--) step(up!, chain[i].texture, chain[i - 1])
    gl.disable(gl.BLEND)
  }

  // the picture (width × height), with its look, onto the screen
  return function draw(
    picture: { texture: WebGLTexture; width: number; height: number },
    screen: { width: number; height: number },
    look: Look,
  ) {
    const blooming = hdr && look.bloom > 0
    gl.activeTexture(gl.TEXTURE0)
    if (blooming && picture.width > 0) {
      sizeChain(picture.width, picture.height)
      bloom(picture.texture, look.bloomThreshold)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, screen.width, screen.height)
    const { program, u } = composite
    gl.useProgram(program)
    gl.bindTexture(gl.TEXTURE_2D, picture.texture)
    gl.uniform1i(u('uImage'), 0)
    gl.uniform2f(u('uFrom'), picture.width, picture.height)
    gl.uniform2f(u('uTo'), screen.width, screen.height)
    if (hdr) {
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, chain[0].texture)
      gl.activeTexture(gl.TEXTURE0)
      gl.uniform1i(u('uBloom'), 1)
      // the chain's top holds every level's light added together
      gl.uniform1f(u('uStrength'), blooming ? look.bloom / BLOOM_LEVELS : 0)
      gl.uniform1f(u('uExposure'), look.exposure)
    }
    gl.uniform1f(u('uContrast'), look.contrast)
    gl.uniform1f(u('uSaturation'), look.saturation)
    gl.uniform3fv(u('uShadow'), tintOf(look.shadowHue, look.shadowTint))
    gl.uniform3fv(u('uHighlight'), tintOf(look.highlightHue, look.highlightTint))
    gl.uniform1f(u('uAberration'), look.aberration)
    gl.uniform1f(u('uVignette'), look.vignette)
    gl.uniform1f(u('uGrain'), look.grain)
    frame = (frame + 1) % FRAMES
    gl.uniform1ui(u('uFrame'), frame)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
}

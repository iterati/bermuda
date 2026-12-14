// The post pass: what happens to the scene's picture between drawing it and showing it.
//
// The scene is drawn in high dynamic range, into an RGBA16F picture: linear light as bright as it comes, not tone
// mapped, with the ray's distance in alpha (contents.ts, sceneOut). Where the machine can't draw into floats
// (no EXT_color_buffer_float), it's RGBA8 instead, and the scene tone maps itself, since 8 bits can't hold the light.
//
// The pass draws at fewer pixels than the screen has and fills in the rest: the scene is drawn at the size the
// automatic sharpness allows, then stretched to the screen's own pixels through a Catmull-Rom filter. That keeps
// edges crisp where the browser's own stretch (bilinear) would blur them into blocks; it's the usual cheap answer
// to a picture too costly to draw at full size. Catmull-Rom from five bilinear taps: the four corner taps of the
// full 4×4 weigh so little they're left out. Each tap is tone mapped before it's weighed, so a very bright texel
// doesn't ring or bleed through the filter.

// the soft roll-off and the screen's gamma: the one tone map, wherever it happens
export const TONE_GLSL = `
vec3 toneOf(vec3 c) {
  c = max(c, 0.); // the hue shift can take a channel a little below nought
  return pow(c / (1. + c), vec3(1. / 2.2));
}
`

// hdr: the picture holds linear light, to be tone mapped here; else it arrives tone mapped
export const postFragment = (hdr: boolean) => `#version 300 es
precision highp float;
#define HDR ${hdr ? 1 : 0}
uniform sampler2D uImage;
uniform vec2 uFrom; // the drawn picture's size
uniform vec2 uTo;   // the screen's
out vec4 outColour;
${TONE_GLSL}
vec3 tap(vec2 uv) {
  vec3 c = texture(uImage, uv).rgb;
#if HDR
  c = toneOf(c);
#endif
  return c;
}
void main() {
  vec2 at = gl_FragCoord.xy / uTo * uFrom;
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
  outColour = vec4(max(c / w, 0.), 1);
}
`

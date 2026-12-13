// Drawing at fewer pixels than the screen has, and filling in the rest: the scene is drawn into a texture at the
// size the automatic sharpness allows, then stretched to the screen's own pixels through a Catmull-Rom filter.
// That keeps edges crisp where the browser's own stretch (bilinear) would blur them into blocks; it's the usual
// cheap answer to a picture too costly to draw at full size. Catmull-Rom from five bilinear taps: the four corner
// taps of the full 4×4 weigh so little they're left out.
export const UPSCALE_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uImage;
uniform vec2 uFrom; // the drawn picture's size
uniform vec2 uTo;   // the screen's
out vec4 outColour;
void main() {
  vec2 at = gl_FragCoord.xy / uTo * uFrom;
  vec2 c1 = floor(at - .5) + .5, f = at - c1;
  vec2 w0 = f * (-.5 + f * (1. - .5 * f));
  vec2 w1 = 1. + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (.5 + f * (2. - 1.5 * f));
  vec2 w3 = f * f * (-.5 + .5 * f);
  vec2 w12 = w1 + w2;
  vec2 c0 = (c1 - 1.) / uFrom, c3 = (c1 + 2.) / uFrom, c12 = (c1 + w2 / w12) / uFrom;
  vec3 c = texture(uImage, vec2(c12.x, c0.y)).rgb * (w12.x * w0.y)
         + texture(uImage, vec2(c0.x, c12.y)).rgb * (w0.x * w12.y)
         + texture(uImage, c12).rgb * (w12.x * w12.y)
         + texture(uImage, vec2(c3.x, c12.y)).rgb * (w3.x * w12.y)
         + texture(uImage, vec2(c12.x, c3.y)).rgb * (w12.x * w3.y);
  float w = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  outColour = vec4(max(c / w, 0.), 1);
}
`

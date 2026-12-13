import { CONTENTS_GLSL, REACH } from './contents'

// The picture in a curved space: a ray from the eye for every pixel, marched along a great circle (on the sphere)
// or a hyperbolic line. Whenever the ray leaves the room through a face, that face's glue (curved.ts) carries its
// point and direction back in through the partner face, and the march carries on. So the march never leaves the
// room, and every copy of the room holds the same things, turned or mirrored as the gluing turns them.
//
// The room's things (contents.ts) are small and drawn in the room's own map near O, where it's
// nearly flat. The room's edges are true lines of the space, measured exactly.
//
// What keeps it quick:
//   - each step measures the point against the faces once, and everything else comes from those numbers: which
//     face it has crossed, and how far it is from the nearest edge (curved.ts, toEdge)
//   - where the ray will leave the room is worked out exactly, so an empty room takes a step or two, even for a
//     ray that runs along a wall
//   - the things are only measured when the ray is near them
//   - rays stop at uFar. On the sphere a ray comes back to the eye after 2π and repeats itself, so 2π is the most:
//     up to π it meets every room once, and from π to 2π it meets them all again, from the far side
export const MAX_FACES = 12

export const CURVED_FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform mat4 uCam;        // columns: right, up, forward, place
uniform float uTime;
uniform float uK;         // +1 spherical, −1 hyperbolic
uniform float uSize;      // how big the room's things are
uniform float uEdges;     // 0 hides the room's edges
uniform float uFog;       // how fast far rooms fade
uniform float uFar;       // how far a ray goes
uniform int uFaces;
uniform vec4 uNormal[${MAX_FACES}];
uniform mat4 uGlue[${MAX_FACES}];
uniform float uPairCos[${MAX_FACES * MAX_FACES}]; // form of two faces' normals where they share an edge, else 2
out vec4 outColour;
${CONTENTS_GLSL}
#define STEPS 200
#define PI 3.14159265

float form(vec4 a, vec4 b) { return dot(a.xyz, b.xyz) + uK * a.w * b.w; }
float Cos(float t) { return uK > 0. ? cos(t) : cosh(t); }
float Sin(float t) { return uK > 0. ? sin(t) : sinh(t); }
float arcSin(float s) { return uK > 0. ? asin(clamp(s, -1., 1.)) : asinh(s); }
// how far p is from O
float fromO(vec4 p) { return uK > 0. ? acos(clamp(p.w, -1., 1.)) : acosh(max(p.w, 1.)); }

// the point's place in the room's own map: the direction from O and the true distance
vec3 mapOf(vec4 p) {
  float s = length(p.xyz);
  float d = uK > 0. ? atan(s, p.w) : asinh(s);
  return s > 1e-7 ? p.xyz * (d / s) : p.xyz;
}

// the room's things (contents.ts), in room units: the flat room's size, scaled down to this room
vec2 thingsOf(vec3 q) {
  vec2 h = contentsOf(q / uSize);
  return vec2(h.x * uSize * .85, h.y); // .85: the map is only nearly flat
}
#define REACH ${REACH.toFixed(2)} // every thing lies within this many uSizes of O
vec3 normalOf(vec3 q) {
  vec2 e = vec2(.0008 * uSize, 0);
  return normalize(vec3(
    thingsOf(q + e.xyy).x - thingsOf(q - e.xyy).x,
    thingsOf(q + e.yxy).x - thingsOf(q - e.yxy).x,
    thingsOf(q + e.yyx).x - thingsOf(q - e.yyx).x));
}
vec3 colourOf(float id, float walls) {
  vec3 shift = .5 + .5 * cos(walls * .55 + vec3(0, 2.1, 4.2)); // each room further away a little further round
  if (abs(id - 4.) < .5) return mix(vec3(.35, .8, 1.), shift, .45); // the edges
  return paintOf(id);
}

// the light a surface sends back towards the eye, in the room's frame
vec3 litOf(vec3 base, float id, vec3 n, vec3 v) {
  vec3 light = normalize(vec3(.5, .8, -.35));
  float diffuse = max(dot(n, light), 0.);
  float spec = pow(max(dot(reflect(v, n), light), 0.), 32.);
  float rim = pow(1. - max(dot(n, -v), 0.), 3.);
  vec3 c = base * (.18 + .8 * diffuse) + spec * .6 + rim * base * .5;
  return mix(c, shining(base, n, v), shineOf(id));
}

void main() {
  vec2 uv = (gl_FragCoord.xy * 2. - uRes) / uRes.y;
  vec4 p = uCam[3];
  vec4 d = uCam[0] * uv.x + uCam[1] * uv.y + uCam[2] * 1.6;
  d /= sqrt(form(d, d));
  vec3 fog = vec3(.015, .02, .04);
  vec3 glow = vec3(0);
  // what the ray has gathered so far, and how much light from further on still gets through
  vec3 sum = vec3(0);
  float clear = 1.;
  bool inside = false; // passing through a thing it has already counted
  float t = 0., walls = 0.;
  float far = uFar;
  float pixel = 1.25 / uRes.y; // a pixel's width, as an angle
  float thin = .018 * uSize;   // the edges' radius
  for (int i = 0; i < STEPS; i++) {
    // Where the point is against each face: out through one, back in through its partner. Keep the three nearest
    // faces, and where the ray will leave the room, worked out exactly from where it meets each face's plane.
    float f1, f2, f3, ratio;
    int i1, i2;
    for (int n = 0; n < 4; n++) {
      int worst = -1;
      float least = 0.;
      f1 = f2 = f3 = 1e5;
      i1 = i2 = 0;
      ratio = 1e5;
      for (int f = 0; f < ${MAX_FACES}; f++) {
        if (f >= uFaces) break;
        float a = form(p, uNormal[f]);
        if (a < least) { least = a; worst = f; }
        if (a < f1) { f3 = f2; f2 = f1; i2 = i1; f1 = a; i1 = f; }
        else if (a < f2) { f3 = f2; f2 = a; i2 = f; }
        else if (a < f3) f3 = a;
        // b > 0: heading out through this face, which it meets at tan t (or tanh t) = a / b
        float b = -form(d, uNormal[f]);
        if (b > 0.) ratio = min(ratio, max(a, 0.) / b);
      }
      if (worst < 0) break;
      p = uGlue[worst] * p;
      d = uGlue[worst] * d;
      walls += 1.;
    }
    float exit = uK > 0. ? atan(ratio) : ratio < 1. ? atanh(ratio) : 1e5;
    // The nearest edge. The edge between the two nearest faces is measured exactly. Any other edge lies on a face
    // no nearer than the third, so it's at least that far away.
    float line = 1e5;
    if (uEdges > 0.) {
      float sine = f3;
      float c = uPairCos[i1 * ${MAX_FACES} + i2];
      if (c < 1.5) {
        float b = (f2 - c * f1) * inversesqrt(1. - c * c);
        sine = min(sine, sqrt(f1 * f1 + b * b));
      }
      line = arcSin(sine);
    }
    // the things, as they were when the light now arriving left them; only measured up close
    // how wide a pixel's ray has spread by t: once a far edge is thinner than that, draw it a pixel wide and
    // faint in proportion, instead of hitting and missing it from pixel to pixel
    float foot = pixel * abs(Sin(t));
    gFoot = foot / uSize;
    float r = fromO(p);
    vec2 h = vec2(r - REACH * uSize, 0.);
    if (r <= (REACH + .05) * uSize) {
      atTime(uTime - uLag * t / uSize);
      h = thingsOf(mapOf(p));
    }

    float fade = exp(-t * uFog);
    if (uK > 0.) fade *= smoothstep(far, .7 * far, t);
    float thick = max(thin, foot);
    if (line < thick) {
      sum += clear * mix(fog, colourOf(4., walls) * 1.4, fade * thin / thick);
      clear = 0.;
      break;
    }
    float hit = max(.0006 * uSize, min(foot * .5, .3 * uSize));
    // id 0 is no thing, only how far it's safe to step
    bool near = h.x < hit && h.y > .5;
    if (inside && !near) inside = false;
    float by;
    if (inside) {
      // through a thing: inside the gel, it glows and dims what's behind, crossed in strides; near a thing
      // thinner than a pixel, just get past it
      by = max(abs(h.x), hit * .5);
      if (h.x < 0.) {
        by = max(by, .04 * uSize);
        float k = 1. - exp(-gelOf(h.y) * by / uSize);
        sum += clear * k * mix(fog, colourOf(h.y, walls) * .7, fade);
        clear *= 1. - k;
        if (clear < .06) break;
      }
    } else if (near) {
      vec3 base = colourOf(h.y, walls);
      // a far thing thinner than a pixel covers only part of it
      float cover = min(1., sizeOf(h.y) * uSize / foot);
      float solid = solidOf(h.y) * cover;
      vec3 lit = base * .6;
      // shade it properly only where it will show; faint far surfaces aren't worth six more measurements
      if (clear * fade > .12) {
        vec3 q = mapOf(p);
        vec3 n = normalOf(q);
        vec3 v = normalize(d.xyz - p.xyz * (d.w / p.w)); // the ray's heading, in the room's map
        lit = litOf(base, h.y, n, v);
        // a gel's surface stops more of the light at a glancing angle
        solid = mix(solidOf(h.y), 1., pow(1. - max(dot(n, -v), 0.), 3.) * .6) * cover;
      }
      sum += clear * solid * mix(fog, lit, fade);
      clear *= 1. - solid;
      if (clear < .06) break;
      inside = true;
      by = max(abs(h.x), hit * .5);
    } else
      by = h.x;
    // step no further than the edges, or just out of the room
    by = max(min(min(by, line - thick), exit + .0003 * uSize), .0004 * uSize);
    // the edges' glow, gathered along the way
    if (uEdges > 0. && line < .3 * uSize) // further off, the glow is too faint to see
      glow += clear * colourOf(4., walls) * (.3 / uSize) * min(by, .05 * uSize) * exp(-line / (.042 * uSize)) * fade * min(1., thin / foot);
    float c = Cos(by), s = Sin(by);
    vec4 np = c * p + s * d;
    d = c * d - uK * s * p;
    p = np;
    t += by;
    // stay on the model, against rounding
    p /= sqrt(abs(form(p, p)));
    d -= form(d, p) * uK * p;
    d /= sqrt(form(d, d));
    if (t > far) break;
  }
  vec3 colour = sum + clear * fog + glow;
  colour = colour / (1. + colour);
  colour = pow(colour, vec3(1. / 2.2));
  outColour = vec4(colour, 1);
}
`

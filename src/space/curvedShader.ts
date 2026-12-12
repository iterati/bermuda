// The picture in a curved space: a ray from the eye for every pixel, marched along a great circle (on the sphere)
// or a hyperbolic line. Whenever the ray leaves the room through a face, that face's glue (curved.ts) carries its
// point and direction back in through the partner face, and the march carries on. So the march never leaves the
// room, and every copy of the room holds the same things, turned or mirrored as the gluing turns them.
//
// The room's things (a ring, an arrow, a cube) are small and drawn in the room's own map near O, where it's
// nearly flat. The room's edges are true lines of the space, measured exactly.
//
// What keeps it quick:
//   - each step measures the point against the faces once, and everything else comes from those numbers: which
//     face it has crossed, and how far it is from the nearest edge (curved.ts, toEdge)
//   - where the ray will leave the room is worked out exactly, so an empty room takes a step or two, even for a
//     ray that runs along a wall
//   - the things are only measured when the ray is near them
//   - on the sphere nothing is further than π, and anything past that is a copy seen again, so rays stop there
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
uniform mat3 uRing;       // the ring's spin
uniform mat3 uCube;       // the cube's spin
uniform int uFaces;
uniform vec4 uNormal[${MAX_FACES}];
uniform mat4 uGlue[${MAX_FACES}];
uniform float uPairCos[${MAX_FACES * MAX_FACES}]; // form of two faces' normals where they share an edge, else 2
out vec4 outColour;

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

// the things in the room, as in the flat room, scaled down to fit
float segment(vec3 p, vec3 a, vec3 b) {
  vec3 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0., 1.));
}
float torus(vec3 p, float big, float small) { return length(vec2(length(p.xz) - big, p.y)) - small; }
float box(vec3 p, vec3 b) {
  vec3 q = abs(p) - b;
  return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.);
}
// distance and what was hit: 1 the ring, 2 the arrow, 3 the cube
vec2 thingsOf(vec3 q) {
  q /= uSize;
  vec2 h = vec2(torus(uRing * q, .55, .11), 1.);
  float arrow = min(segment(q, vec3(.25, 0, 0), vec3(.85, 0, 0)) - .05, length(q - vec3(.95, 0, 0)) - .13);
  if (arrow < h.x) h = vec2(arrow, 2.);
  float cube = box(uCube * (q - vec3(0, .45, .85)), vec3(.13)) - .02;
  if (cube < h.x) h = vec2(cube, 3.);
  return vec2(h.x * uSize * .85, h.y); // .85: the map is only nearly flat
}
#define REACH 1.25 // every thing lies within this many uSizes of O
vec3 normalOf(vec3 q) {
  vec2 e = vec2(.0008 * uSize, 0);
  return normalize(vec3(
    thingsOf(q + e.xyy).x - thingsOf(q - e.xyy).x,
    thingsOf(q + e.yxy).x - thingsOf(q - e.yxy).x,
    thingsOf(q + e.yyx).x - thingsOf(q - e.yyx).x));
}
vec3 colourOf(float id, float walls) {
  vec3 shift = .5 + .5 * cos(walls * .55 + vec3(0, 2.1, 4.2)); // each room further away a little further round
  if (id < 1.5) return .55 + .45 * cos(uTime * .2 + vec3(0, 2.1, 4.2));
  if (id < 2.5) return vec3(1., .45, .12);
  if (id < 3.5) return vec3(.2, .9, .45);
  return mix(vec3(.35, .8, 1.), shift, .45);
}

void main() {
  vec2 uv = (gl_FragCoord.xy * 2. - uRes) / uRes.y;
  vec4 p = uCam[3];
  vec4 d = uCam[0] * uv.x + uCam[1] * uv.y + uCam[2] * 1.6;
  d /= sqrt(form(d, d));
  vec3 fog = vec3(.015, .02, .04);
  vec3 glow = vec3(0);
  vec3 colour = fog;
  float t = 0., walls = 0.;
  float far = uK > 0. ? PI : 9.;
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
    // the things, only measured up close
    float r = fromO(p);
    vec2 h = r > (REACH + .05) * uSize ? vec2(r - REACH * uSize, 0.) : thingsOf(mapOf(p));

    float fade = exp(-t * uFog);
    if (uK > 0.) fade *= smoothstep(far, .7 * far, t);
    // how wide a pixel's ray has spread by t: once a far edge is thinner than that, draw it a pixel wide and
    // faint in proportion, instead of hitting and missing it from pixel to pixel
    float foot = pixel * abs(Sin(t));
    float thick = max(thin, foot);
    if (line < thick) {
      colour = mix(fog, colourOf(4., walls) * 1.4, fade * thin / thick);
      break;
    }
    if (h.x < max(.0006 * uSize, min(foot * .5, .3 * uSize))) {
      vec3 q = mapOf(p);
      vec3 base = colourOf(h.y, walls);
      vec3 n = normalOf(q);
      vec3 v = normalize(d.xyz - p.xyz * (d.w / p.w)); // the ray's heading, in the room's map
      vec3 light = normalize(vec3(.5, .8, -.35));
      float diffuse = max(dot(n, light), 0.);
      float spec = pow(max(dot(reflect(v, n), light), 0.), 32.);
      float rim = pow(1. - max(dot(n, -v), 0.), 3.);
      colour = base * (.18 + .8 * diffuse) + spec * .6 + rim * base * .5;
      // like the edges: a far thing thinner than a pixel shows faint in proportion
      colour = mix(fog, colour, fade * min(1., .11 * uSize / foot));
      break;
    }
    // step no further than the things or the edges, or just out of the room
    float by = max(min(min(h.x, line - thick), exit + .0003 * uSize), .0004 * uSize);
    // the edges' glow, gathered along the way
    if (uEdges > 0. && line < .3 * uSize) // further off, the glow is too faint to see
      glow += colourOf(4., walls) * (.3 / uSize) * min(by, .05 * uSize) * exp(-line / (.042 * uSize)) * fade * min(1., thin / foot);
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
  colour += glow;
  colour = colour / (1. + colour);
  colour = pow(colour, vec3(1. / 2.2));
  outColour = vec4(colour, 1);
}
`

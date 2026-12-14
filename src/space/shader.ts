import { CONTENTS_GLSL, REACH } from './contents'
import { MAX_SEGMENTS } from './flat'

export const MAX_FLAT_FACES = 14

// The picture in a flat space: a ray from the eye for every pixel, marched through the copies of the room (flat.ts).
// The ray's point never leaves the room: whenever it crosses a face it comes back in through the opposite one, and
// the march carries on, so every copy holds the same things. Steps stop at the walls, so a step never leaps from
// one copy's things into the next one's. Inside a room the ray is a straight line, so where it leaves is worked out
// once, as it comes in, and so are the room's lines (the neon's pillars, and the edges): met whole, not marched.
export const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform vec3 uPos;
uniform mat3 uView;    // right, up, forward
uniform float uTime;
out vec4 outColour;
${CONTENTS_GLSL}
#define REACH ${REACH.toFixed(2)} // the fractal lies within this of the room's centre
#define PI 3.14159265359
#define STEPS 220
#define FAR 30.

// the geometry contents.ts asks for: in flat space a point is itself, and distances are plain
vec4 liftOf(vec3 q) { return vec4(q, 1.); }
float gapOf(vec4 a, vec4 b) { vec3 d = a.xyz - b.xyz; return dot(d, d); }
float apartOf(float gap) { return sqrt(gap); }
vec4 screwOf(vec3 u, float along, vec3 w) { return vec4(u * along + w, 1.); }
vec2 passOf(vec4 p, vec4 d, vec4 X) {
  vec3 w = X.xyz - p.xyz;
  float s = dot(w, d.xyz);
  return vec2(s, length(w - d.xyz * s));
}
float halfChord(float near, float r) { return sqrt(max(r * r - near * near, 0.)); }
float fadeOf(float t) { return exp(-t * .13); }
float footOf(float t) { return max(1.25 / uRes.y * t, 1e-5); }
vec3 chartOf(vec4 p) { return p.xyz; }
vec4 aheadOf(vec4 p, vec4 d, float s) { return p + d * s; }
vec2 aroundOf(vec4 p, vec3 u) { float a = dot(p.xyz, u); return vec2(a, length(p.xyz - u * a)); }

// The room's faces: each is n·x = d (n outward), and its opposite is face ^ 1. What crosses a face comes back in
// through its opposite, moved by −2d·n and turned by the face's glue (in the turn spaces, the floor and ceiling's).
const int MAX_FACES = ${MAX_FLAT_FACES};
uniform vec4 uFace[MAX_FACES]; // n, d
uniform mat3 uTurn[MAX_FACES]; // the turn a face's glue gives what crosses it
uniform float uTurned;         // 1 when any face's glue turns
uniform int uFaces;

// ---- the room's lines, met whole ----
const int MAX_SEGS = ${MAX_SEGMENTS};
uniform vec4 uSegA[MAX_SEGS]; // where it starts, and its axis (a pillar) or −1 (an edge)
uniform vec4 uSegB[MAX_SEGS]; // its direction, and its length
uniform int uSegs;
#define NEON_FOG K_REACH // the neon fades sooner than the rest: far off, so many lines would only be a tangle
float neonFade(float t) { return exp(-t * NEON_FOG); }
// The pillars as the ray crosses this room from q heading v, len room units, coming in at ray distance t0. For
// each: where the ray comes closest to its line, and how close, exactly (two straight lines). A hit is met (queued,
// contents.ts) at the tube's surface with a soft edge a pixel wide, painted with its pattern; the glow round it is
// summed in closed form over just the stretch of ray inside this room, so it runs on unbroken into the next. A
// pillar ends at the faces, where the next room's carries on.
void meetLines(vec3 q, vec3 v, float len, float t0, inout vec3 sum, inout float clear, inout vec3 glow) {
  if (uScene != NEON) return;
  float T0 = uTime - uLag * t0, F0 = uFlow - uLag * t0 * uFlowRate;
  float R = K_THICK;
  for (int i = 0; i < MAX_SEGS; i++) {
    if (i >= uSegs) break;
    vec4 A = uSegA[i], B = uSegB[i];
    vec3 w = B.xyz, m = q - A.xyz;
    float vw = dot(v, w), mw = dot(m, w);
    vec3 vp = v - w * vw, mp = m - w * mw;
    float a = dot(vp, vp);
    if (a < 1e-8) continue; // running straight down it: it's met as the ray leaves through the face
    float b = dot(mp, vp);
    float sc = -b / a;                                // where the ray comes closest to the line
    float d = sqrt(max(dot(mp, mp) - b * b / a, 0.)); // how close
    float rc = mw + vw * sc;                          // and where along the line
    float tc = t0 + clamp(sc, 0., len);
    float fade = neonFade(tc);
    if (fade < .02) continue;
    float foot = footOf(tc);
    // the glow: g²/(g² + dist²) summed along the ray inside the room, where dist² = d² + a·(s − sc)². Its most,
    // over the whole line, is π·g²/(√a·k); only worked out (and its colour) where that could show
    float g = R + .03, k = sqrt(g * g + d * d), ra = sqrt(a);
    float most = clear * fade * K_GLOW * .3 * 3.1416 * g * g / (ra * k);
    if (most > .004) {
      float sumG = g * g * (atan(ra * (len - sc) / k) + atan(ra * sc / k)) / (ra * k);
      vec3 gc = pillarHue(clamp(rc, 0., B.w) - .5 * B.w, int(A.w), T0);
      glow += clear * fade * K_GLOW * .3 * sumG * shifted(gc, tc);
    }
    // the hit
    if (d >= R + .5 * foot) continue;
    float s = d < R ? sc - sqrt((R * R - d * d) / a) : sc;
    if (s < 0. || s >= len) continue;
    float r = mw + vw * s;
    if (r < 0. || r > B.w) continue;
    float t = t0 + s;
    foot = footOf(t);
    float cover = clamp((R - d) / foot + .5, 0., 1.) * min(1., 2. * R / foot);
    float facing = sqrt(max(1. - d * d / (R * R), 0.));
    vec3 P = m + v * s - w * r; // from the axis out to the surface
    mat2x3 e = acrossOf(w);
    vec3 c = pillarColour(r - .5 * B.w, atan(dot(P, e[1]), dot(P, e[0])), int(A.w), R, foot, T0, F0);
    c = shifted(c, t) * (.6 + .5 * facing);
    meet(t, cover * mix(FOG, c, neonFade(t)), cover, sum, clear);
  }
}

// the room's things (contents.ts)
vec2 roomOf(vec3 q) { return contentsOf(q); }
// the surface's facing, from four measurements at a tetrahedron's corners (each one is the whole shape, so fewer is
// quicker to run and, on Direct3D, much quicker to compile)
vec3 normalOf(vec3 q) {
  vec2 e = vec2(.0015, -.0015);
  return normalize(e.xyy * roomOf(q + e.xyy).x + e.yyx * roomOf(q + e.yyx).x +
                   e.yxy * roomOf(q + e.yxy).x + e.xxx * roomOf(q + e.xxx).x);
}
// how far along v from q the ray leaves the room, measured exactly, so a ray running along a wall leaves it in one
// step instead of creeping beside it until its steps run out
float exitOf(vec3 q, vec3 v) {
  float t = 1e5;
  for (int f = 0; f < uFaces; f++) {
    float speed = dot(uFace[f].xyz, v);
    if (speed > 0.) t = min(t, max(uFace[f].w - dot(uFace[f].xyz, q), 0.) / speed);
  }
  return t;
}
void main() {
  vec2 uv = (gl_FragCoord.xy * 2. - uRes) / uRes.y;
  vec3 v = normalize(uView * vec3(uv, 1.6));
  vec3 q = uPos; // the ray's point, always in the room: brought back in whenever it crosses a face
  vec3 fog = vec3(.015, .02, .04);
  vec3 glow = vec3(0);
  // what the ray has gathered so far, and how much light from further on still gets through
  vec3 sum = vec3(0);
  float clear = 1.;
  float t = 0., walls = 0.;
  float room = -1.;     // walls crossed when the ray came into this room
  float exitT = -1.;    // and the ray distance where it leaves it
  for (int i = 0; i < STEPS; i++) {
    // out through a face: back in through its opposite (only looked for once the ray has reached the way out)
    for (int n = 0; n < 3; n++) {
      if (t < exitT) break;
      int worst = -1;
      float most = 0.;
      for (int f = 0; f < uFaces; f++) {
        float out_ = dot(uFace[f].xyz, q) - uFace[f].w;
        if (out_ > most) { most = out_; worst = f; }
      }
      if (worst < 0) break;
      q -= 2. * uFace[worst].w * uFace[worst].xyz;
      if (uTurned > 0.) {
        q = uTurn[worst] * q;
        v = uTurn[worst] * v;
      }
      walls += 1.;
    }
    // the room the eye is in, left empty: straight on out of it
    if (uHideHere > 0. && walls < .5) {
      float by = exitOf(q, v) + .002;
      q += v * by;
      t += by;
      continue;
    }
    gFoot = 1.25 / uRes.y * t; // a pixel's width there
    gAway = t;
    // what was met whole and is now reached
    reach(t, sum, clear);
    if (clear < .06) break;
    // a new room: meet what's in it whole (meetLines; in neon, meetShapes too)
    if (walls != room) {
      room = walls;
      float len = exitOf(q, v);
      exitT = t + len;
      qN = 0;
      meetLines(q, v, len, t, sum, clear, glow);
      if (uScene == NEON) meetShapes(vec4(q, 1.), vec4(v, 0.), len, t, 1., sum, clear, glow);
    }
    // the fractal, as it was when the light now arriving left it; only measured up close. The sponge is
    // everywhere
    float rq = length(q);
    vec2 h = vec2(uScene == FRACTAL ? rq - REACH : 1e5, 0.);
    if ((uScene == FRACTAL && rq <= REACH + .05) || uScene == SPONGE) {
      atTime(uTime - uLag * t);
      h = contentsOf(q);
    }
    // neon: everything in it was met whole as the ray came in; stop once it has faded
    if (uScene == NEON && clear * neonFade(t) < .02) break;
    float far = exp(-t * (uScene == SPONGE ? K_SPONGE_FOG : K_FRACTAL_FOG));
    // too faint to show from here on: stop, rather than march on through copy after copy
    if (uScene != NEON && clear * far < .03) break;
    float hit = max(.003, .0008 * (1. + t));
    // id 0 is no thing, only how far it's safe to step
    if (h.x < hit && h.y > .5) {
      // the fractal's surface: solid, so the ray ends here
      vec3 base = tinted(h.y);
      vec3 colour = base * .6;
      // shade it properly only where it will show; faint far surfaces aren't worth six more measurements
      if (clear * far > .12) {
        vec3 n = normalOf(q);
        vec3 light = normalize(vec3(.5, .8, -.35));
        float diffuse = max(dot(n, light), 0.);
        float spec = pow(max(dot(reflect(v, n), light), 0.), 32.);
        float rim = pow(1. - max(dot(n, -v), 0.), 3.);
        colour = base * (.18 + .8 * diffuse) + spec * .6 + rim * base * .5;
        // inside the sponge: a lamp at the eye as well, and darker in the corners, so the tunnels read as
        // tunnels going on in, level after level
#if SCENE == SPONGE
        {
          float lamp = max(dot(n, -v), 0.);
          float a1 = spongeOf(q + n * .1).x;
          float ao = clamp(.3 + 7. * a1, .15, 1.);
          float near = 1.6 / (1. + .35 * t * t); // the lamp fades with distance: near bright, far dim
          colour = (base * (.05 + .3 * diffuse + lamp * near) + spec * .3 * near) * ao;
        }
#endif
      }
      reach(t, sum, clear);
      sum += clear * mix(fog, colour, far);
      clear = 0.;
      break;
    }
    float by = h.x;
    by = max(min(by, exitT - t + .002), .001);
    if (qN > 0) by = min(by, max(qT[0] - t, 0.) + .0005); // stop where the next thing met whole is
    q += v * by;
    t += by;
    if (t > FAR) break;
  }
  reach(1e9, sum, clear);
  vec3 colour = sum + clear * fog + glow;
  colour = colour / (1. + colour);        // soft roll-off
  colour = pow(colour, vec3(1. / 2.2));
  outColour = vec4(colour, 1);
}
`

export const VERTEX =
  '#version 300 es\nvoid main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0, 1); }'

import { CONTENTS_GLSL, REACH } from './contents'
import { MAX_SEGMENTS } from './flat'

// The picture in a curved space: a ray from the eye for every pixel, marched along a great circle (on the sphere)
// or a hyperbolic line. Whenever the ray leaves the room through a face, that face's glue (curved.ts) carries its
// point and direction back in through the partner face, and the march carries on. So the march never leaves the
// room, and every copy of the room holds the same things, turned or mirrored as the gluing turns them.
//
// The room's things (contents.ts) are measured by true distances, so what crosses a wall matches up on the far
// side. The room's lines (the edges, and neon's pillars) are true lines of the space, met whole (meetLines).
//
// What keeps it quick:
//   - each step measures the point against the faces once: which face it has crossed, and where the ray will
//     leave the room, worked out exactly, so an empty room takes a step or two, even for a ray along a wall
//   - the lines are met whole as the ray comes into a room: exactly where it passes each, in closed form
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
uniform float uFog;       // how fast far rooms fade
uniform float uFar;       // how far a ray goes
uniform int uFaces;
uniform vec4 uNormal[${MAX_FACES}];
uniform mat4 uGlue[${MAX_FACES}];
const int MAX_LINES = ${MAX_SEGMENTS};
uniform vec4 uLineA[MAX_LINES]; // a point on it
uniform vec4 uLineU[MAX_LINES]; // the unit direction along it there
uniform vec4 uLineR[MAX_LINES]; // from lo to hi along it (from a), and its axis (a pillar) or −1 (an edge)
uniform vec3 uLineMap0[MAX_LINES], uLineMap1[MAX_LINES]; // its ends in the room's map, in room units
uniform int uLines;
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

// the geometry contents.ts asks for, in room units: a point of the room's map as a point of the space; the
// squared chord between two points (4 S²(d/2), which grows with their distance d) and that distance itself;
// and the point a slide of \`along\` down axis u and then w out across it reaches
vec4 liftOf(vec3 q) {
  float l = length(q), s = l * uSize;
  return l > 1e-7 ? vec4(q / l * Sin(s), Cos(s)) : vec4(q * uSize, 1.);
}
float gapOf(vec4 a, vec4 b) { vec4 d = a - b; return max(form(d, d), 0.); }
// the chord is within a percent of the distance at the sizes of things here: on the sphere a little short, which is
// safe; on the hyperboloid a little long, so trimmed
float apartOf(float gap) { return sqrt(gap) / uSize * (uK > 0. ? 1. : .985); }
// a ray from p heading d meets X's form as A·Cos s + B·Sin s: on the sphere R·cos(s − s*), on the hyperboloid
// −R·cosh(s − s*), with R the Cos of how close it comes
vec2 passOf(vec4 p, vec4 d, vec4 X) {
  float A = form(p, X), B = form(d, X);
  if (uK > 0.) return vec2(atan(B, A), acos(clamp(length(vec2(A, B)), -1., 1.))) / uSize;
  return vec2(atanh(clamp(-B / A, -.999999, .999999)), acosh(sqrt(max(A * A - B * B, 1.)))) / uSize;
}
float halfChord(float near, float r) {
  float c = Cos(r * uSize) / Cos(near * uSize);
  return (uK > 0. ? acos(clamp(c, -1., 1.)) : acosh(max(c, 1.))) / uSize;
}
float fadeOf(float t) { return exp(-t * uFog) * (uK > 0. ? smoothstep(uFar, .7 * uFar, t) : 1.); }
float footOf(float t) { return max(1.25 / uRes.y * abs(Sin(t)) / uSize, 1e-5); }
vec3 chartOf(vec4 p) { return mapOf(p) / uSize; }
vec4 aheadOf(vec4 p, vec4 d, float s) { return Cos(s * uSize) * p + Sin(s * uSize) * d; }
vec2 aroundOf(vec4 p, vec3 u) {
  float A = dot(p.xyz, u), out_ = arcSin(length(p.xyz - u * A));
  float a = uK > 0. ? atan(A, p.w) : atanh(clamp(A / p.w, -.999999, .999999));
  return vec2(a, out_) / uSize;
}
vec4 screwOf(vec3 u, float along, vec3 w) {
  float l = length(w), h = l * uSize, a = along * uSize;
  vec3 out_ = l > 1e-7 ? w / l * Sin(h) : vec3(0);
  return vec4(out_ + u * Sin(a) * Cos(h), Cos(a) * Cos(h));
}

// the room's things (contents.ts), in room units: the flat room's size, scaled down to this room
vec2 thingsOf(vec3 q) {
  vec2 h = contentsOf(q / uSize);
  // the fractal is measured in the room's map, which is only nearly flat; the rest by true distances
  return vec2(h.x * uSize * (uScene == 2 ? .85 : 1.), h.y);
}
#define REACH ${REACH.toFixed(2)} // the fractal lies within this many uSizes of O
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
  return tinted(id);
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

// ---- the room's lines, met whole ----
// how much of the neon shows at ray distance t: it fades sooner than the rest, since far off so many lines would
// only be a tangle
float neonFade(float t) { return fadeOf(t) * exp(-t * uFog * K_REACH / .3); }
// A ray from p heading d, at s along it, is C(s)·p + S(s)·d. Against a line through a along u, form(x, a) and
// form(x, u) make up how far x is from it: g = form(x, a)² + k·form(x, u)² is cos² of the distance on the sphere,
// cosh² on the hyperboloid. Along the ray that's g(s) = m + X·Cos 2s + Y·Sin 2s: so where the ray comes closest,
// and where it meets a tube round the line, both come out in closed form.
struct Pass { float m, X, Y; };
Pass passLine(vec4 p, vec4 d, vec4 a, vec4 u) {
  float a1 = form(p, a), a2 = form(d, a), b1 = form(p, u), b2 = form(d, u);
  float P = a1 * a1 + uK * b1 * b1, Q = a1 * a2 + uK * b1 * b2, R = a2 * a2 + uK * b2 * b2;
  return Pass((P + uK * R) * .5, (P - uK * R) * .5, Q);
}
float gAt(Pass g, float s) { return g.m + g.X * Cos(2. * s) + g.Y * Sin(2. * s); }
// the distance g stands for
float apartBy(float g) { return uK > 0. ? acos(sqrt(clamp(g, 0., 1.))) : acosh(sqrt(max(g, 1.))); }
// where along the ray it comes closest
float closestOf(Pass g) { return uK > 0. ? .5 * atan(g.Y, g.X) : .5 * atanh(clamp(-g.Y / g.X, -.999999, .999999)); }
// where it comes in to a tube of radius r round the line (only if it comes closer than r)
float intoTube(Pass g, float r) {
  float c = Cos(r);
  c *= c;
  if (uK > 0.) return .5 * (atan(g.Y, g.X) - acos(clamp((c - g.m) / length(vec2(g.X, g.Y)), -1., 1.)));
  float e = c - g.m, bg = g.X * g.X - g.Y * g.Y;
  return .5 * log(max((e - sqrt(max(e * e - bg, 0.))) / (g.X + g.Y), 1e-9));
}
// how far along the line through a along u the point x is (it's nearest there)
float alongLine(vec4 x, vec4 a, vec4 u) {
  float al = form(x, a), be = form(x, u);
  return uK > 0. ? atan(be, al) : atanh(clamp(-be / al, -.999999, .999999));
}
// The pillars and edges as the ray crosses this room from p heading d, len along (the space's units), coming in
// at ray distance t0. As in the flat renderer (shader.ts): a hit is met (queued) at the tube's surface, painted
// with its pattern; the glow is summed over the ray's stretch inside the room, here taking the distance as
// d² + a·(s − sc)² near the closest point (a from the distance a little way on), which is all glow needs.
// how near two segments in the room's map come (room units): the cheap first look, before any trigonometry
float segmentsApart(vec3 p0, vec3 p1, vec3 q0, vec3 q1) {
  vec3 u = p1 - p0, v = q1 - q0, w = p0 - q0;
  float a = dot(u, u), b = dot(u, v), c = dot(v, v), dd = dot(u, w), e = dot(v, w);
  float den = max(a * c - b * b, 1e-9);
  float s = clamp((b * e - c * dd) / den, 0., 1.);
  float t = clamp((b * s + e) / max(c, 1e-9), 0., 1.);
  s = clamp((b * t - dd) / max(a, 1e-9), 0., 1.);
  return length(w + u * s - v * t);
}
void meetLines(vec4 p, vec4 d, float len, float t0, inout vec3 sum, inout float clear, inout vec3 glow) {
  bool neon = uScene == 3;
  if (!neon && K_EDGES < .01) return;
  if ((neon ? neonFade(t0) : fadeOf(t0)) < .02) return; // the whole room is lost in the fog
  float T0 = uTime - uLag * t0 / uSize, F0 = uFlow - uLag * t0 / uSize * uFlowRate;
  // the ray's stretch through the room, in the room's map; there it bends a little, and so do the edges
  vec3 m0 = chartOf(p), m1 = chartOf(aheadOf(p, d, len / uSize));
  float bend = .1 * len / uSize + .05, footR = footOf(t0 + len);
  for (int i = 0; i < MAX_LINES; i++) {
    if (i >= uLines) break;
    vec4 A = uLineA[i], U = uLineU[i], L = uLineR[i];
    bool pillar = L.z > -.5;
    if (pillar ? !neon : K_EDGES < .01) continue;
    float Rr = pillar ? K_THICK : K_EDGE_THICK;
    // near enough to hit, or for its glow to show? Far off in hyperbolic space a pixel grows to many rooms wide;
    // a line that thin beside it barely shows, so it's only looked for while it's at least a few percent of one
    bool visible = 2. * Rr > .03 * footR;
    if (segmentsApart(m0, m1, uLineMap0[i], uLineMap1[i]) > max(Rr + (visible ? footR : 0.), 6. * (Rr + .03)) + bend) continue;
    float R = Rr * uSize;
    Pass g = passLine(p, d, A, U);
    float sc = closestOf(g);
    float dc = apartBy(gAt(g, sc));
    float scIn = clamp(sc, 0., len);
    float tc = t0 + scIn;
    float fade = neon ? neonFade(tc) : fadeOf(tc);
    if (fade < .02) continue;
    float level = pillar ? 1. : K_EDGES;
    float foot = footOf(tc) * uSize;
    // the glow, in room units
    float gw = R / uSize + .03, dr = dc / uSize;
    float h = .05 * uSize, dh = apartBy(gAt(g, sc + h)) / uSize;
    float a = max((dh * dh - dr * dr) / (.0025), 1e-4), ra = sqrt(a);
    float k = sqrt(gw * gw + dr * dr);
    float most = clear * fade * level * K_GLOW * .3 * 3.1416 * gw * gw / (ra * k);
    float rc = alongLine(aheadOf(p, d, scIn / uSize), A, U);
    if (most > .004) {
      float lenR = len / uSize, scR = sc / uSize;
      float sumG = gw * gw * (atan(ra * (lenR - scR) / k) + atan(ra * scR / k)) / (ra * k);
      if (!pillar) sumG *= smoothstep(L.x - 4. * gw * uSize, L.x, rc) * smoothstep(L.y + 4. * gw * uSize, L.y, rc);
      float at = clamp(rc, L.x, L.y);
      vec3 gc = pillar ? pillarHue(at / uSize, int(L.z), T0) : edgeColour(abs(2. * (at - L.x) / (L.y - L.x) - 1.), T0);
      glow += clear * fade * level * K_GLOW * .3 * sumG * shifted(gc, tc / uSize);
    }
    // the hit
    if (!visible || dc >= R + .5 * foot) continue;
    float s = dc < R ? intoTube(g, R) : sc;
    if (s < 0. || s >= len) continue;
    vec4 x = Cos(s) * p + Sin(s) * d;
    float r = alongLine(x, A, U);
    if (r < L.x || r > L.y) continue;
    float t = t0 + s;
    foot = footOf(t) * uSize;
    float cover = clamp((R - dc) / foot + .5, 0., 1.) * min(1., 2. * R / foot);
    float facing = sqrt(max(1. - dc * dc / (R * R), 0.));
    vec3 c;
    if (pillar) {
      mat2x3 e = acrossOf(U.xyz);
      c = pillarColour(r / uSize, atan(dot(x.xyz, e[1]), dot(x.xyz, e[0])), int(L.z), R / uSize, foot / uSize, T0, F0);
    } else c = edgeColour(abs(2. * (r - L.x) / (L.y - L.x) - 1.), T0) * K_EDGES;
    c = shifted(c, t / uSize) * (.6 + .5 * facing);
    fade = neon ? neonFade(t) : fadeOf(t);
    meet(t, cover * mix(FOG, c, fade), cover, sum, clear);
  }
  // the corners, where the edges meet
  if (K_EDGES > .01) {
    vec3 base = edgeColour(1., T0) * K_EDGES;
    vec3 run = m1 - m0;
    float ball = K_EDGE_THICK * 1.2;
    if (2. * ball > .03 * footR) for (int c = 0; c < uCorners; c++) {
      vec3 w = uCornerAt[c] - m0;
      if (length(w - run * clamp(dot(w, run) / max(dot(run, run), 1e-9), 0., 1.)) > ball + footR + bend) continue;
      spark(p, d, len / uSize, t0, uSize, uCorner[c], ball, base, sum, clear, glow);
    }
  }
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
  float room = -1.;     // walls crossed when the ray came into this room
  bool marching = true; // lava in this room is marched (near), not met whole
  float far = uFar;
  float pixel = 1.25 / uRes.y; // a pixel's width, as an angle
  for (int i = 0; i < STEPS; i++) {
    // Where the point is against each face: out through one, back in through its partner. And where the ray will
    // leave the room, worked out exactly from where it meets each face's plane.
    float ratio;
    for (int n = 0; n < 4; n++) {
      int worst = -1;
      float least = 0.;
      ratio = 1e5;
      for (int f = 0; f < ${MAX_FACES}; f++) {
        if (f >= uFaces) break;
        float a = form(p, uNormal[f]);
        if (a < least) { least = a; worst = f; }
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
    // the room the eye is in, left empty: straight on out of it
    if (uHideHere > 0. && walls < .5) {
      float by = min(exit, far) + .0003 * uSize;
      float c = Cos(by), s = Sin(by);
      vec4 np = c * p + s * d;
      d = c * d - uK * s * p;
      p = np;
      t += by;
      if (t > far) break;
      continue;
    }
    bool lit = uScene == 3;
    // the things, as they were when the light now arriving left them; only measured up close
    // how wide a pixel's ray has spread by t: once a far edge is thinner than that, draw it a pixel wide and
    // faint in proportion, instead of hitting and missing it from pixel to pixel
    float foot = pixel * abs(Sin(t));
    gFoot = foot / uSize;
    gAway = t / uSize;
    // what was met whole and is now reached
    reach(t, sum, clear);
    if (clear < .06) break;
    // a new room: meet its sparks, or its far lava, whole (contents.ts, meetRoom)
    if (walls != room) {
      room = walls;
      marching = t < NEAR_LAVA * uSize;
      if (uScene == 1 || (uScene == 0 && !marching)) meetRoom(p, d, exit / uSize, t, uSize, sum, clear, glow);
      else qN = 0;
      if (uScene == 0 && marching) gatherLava(p, d, exit / uSize, t, uSize);
      meetLines(p, d, exit, t, sum, clear, glow);
      if (uScene == 3) meetShapes(p, d, exit / uSize, t, uSize, sum, clear, glow);
    }
    float r = fromO(p);
    vec2 h = vec2(uScene == 2 ? r - REACH * uSize : 1e5, 0.);
    // the lava in this room: only measured inside the bounding balls the ray passes through (gatherLava)
    float jump = uScene == 0 && marching ? lavaGap(t) : 0.;
    if (jump > 0.) h = vec2(jump + .0003 * uSize, 0.);
    else if (uScene == 2 ? r <= (REACH + .05) * uSize : uScene == 0 && marching) {
      atTime(uTime - uLag * t / uSize);
      h = thingsOf(mapOf(p));
    }

    float fade = exp(-t * uFog);
    if (uK > 0.) fade *= smoothstep(far, .7 * far, t);
    // neon: everything in it was met whole as the ray came in (meetLines, meetShapes); stop once it has faded
    if (lit) {
      fade *= exp(-t * uFog * K_REACH / .3);
      if (clear * fade < .02) break;
    }
    float hit = max(.003 * uSize, min(foot * .5, .3 * uSize));
    // id 0 is no thing, only how far it's safe to step
    bool near = h.x < hit && h.y > .5;
    if (inside && !near) inside = false;
    float by;
    if (inside) {
      // through a thing: inside the gel, it glows and dims what's behind, crossed in strides; near a thing
      // thinner than a pixel, just get past it
      by = max(abs(h.x), hit * .5);
      if (h.x < 0.) {
        by = max(by, .08 * uSize);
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
    // step no further than just out of the room
    by = max(min(by, exit + .0003 * uSize), .0004 * uSize);
    if (qN > 0) by = min(by, max(qT[0] - t, 0.) + .0002 * uSize); // stop where the next thing met whole is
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
  reach(1e9, sum, clear);
  vec3 colour = sum + clear * fog + glow;
  colour = colour / (1. + colour);
  colour = pow(colour, vec3(1. / 2.2));
  outColour = vec4(colour, 1);
}
`

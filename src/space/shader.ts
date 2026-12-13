import { CONTENTS_GLSL, REACH } from './contents'

// The picture: a ray from the eye for every pixel, marched through the copies of the room. At each step the ray's
// point is taken into its copy's own frame (lattice.ts, in GLSL), so every copy holds the same things, turned as the
// twist turns it. Steps stop at the walls, so a step never leaps from one copy's things into the next one's.
export const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform vec3 uPos;
uniform mat3 uView;    // right, up, forward
uniform float uTime;
uniform float uTwist;  // 1, 2 or 4 (lattice.ts); the page offers 1
uniform float uEdges;  // 0 hides the room's edges
out vec4 outColour;
${CONTENTS_GLSL}
#define REACH ${REACH.toFixed(2)} // every thing lies within this of the room's centre
#define PI 3.14159265359
#define STEPS 220
#define FAR 30.

vec3 cellOf(vec3 p) {
  vec3 h = p * .5;
  vec3 f = floor(h + .5);
  if (mod(f.x + f.y + f.z, 2.) != 0.) {
    vec3 e = h - f;
    vec3 a = abs(e);
    if (a.x >= a.y && a.x >= a.z) f.x += e.x >= 0. ? 1. : -1.;
    else if (a.y >= a.z) f.y += e.y >= 0. ? 1. : -1.;
    else f.z += e.z >= 0. ? 1. : -1.;
  }
  return f * 2.;
}
vec3 rotY(float a, vec3 p) {
  float c = cos(a), s = sin(a);
  return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
}
float angleOf(vec3 c) { return mod(floor(c.y * .5 + .5), uTwist) * 2. * PI / uTwist; }
// how far along v from q the ray leaves the room, through whichever of the 12 faces it meets first: each face is
// (±x ± y) = 2, (±y ± z) = 2 or (±x ± z) = 2. Measured exactly, so a ray running along a wall leaves it in one
// step instead of creeping beside it until its steps run out.
float exitOf(vec3 q, vec3 v) {
  float t = 1e5;
  for (int i = 0; i < 3; i++) {
    vec2 a = i == 0 ? q.xy : i == 1 ? q.yz : q.xz;
    vec2 b = i == 0 ? v.xy : i == 1 ? v.yz : v.xz;
    for (int j = 0; j < 4; j++) {
      vec2 s = vec2(j & 1, j >> 1) * 2. - 1.;
      float speed = dot(s, b);
      if (speed > 0.) t = min(t, max(2. - dot(s, a), 0.) / speed);
    }
  }
  return t;
}

// the edges: in the first octant the room's edges run from (1,1,1) to each vertex on an axis
float edgesOf(vec3 q) {
  vec3 a = abs(q);
  return min(min(segment(a, vec3(2, 0, 0), vec3(1)), segment(a, vec3(0, 2, 0), vec3(1))), segment(a, vec3(0, 0, 2), vec3(1)));
}
// distance and what was hit: the room's contents (contents.ts), or 4 an edge
vec2 roomOf(vec3 q) {
  vec2 h = contentsOf(q);
  float edge = uEdges > 0. ? edgesOf(q) - .018 : 1e5;
  if (edge < h.x) h = vec2(edge, 4.);
  return h;
}
vec3 normalOf(vec3 q) {
  vec2 e = vec2(.0015, 0);
  return normalize(vec3(
    roomOf(q + e.xyy).x - roomOf(q - e.xyy).x,
    roomOf(q + e.yxy).x - roomOf(q - e.yxy).x,
    roomOf(q + e.yyx).x - roomOf(q - e.yyx).x));
}
void main() {
  vec2 uv = (gl_FragCoord.xy * 2. - uRes) / uRes.y;
  vec3 rd = normalize(uView * vec3(uv, 1.6));
  vec3 fog = vec3(.015, .02, .04);
  vec3 glow = vec3(0);
  // what the ray has gathered so far, and how much light from further on still gets through
  vec3 sum = vec3(0);
  float clear = 1.;
  bool inside = false; // passing through a thing it has already counted
  float t = 0.;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = uPos + rd * t;
    vec3 c = cellOf(p);
    float a = angleOf(c);
    vec3 q = rotY(-a, p - c);
    vec3 v = rotY(-a, rd); // the ray in the room's frame: light comes from inside the room, the same in every copy
    gFoot = 1.25 / uRes.y * t; // a pixel's width there
    // the things as they were when the light now arriving left them; only measured up close
    float rq = length(q);
    vec2 h = vec2(rq - REACH, 0.);
    if (rq <= REACH + .05) {
      atTime(uTime - uLag * t);
      h = contentsOf(q);
    }
    float edge = uEdges > 0. ? edgesOf(q) - .018 : 1e5;
    if (edge < h.x) h = vec2(edge, 4.);
    float far = exp(-t * .13);
    if (uEdges > 0.) glow += clear * vec3(.25, .65, 1.) * .005 * exp(-edgesOf(q) * 24.) * far;
    float hit = .0008 * (1. + t);
    // id 0 is no thing, only how far it's safe to step
    bool near = h.x < hit && h.y > .5;
    if (inside && !near) inside = false;
    float by;
    if (inside) {
      // through a thing: inside the gel, it glows and dims what's behind, crossed in strides
      by = max(abs(h.x), hit);
      if (h.x < 0.) {
        by = max(by, .04);
        float k = 1. - exp(-gelOf(h.y) * by);
        sum += clear * k * mix(fog, paintOf(h.y) * .7, far);
        clear *= 1. - k;
        if (clear < .06) break;
      }
    } else if (near) {
      vec3 base = paintOf(h.y);
      bool edge = abs(h.y - 4.) < .5;
      float solid = edge ? 1. : solidOf(h.y);
      vec3 colour = edge ? base * 1.4 : base * .6;
      // shade it properly only where it will show; faint far surfaces aren't worth six more measurements
      if (!edge && clear * far > .12) {
        vec3 n = normalOf(q);
        vec3 light = normalize(vec3(.5, .8, -.35));
        float diffuse = max(dot(n, light), 0.);
        float spec = pow(max(dot(reflect(v, n), light), 0.), 32.);
        float rim = pow(1. - max(dot(n, -v), 0.), 3.);
        colour = base * (.18 + .8 * diffuse) + spec * .6 + rim * base * .5;
        colour = mix(colour, shining(base, n, v), shineOf(h.y));
        // a gel's surface stops more of the light at a glancing angle
        solid = mix(solid, 1., rim * .6);
      }
      sum += clear * solid * mix(fog, colour, far);
      clear *= 1. - solid;
      if (clear < .06) break;
      inside = true;
      by = max(abs(h.x), hit);
    } else
      by = h.x;
    t += max(min(by, exitOf(q, v) + .002), .001);
    if (t > FAR) break;
  }
  vec3 colour = sum + clear * fog + glow;
  colour = colour / (1. + colour);        // soft roll-off
  colour = pow(colour, vec3(1. / 2.2));
  outColour = vec4(colour, 1);
}
`

export const VERTEX =
  '#version 300 es\nvoid main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0, 1); }'

// The picture: a ray from the eye for every pixel, marched through the copies of the room. At each step the ray's
// point is taken into its copy's own frame (lattice.ts, in GLSL), so every copy holds the same things, turned as the
// twist turns it. Steps stop at the walls, so a step never leaps from one copy's things into the next one's.
export const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform vec3 uPos;
uniform mat3 uView;    // right, up, forward
uniform float uTime;
uniform float uTwist;  // 1, 2 or 4
uniform float uEdges;  // 0 hides the room's edges
out vec4 outColour;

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
float wallOf(vec3 q) {
  vec3 a = abs(q);
  return (2. - max(max(a.x + a.y, a.y + a.z), a.x + a.z)) * .70710678;
}

// the things in the room
mat3 spin(vec3 axis, float a) {
  axis = normalize(axis);
  float s = sin(a), c = cos(a), o = 1. - c;
  return mat3(
    o * axis.x * axis.x + c, o * axis.x * axis.y + axis.z * s, o * axis.z * axis.x - axis.y * s,
    o * axis.x * axis.y - axis.z * s, o * axis.y * axis.y + c, o * axis.y * axis.z + axis.x * s,
    o * axis.z * axis.x + axis.y * s, o * axis.y * axis.z - axis.x * s, o * axis.z * axis.z + c);
}
float segment(vec3 p, vec3 a, vec3 b) {
  vec3 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0., 1.));
}
float torus(vec3 p, float big, float small) { return length(vec2(length(p.xz) - big, p.y)) - small; }
float box(vec3 p, vec3 b) {
  vec3 q = abs(p) - b;
  return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.);
}
// the edges: in the first octant the room's edges run from (1,1,1) to each vertex on an axis
float edgesOf(vec3 q) {
  vec3 a = abs(q);
  return min(min(segment(a, vec3(2, 0, 0), vec3(1)), segment(a, vec3(0, 2, 0), vec3(1))), segment(a, vec3(0, 0, 2), vec3(1)));
}
// distance and what was hit: 1 the ring, 2 the arrow, 3 the cube, 4 an edge
vec2 roomOf(vec3 q) {
  vec2 h = vec2(torus(spin(vec3(1, .3, .2), uTime * .5) * q, .55, .11), 1.);
  float arrow = min(segment(q, vec3(.25, 0, 0), vec3(.85, 0, 0)) - .05, length(q - vec3(.95, 0, 0)) - .13);
  if (arrow < h.x) h = vec2(arrow, 2.);
  float cube = box(spin(vec3(0, 1, 0), uTime * .8) * (q - vec3(0, .45, .85)), vec3(.13)) - .02;
  if (cube < h.x) h = vec2(cube, 3.);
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
vec3 colourOf(float id) {
  if (id < 1.5) return .55 + .45 * cos(uTime * .2 + vec3(0, 2.1, 4.2)); // the ring, slowly through the colours
  if (id < 2.5) return vec3(1., .45, .12);                              // the arrow, along the room's +x
  if (id < 3.5) return vec3(.2, .9, .45);                               // the cube, up and to +z
  return vec3(.35, .8, 1.);                                             // the edges
}

void main() {
  vec2 uv = (gl_FragCoord.xy * 2. - uRes) / uRes.y;
  vec3 rd = normalize(uView * vec3(uv, 1.6));
  vec3 fog = vec3(.015, .02, .04);
  vec3 glow = vec3(0);
  vec3 colour = fog;
  float t = 0.;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = uPos + rd * t;
    vec3 c = cellOf(p);
    float a = angleOf(c);
    vec3 q = rotY(-a, p - c);
    vec2 h = roomOf(q);
    float far = exp(-t * .13);
    if (uEdges > 0.) glow += vec3(.25, .65, 1.) * .005 * exp(-edgesOf(q) * 24.) * far;
    if (h.x < .0008 * (1. + t)) {
      vec3 n = normalOf(q);
      vec3 v = rotY(-a, rd); // the ray in the room's frame: light comes from inside the room, the same in every copy
      vec3 light = normalize(vec3(.5, .8, -.35));
      float diffuse = max(dot(n, light), 0.);
      float spec = pow(max(dot(reflect(v, n), light), 0.), 32.);
      float rim = pow(1. - max(dot(n, -v), 0.), 3.);
      vec3 base = colourOf(h.y);
      colour = base * (.18 + .8 * diffuse) + spec * .6 + rim * base * .5;
      if (h.y > 3.5) colour = base * 1.4;
      colour = mix(fog, colour, far);
      break;
    }
    t += max(min(h.x, max(wallOf(q), 0.) + .004), .002);
    if (t > FAR) break;
  }
  colour += glow;
  colour = colour / (1. + colour);        // soft roll-off
  colour = pow(colour, vec3(1. / 2.2));
  outColour = vec4(colour, 1);
}
`

export const VERTEX =
  '#version 300 es\nvoid main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0, 1); }'

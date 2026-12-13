// Space: a page of its own, apart from Bermuda. You float inside a room whose faces are glued together, so looking
// out through any face you see the room again, and again. Two kinds of space:
//   flat: the rhombic dodecahedral space (lattice.ts, shader.ts)
//   curved: the Poincaré dodecahedral space, the mirrored dodecahedron and the Seifert–Weber space
//     (curved.ts, curvedShader.ts)
import { SCENES } from './contents'
import * as curved from './curved'
import { CURVED_FRAGMENT, MAX_FACES } from './curvedShader'
import { frameOf, home, type Camera, type Twist } from './lattice'
import { gpuTimer } from './gpuTimer'
import { adapt, sharpness, startFor, TARGET_FRAME, TARGET_GPU } from './sharpness'
import { FRAGMENT, VERTEX } from './shader'

const canvas = document.querySelector<HTMLCanvasElement>('#space')!
const panel = document.querySelector<HTMLElement>('#panel')!
const gl = canvas.getContext('webgl2', { antialias: false })
if (!gl) throw new Error('WebGL2 is not available')

const compile = (type: number, source: string) => {
  const s = gl.createShader(type)!
  gl.shaderSource(s, source)
  gl.compileShader(s)
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader failed')
  return s
}
function link(fragment: string) {
  const program = gl!.createProgram()
  gl!.attachShader(program, compile(gl!.VERTEX_SHADER, VERTEX))
  gl!.attachShader(program, compile(gl!.FRAGMENT_SHADER, fragment))
  gl!.linkProgram(program)
  if (!gl!.getProgramParameter(program, gl!.LINK_STATUS))
    throw new Error(gl!.getProgramInfoLog(program) ?? 'link failed')
  return { program, u: (name: string) => gl!.getUniformLocation(program, name) }
}
const flat = link(FRAGMENT)
const bent = link(CURVED_FRAGMENT)

// the spaces, in key order 1 to 4
type Choice = { key: string; name: string; twist?: Twist; space?: curved.Space; fog?: number }
const byId = (id: curved.SpaceId) => curved.SPACES.find((s) => s.id === id)!
const CHOICES: Choice[] = [
  { key: '1', name: 'Rhombic dodecahedral space · flat', twist: 1 },
  { key: '2', name: 'Poincaré dodecahedral space · spherical, 120 rooms', space: byId('poincare'), fog: 0.3 },
  { key: '3', name: 'Mirrored dodecahedron · hyperbolic, every wall a mirror', space: byId('mirrored'), fog: 0.22 },
  { key: '4', name: 'Seifert–Weber space · hyperbolic, a 3/10 turn', space: byId('seifert-weber'), fog: 0.18 },
]

const LAGS = [0, 0.25, 1]
const params = new URLSearchParams(location.search)
const state = {
  choice: CHOICES.find((c) => c.key === params.get('space')) ?? CHOICES[1],
  scene: Math.max(
    0,
    SCENES.findIndex((s) => s.id === params.get('contents')),
  ), // C: what's in the room
  cam: { pos: [0.9, 0.35, -0.9], yaw: -0.5, pitch: -0.12 } as Camera, // the flat camera
  frame: curved.START, // the curved camera
  edges: true,
  fly: params.get('still') === null, // drift on its own until a hand takes over
  scale: 0.75, // the most pixels to draw per screen pixel; fewer when frames are slow (sharpness.ts)
  sharp: null as ReturnType<typeof sharpness> | null, // set on the first fit, from the screen's size
  // L, on the sphere: how many passes of π a ray makes. At 2π it's back at the eye; passes 3 and 4 go through
  // here again, which shows something new only because the time shift (T) has the room as it was
  laps: Math.min(4, Math.max(1, Number(params.get('laps') ?? 2) || 2)),
  // T: seconds of delay for every room unit the light has come, so far copies show the scene as it was
  lag: Number(params.get('lag') ?? LAGS[1]),
  stats: params.get('stats') !== null, // P: frames a second, GPU time and pixels drawn
  shown: true,
}

// the curved camera starts a little off centre, looking past the ring
function restart() {
  const s = state.choice.space
  if (!s) return
  let f = curved.look(curved.START, -0.5, -0.12)
  f = curved.move(f, 'forward', -s.inradius * 0.85, s.k)
  f = curved.move(f, 'up', s.inradius * 0.2, s.k)
  state.frame = curved.tidy(f, s.k)
}
restart()

const density = () => Math.min(window.devicePixelRatio, 2)
const fit = () => {
  // a big screen at high density starts on fewer pixels; the automatic sharpness takes it from there
  state.sharp ??= sharpness(startFor(canvas.clientWidth * canvas.clientHeight * density() ** 2, state.scale))
  const s = density() * state.sharp.level
  canvas.width = Math.round(canvas.clientWidth * s)
  canvas.height = Math.round(canvas.clientHeight * s)
}
new ResizeObserver(fit).observe(canvas)

const held = new Set<string>()
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase()
  const pick = CHOICES.find((c) => c.key === k)
  if (pick) {
    const was = state.choice.space
    state.choice = pick
    if (pick.space && pick.space !== was) restart()
  } else if (k === 'c') state.scene = (state.scene + 1) % SCENES.length
  else if (k === 'l') state.laps = (state.laps % 4) + 1
  else if (k === 't') state.lag = LAGS[(LAGS.indexOf(state.lag) + 1) % LAGS.length]
  else if (k === 'e') state.edges = !state.edges
  else if (k === 'f') state.fly = !state.fly
  else if (k === 'h') state.shown = !state.shown
  else if (k === 'p') state.stats = !state.stats
  else if (k === '[' || k === ']') {
    state.scale = Math.min(1.5, Math.max(0.25, state.scale + (k === ']' ? 0.25 : -0.25)))
    state.sharp = sharpness(state.scale) // try what was asked for; slow frames bring it back down
    fit()
  } else if (k === 'enter')
    void (document.fullscreenElement ? document.exitFullscreen() : document.body.requestFullscreen())
  else held.add(k === ' ' ? 'space' : k)
  show()
})
addEventListener('keyup', (e) => held.delete(e.key === ' ' ? 'space' : e.key.toLowerCase()))
addEventListener('blur', () => held.clear())

function turn(yaw: number, pitch: number) {
  if (state.choice.space) state.frame = curved.look(state.frame, yaw, pitch)
  else {
    state.cam.yaw += yaw
    state.cam.pitch = Math.max(-1.5, Math.min(1.5, state.cam.pitch + pitch))
  }
}

// drag to look
let dragging = false
canvas.addEventListener('pointerdown', (e) => {
  dragging = true
  canvas.setPointerCapture(e.pointerId)
})
canvas.addEventListener('pointerup', () => (dragging = false))
canvas.addEventListener('pointermove', (e) => {
  if (dragging) turn(e.movementX * 0.004, -e.movementY * 0.004)
})

function show() {
  panel.hidden = !state.shown
  panel.innerHTML = `<b>${state.choice.name}</b><br>
    1 rhombic dodecahedral · 2 Poincaré · 3 mirrored dodecahedron · 4 Seifert–Weber<br>
    C what's inside: ${SCENES[state.scene].name}<br>
    T time shift: ${state.lag ? `${state.lag} s a room unit` : 'off'}${state.choice.space?.k === 1 ? ` · L passes round the sphere: ${state.laps}` : ''}<br>
    drag to look · W A S D to move · space / shift up and down · F ${state.fly ? 'stop drifting' : 'drift'}<br>
    E edges ${state.edges ? 'off' : 'on'} · [ ] sharpness (${state.scale}${drawn()}) · P speed · Enter full screen · H hide this${stats()}`
}
// the sharpness drawn, when it's below the setting
function drawn() {
  const now = state.sharp?.level ?? state.scale
  return now < state.scale - 0.005 ? `, now ${now.toFixed(2)}` : ''
}
// the speed, measured over the last half second
const speed = { frames: 0, gpu: 0, gpuFrames: 0, since: 0, text: '' }
function stats() {
  return state.stats ? `<br>${speed.text}` : ''
}
function measure(t: number, gpu: number[]) {
  speed.frames++
  for (const g of gpu) {
    speed.gpu += g
    speed.gpuFrames++
  }
  if (t - speed.since < 0.5) return
  const fps = speed.frames / (t - speed.since)
  const g = speed.gpuFrames ? `${((speed.gpu / speed.gpuFrames) * 1000).toFixed(1)} ms` : 'not known here'
  speed.text = `${fps.toFixed(0)} frames a second · GPU ${g} a frame · drawing ${canvas.width}×${canvas.height}`
  Object.assign(speed, { frames: 0, gpu: 0, gpuFrames: 0, since: t })
  if (state.stats) show()
}
show()

function moveFlat(dt: number, t: number) {
  const cam = state.cam
  const twist = state.choice.twist!
  if (state.fly && held.size === 0 && !dragging) {
    cam.yaw += Math.sin(t * 0.11) * 0.12 * dt
    cam.pitch += (Math.sin(t * 0.07) * 0.35 - cam.pitch) * 0.2 * dt
  }
  const { right, forward } = frameOf(cam)
  const speed = 1.4 * dt
  const go = (dir: number[], by: number) => dir.forEach((x, i) => (cam.pos[i] += x * by))
  if (held.has('w') || held.has('arrowup')) go(forward, speed)
  if (held.has('s') || held.has('arrowdown')) go(forward, -speed)
  if (held.has('d') || held.has('arrowright')) go(right, speed)
  if (held.has('a') || held.has('arrowleft')) go(right, -speed)
  if (held.has('space')) go([0, 1, 0], speed)
  if (held.has('shift')) go([0, 1, 0], -speed)
  if (state.fly && held.size === 0) go(forward, 0.45 * dt)
  state.cam = home(cam, twist)
}

function moveCurved(s: curved.Space, dt: number, t: number) {
  let f = state.frame
  // speeds in rooms: the same feel in a small spherical room as in a big hyperbolic one
  const room = s.inradius / Math.SQRT2
  if (state.fly && held.size === 0 && !dragging)
    f = curved.look(f, Math.sin(t * 0.11) * 0.12 * dt, Math.sin(t * 0.07) * 0.06 * dt)
  const speed = 1.4 * room * dt
  if (held.has('w') || held.has('arrowup')) f = curved.move(f, 'forward', speed, s.k)
  if (held.has('s') || held.has('arrowdown')) f = curved.move(f, 'forward', -speed, s.k)
  if (held.has('d') || held.has('arrowright')) f = curved.move(f, 'right', speed, s.k)
  if (held.has('a') || held.has('arrowleft')) f = curved.move(f, 'right', -speed, s.k)
  if (held.has('space')) f = curved.move(f, 'up', speed, s.k)
  if (held.has('shift')) f = curved.move(f, 'up', -speed, s.k)
  if (state.fly && held.size === 0) f = curved.move(f, 'forward', 0.45 * room * dt, s.k)
  state.frame = curved.homeFrame(s, curved.tidy(f, s.k))
}

// what's in the room: the same uniforms in both programs. The shader works out where everything is, at each
// point's own time.
function drawContents(u: (name: string) => WebGLUniformLocation | null) {
  gl!.uniform1i(u('uScene'), state.scene)
  gl!.uniform1f(u('uLag'), state.lag)
}

function drawFlat(t: number) {
  const { program, u } = flat
  gl!.useProgram(program)
  const f = frameOf(state.cam)
  gl!.uniform2f(u('uRes'), canvas.width, canvas.height)
  gl!.uniform3fv(u('uPos'), state.cam.pos)
  gl!.uniformMatrix3fv(u('uView'), false, [...f.right, ...f.up, ...f.forward])
  gl!.uniform1f(u('uTime'), t)
  gl!.uniform1f(u('uTwist'), state.choice.twist!)
  gl!.uniform1f(u('uEdges'), state.edges ? 1 : 0)
  drawContents(u)
}

function drawCurved(s: curved.Space, t: number) {
  const { program, u } = bent
  gl!.useProgram(program)
  const f = state.frame
  gl!.uniform2f(u('uRes'), canvas.width, canvas.height)
  gl!.uniformMatrix4fv(u('uCam'), false, [...f.right, ...f.up, ...f.forward, ...f.pos])
  gl!.uniform1f(u('uTime'), t)
  gl!.uniform1f(u('uK'), s.k)
  gl!.uniform1f(u('uSize'), s.inradius / Math.SQRT2)
  gl!.uniform1f(u('uEdges'), state.edges ? 1 : 0)
  // with more passes round the sphere, the fog thins so the last shows about as well as one did alone
  const laps = s.k > 0 ? state.laps : 1
  gl!.uniform1f(u('uFog'), (state.choice.fog ?? 0.25) / laps)
  gl!.uniform1f(u('uFar'), s.k > 0 ? Math.PI * laps : 9)
  gl!.uniform1i(u('uFaces'), Math.min(s.faces.length, MAX_FACES))
  gl!.uniform4fv(
    u('uNormal'),
    s.faces.flatMap((x) => x.normal),
  )
  gl!.uniformMatrix4fv(
    u('uGlue'),
    false,
    s.faces.flatMap((x) => x.glue),
  )
  gl!.uniform1fv(u('uPairCos'), pairCos(s))
  drawContents(u)
}

// for each two faces, the form of their normals if they share an edge, else 2
const pairCosOf = new Map<curved.Space, number[]>()
function pairCos(s: curved.Space) {
  let table = pairCosOf.get(s)
  if (!table) {
    table = new Array(MAX_FACES * MAX_FACES).fill(2)
    for (const e of s.edges) {
      const [i, j] = e.faces
      table[i * MAX_FACES + j] = table[j * MAX_FACES + i] = e.cos
    }
    pairCosOf.set(s, table)
  }
  return table
}

const timer = gpuTimer(gl)
let last = performance.now()
requestAnimationFrame(function tick(now) {
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  const t = now / 1000
  // steer the sharpness by the GPU's own time where it's known, else by the time between frames
  const gpu = timer.done()
  measure(t, gpu)
  if (state.sharp) {
    const was = state.sharp.level
    if (timer.available) for (const g of gpu) state.sharp = adapt(state.sharp, g, t, state.scale, TARGET_GPU)
    else state.sharp = adapt(state.sharp, dt, t, state.scale, TARGET_FRAME)
    if (state.sharp.level !== was) {
      fit()
      show()
    }
  }
  const s = state.choice.space
  if (s) moveCurved(s, dt, t)
  else moveFlat(dt, t)
  gl.viewport(0, 0, canvas.width, canvas.height)
  if (s) drawCurved(s, t)
  else drawFlat(t)
  timer.begin()
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  timer.end()
  requestAnimationFrame(tick)
})

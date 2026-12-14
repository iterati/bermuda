// Space: a page of its own, apart from Bermuda. You float inside a room whose faces are glued together, so looking
// out through any face you see the room again, and again. Two kinds of space:
//   flat: the rhombic dodecahedral and truncated octahedral spaces, and the turn spaces (flat.ts, shader.ts)
//   curved: the Poincaré dodecahedral space, the mirrored dodecahedron and the Seifert–Weber space
//     (curved.ts, curvedShader.ts)
import { flatFurnish, furnish, LAP, PERIOD, SCENES, sceneFragment, type Furnishing } from './contents'
import * as curved from './curved'
import { CURVED_FRAGMENT, MAX_FACES } from './curvedShader'
import {
  crossFlat,
  glueTurnOf,
  HALF_TURN,
  segmentsOf,
  QUARTER_TURN,
  RHOMBIC,
  SIXTH_TURN,
  THIRD_TURN,
  TRUNCATED,
  yawOf,
  type FlatRoom,
} from './flat'
import { frameOf, type Camera } from './lattice'
import { gpuTimer } from './gpuTimer'
import {
  GRADES,
  KNOBS,
  knobIndex,
  knobStates,
  PRESETS,
  knobValues,
  settingOf,
  stepKnobs,
  valueOf,
  type KnobId,
  type Preset,
} from './knobs'
import { BENCH_SIZE, benchRuns, newBench, stepBench, type BenchRun, type BenchState } from './bench'
import { adapt, sharpness, startFor, TARGET_FRAME, TARGET_GPU, WALL_FPS, WALL_GPU } from './sharpness'
import { FRAGMENT, MAX_FLAT_FACES, VERTEX } from './shader'
import { POST_KNOBS, postLayer, type Look } from './post'
import { snapped, stepWalk, type Vec3 as WalkVec } from './walk'

const canvas = document.querySelector<HTMLCanvasElement>('#space')!
const panel = document.querySelector<HTMLElement>('#panel')!
const knobPanel = document.querySelector<HTMLElement>('#knobs')!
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
// on the bench (?bench=port), anything that goes wrong (a shader that won't compile, say) is sent to the recorder
{
  const at = new URLSearchParams(location.search)
  const port = at.get('bench')
  if (port !== null)
    addEventListener('error', (e) => {
      const report = { label: `${at.get('label') ?? ''}-error`, error: String(e.error?.message ?? e.message) }
      void fetch(`http://localhost:${port}/`, { method: 'POST', body: JSON.stringify(report) })
    })
}
// the scene is drawn in high dynamic range where the machine can draw into floats (post.ts); ?ldr does without
const hdr = gl.getExtension('EXT_color_buffer_float') !== null && !new URLSearchParams(location.search).has('ldr')
// one program a scene for each renderer (contents.ts, sceneFragment), built the first time it's drawn
const programs = new Map<string, ReturnType<typeof link>>()
const programOf = (fragment: string, kind: string) => {
  const key = `${kind} ${state.scene}`
  return programs.get(key) ?? programs.set(key, link(sceneFragment(fragment, state.scene, hdr))).get(key)!
}
// bloom, tone map, grade and the rest, from that picture to the screen (post.ts)
const post = postLayer(gl, link, hdr)

// the scene is drawn into this, at the size the sharpness allows; the post pass takes it to the screen
const picture = { texture: gl.createTexture(), frame: gl.createFramebuffer(), width: 0, height: 0 }
function sizePicture(width: number, height: number) {
  if (width === picture.width && height === picture.height) return
  Object.assign(picture, { width, height })
  gl!.bindTexture(gl!.TEXTURE_2D, picture.texture)
  const [format, type] = hdr ? [gl!.RGBA16F, gl!.HALF_FLOAT] : [gl!.RGBA8, gl!.UNSIGNED_BYTE]
  gl!.texImage2D(gl!.TEXTURE_2D, 0, format, width, height, 0, gl!.RGBA, type, null)
  gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR)
  gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.LINEAR)
  gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE)
  gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE)
  gl!.bindFramebuffer(gl!.FRAMEBUFFER, picture.frame)
  gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT0, gl!.TEXTURE_2D, picture.texture, 0)
  gl!.bindFramebuffer(gl!.FRAMEBUFFER, null)
}

// the spaces, in key order 1 to 9. Real projective space (curved.PROJECTIVE) is kept aside for a page of its own.
type Choice = { key: string; name: string; flat?: FlatRoom; space?: curved.Space; fog?: number }
const byId = (id: curved.SpaceId) => curved.SPACES.find((s) => s.id === id)!
const CHOICES: Choice[] = [
  { key: '1', name: 'Rhombic dodecahedral space · flat', flat: RHOMBIC },
  { key: '2', name: 'Truncated octahedral space · flat', flat: TRUNCATED },
  {
    key: '3',
    name: 'Poincaré dodecahedral space (the Poincaré homology sphere) · spherical, 120 rooms',
    space: byId('poincare'),
    fog: 0.3,
  },
  { key: '4', name: 'Mirrored dodecahedron · hyperbolic, every wall a mirror', space: byId('mirrored'), fog: 0.22 },
  { key: '5', name: 'Seifert–Weber space · hyperbolic, a 3/10 turn', space: byId('seifert-weber'), fog: 0.18 },
  { key: '6', name: 'Half-turn space · flat, a cube, floor to ceiling with a half turn', flat: HALF_TURN },
  { key: '7', name: 'Quarter-turn space · flat, a cube, floor to ceiling with a quarter turn', flat: QUARTER_TURN },
  {
    key: '8',
    name: 'Third-turn space · flat, a hexagonal prism, floor to ceiling with a third turn',
    flat: THIRD_TURN,
  },
  {
    key: '9',
    name: 'Sixth-turn space · flat, a hexagonal prism, floor to ceiling with a sixth turn',
    flat: SIXTH_TURN,
  },
]

// T: how far behind a copy one room away is, as a share of the cycle (PERIOD seconds)
const LAGS = [0, 1 / 256, 1 / 128, 1 / 64, 1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2]
// U: how far round the colour wheel a copy one room away is
const HUES = [0, 1 / 48, 1 / 24, 1 / 12, 1 / 6]
const share = (x: number) => (x ? `1/${Math.round(1 / x)}` : 'off')
const wrap = (x: number) => ((x % PERIOD) + PERIOD) % PERIOD
const params = new URLSearchParams(location.search)
// ?bench=port: time every space and scene at the wall's size, and send the results to localhost:port (bench.ts)
const benchPort = params.get('bench')
function startCam(): Camera {
  return { pos: [0.9, 0.35, -0.9], yaw: -0.5, pitch: -0.12 }
}
const state = {
  choice: CHOICES.find((c) => c.key === params.get('space')) ?? CHOICES[0],
  scene: Math.max(
    0,
    SCENES.findIndex((s) => s.id === params.get('contents')),
  ), // C: what's in the room
  cam: startCam(), // the flat camera
  frame: curved.START, // the curved camera
  hideHere: params.get('away') !== null, // O: leave the room you're in empty, and see only its copies
  fly: params.get('drift') !== null, // F: drift on its own until a hand takes over; off to start
  scale: 1, // the most pixels to draw per screen pixel; fewer when frames are slow (sharpness.ts)
  sharp: null as ReturnType<typeof sharpness> | null, // set on the first fit, from the screen's size
  // L, on the sphere: how many passes of π a ray makes, 1 or 2. At 2π it's back at the eye; further passes only
  // repeat what's seen
  laps: Math.min(2, Math.max(1, Number(params.get('laps') ?? 2) || 2)),
  // the knobs (knobs.ts): where each is set and where it has glided to; V lets them wander on their own
  knobs: knobsAtStart(knobStates()),
  wander: params.get('wander') !== null,
  // the scene's clocks, in seconds: they run at the speed knob, so turning it changes the pace, never the place
  clock: 0,
  flow: 0, // the neon patterns' clock: seconds at their flow, so turning the flow knob never jumps them
  stats: params.get('stats') !== null, // P: frames a second, GPU time and pixels drawn
  shown: params.get('clean') === null, // H: the panels; ?clean starts without them, as on the wall
}

// &k.<knob>=value in the address starts that knob there
function knobsAtStart(ks: ReturnType<typeof knobStates>) {
  for (const [key, value] of params) {
    const i = key.startsWith('k.') ? KNOBS.findIndex((k) => k.id === key.slice(2)) : -1
    if (i >= 0 && Number.isFinite(Number(value))) ks[i].set = ks[i].now = settingOf(KNOBS[i], Number(value))
  }
  return ks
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
if (SCENES[state.scene].id === 'sponge') {
  state.cam.pos = [0, 0, 0]
  state.frame = curved.START
}

const density = () => Math.min(window.devicePixelRatio, 2)
const fit = () => {
  // a big screen at high density starts on fewer pixels; the automatic sharpness takes it from there
  state.sharp ??= sharpness(startFor(canvas.clientWidth * canvas.clientHeight * density() ** 2, state.scale))
  // the screen at its own pixels; the scene at as many as the sharpness allows
  canvas.width = Math.round(canvas.clientWidth * density())
  canvas.height = Math.round(canvas.clientHeight * density())
  const level = Math.min(1, state.sharp.level)
  if (benchPort !== null) sizePicture(BENCH_SIZE.width, BENCH_SIZE.height)
  else sizePicture(Math.max(1, Math.round(canvas.width * level)), Math.max(1, Math.round(canvas.height * level)))
}
new ResizeObserver(fit).observe(canvas)

// ---- the knobs ----
const knob = (id: KnobId) => valueOf(KNOBS[knobIndex(id)], state.knobs[knobIndex(id)].now)
const lag = () => knob('lag')
const hueShift = () => knob('hueShift')
let knobFrames = 0
// T and U step a knob through a few set values, from wherever it is now
function nextPreset(id: KnobId, presets: number[]) {
  const i = knobIndex(id)
  const now = valueOf(KNOBS[i], state.knobs[i].set)
  const next = presets.find((v) => v > now + 1e-6) ?? presets[0]
  state.knobs[i].set = settingOf(KNOBS[i], next)
  showKnobs()
}
// the knobs this scene has, and those every scene has
const shownKnobs = () =>
  KNOBS.map((k, i) => ({ k, i })).filter(({ k }) => k.scene === 'all' || k.scene === SCENES[state.scene].id)
// G: the scene's next preset; its knobs glide there, so the scene morphs into it
let presetName = ''
function nextPresetOfScene() {
  const mine = PRESETS.filter((p) => p.scene === SCENES[state.scene].id)
  if (!mine.length) return
  const next = mine[(mine.findIndex((p) => p.name === presetName) + 1) % mine.length]
  presetName = next.name
  setPreset(next)
}
// M: the next grade, on any scene
let gradeName = ''
function nextGrade() {
  const next = GRADES[(GRADES.findIndex((p) => p.name === gradeName) + 1) % GRADES.length]
  gradeName = next.name
  setPreset(next)
}
function setPreset(preset: Preset) {
  for (const [id, v] of Object.entries(preset.values)) {
    const i = knobIndex(id)
    state.knobs[i].set = settingOf(KNOBS[i], v)
  }
  showKnobs()
}
function resetKnobs() {
  for (const { k, i } of shownKnobs()) state.knobs[i].set = settingOf(k, k.init)
  showKnobs()
}
const sliders = new Map<number, { input: HTMLInputElement; value: HTMLElement }>()
function buildKnobs() {
  knobPanel.replaceChildren()
  sliders.clear()
  const title = document.createElement('b')
  title.textContent = 'knobs'
  knobPanel.append(title)
  for (const { k, i } of shownKnobs()) {
    const row = document.createElement('label')
    const name = document.createElement('span')
    name.textContent = k.name
    const input = document.createElement('input')
    Object.assign(input, { type: 'range', min: '0', max: '1', step: '0.001' })
    input.value = String(state.knobs[i].set)
    input.addEventListener('input', () => (state.knobs[i].set = Number(input.value)))
    // let go: the keys fly again
    input.addEventListener('change', () => input.blur())
    const value = document.createElement('i')
    row.append(name, input, value)
    knobPanel.append(row)
    sliders.set(i, { input, value })
  }
  showKnobs()
}
// the sliders show where each knob is set, and beside it what it is now (gliding or wandering, not quite the same)
function showKnobs() {
  knobPanel.hidden = !state.shown
  for (const [i, { input, value }] of sliders) {
    if (document.activeElement !== input) input.value = String(state.knobs[i].set)
    const v = valueOf(KNOBS[i], state.knobs[i].now)
    value.textContent = Math.abs(v) < 0.1 && v !== 0 ? v.toFixed(3) : v.toFixed(2)
  }
}

const held = new Set<string>()
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase()
  const pick = CHOICES.find((c) => c.key === k)
  if (pick) {
    const was = state.choice.space
    state.choice = pick
    if (pick.space && pick.space !== was) restart()
  } else if (k === 'c') {
    state.scene = (state.scene + 1) % SCENES.length
    // into the sponge: to the room's centre, where its tunnels cross, so you're not inside the solid
    if (inSponge()) {
      state.cam.pos = [0, 0, 0]
      walkDir = [0, 0, 1]
      state.frame = curved.START
    }
    buildKnobs()
  } else if (k === 'l') state.laps = state.laps === 1 ? 2 : 1
  else if (k === 't') nextPreset('lag', LAGS)
  else if (k === 'u') nextPreset('hueShift', HUES)
  else if (k === 'v') state.wander = !state.wander
  else if (k === 'r') resetKnobs()
  else if (k === 'g') nextPresetOfScene()
  else if (k === 'm') nextGrade()
  else if (k === 'o') state.hideHere = !state.hideHere
  else if (k === 'f') state.fly = !state.fly
  else if (k === 'h') state.shown = !state.shown
  else if (k === 'p') state.stats = !state.stats
  else if (k === '[' || k === ']') {
    state.scale = Math.min(1, Math.max(0.25, state.scale + (k === ']' ? 0.25 : -0.25)))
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
    1 rhombic dodecahedral · 2 truncated octahedral · 3 Poincaré · 4 mirrored dodecahedron · 5 Seifert–Weber<br>
    6 half turn · 7 quarter turn · 8 third turn · 9 sixth turn<br>
    C what's inside: ${SCENES[state.scene].name}${
      PRESETS.some((p) => p.scene === SCENES[state.scene].id)
        ? ` · G next preset${presetName ? ` (now ${presetName})` : ''}`
        : ''
    } · M grade${gradeName ? ` (now ${gradeName})` : ''}<br>
    T time shift: ${lag() > 1e-4 ? `${share(lag())} of the ${PERIOD} s cycle a room (${(lag() * PERIOD).toFixed(2)} s)` : 'off'} · U hue shift: ${hueShift() > 1e-4 ? `${share(hueShift())} turn a room` : 'off'}${state.choice.space?.k === 1 ? ` · L passes round the sphere: ${state.laps}` : ''}<br>
    drag to look · W A S D to move · space / shift up and down · F ${state.fly ? 'stop drifting' : 'drift'}<br>
    O ${state.hideHere ? 'fill the room you’re in' : 'empty the room you’re in'} · [ ] sharpness (${state.scale}${drawn()}) · P speed · Enter full screen · H hide this<br>
    knobs, right: V ${state.wander ? 'hold them still' : 'let them wander'} · R reset this scene's${stats()}`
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
  speed.text = `${fps.toFixed(0)} frames a second · GPU ${g} a frame · drawing ${picture.width}×${picture.height}, shown at ${canvas.width}×${canvas.height}`
  Object.assign(speed, { frames: 0, gpu: 0, gpuFrames: 0, since: t })
  if (state.stats) show()
}
show()

// the walk through the sponge (walk.ts): which way it's flying down the tunnels
let walkDir: WalkVec = [0, 0, 1]
const inSponge = () => SCENES[state.scene].id === 'sponge'
function walkSponge(dt: number, t: number) {
  const cam = state.cam
  const cell = flatFurnished(state.choice.flat!).cell
  const step = stepWalk(cam.pos as WalkVec, walkDir, cell, 0.5 * knob('speed') * dt, dt, Math.random)
  cam.pos = step.pos
  walkDir = step.dir
  // look the way it's going, glancing about as it goes, so the side tunnels come into view
  if (!dragging) {
    const aimYaw = walkDir[1] === 0 ? Math.atan2(walkDir[0], walkDir[2]) : cam.yaw
    const yawAim = aimYaw + Math.sin(t * 0.13) * 0.45
    const by = Math.atan2(Math.sin(yawAim - cam.yaw), Math.cos(yawAim - cam.yaw))
    const k = 1 - Math.exp(-1.2 * dt)
    cam.yaw += by * k
    cam.pitch += (walkDir[1] * 1.25 + Math.sin(t * 0.09) * 0.25 - cam.pitch) * k
  }
}

function moveFlat(dt: number, t: number) {
  const cam = state.cam
  const walking = state.fly && held.size === 0 && inSponge()
  if (walking) walkSponge(dt, t)
  else if (state.fly && held.size === 0 && !dragging) {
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
  if (state.fly && held.size === 0 && !walking) go(forward, 0.45 * dt)
  // back into the room, turned as the glue turns it (only ever about the up axis: flat.ts)
  const home = crossFlat(state.choice.flat!, cam.pos as [number, number, number])
  cam.pos = home.pos
  const turned = yawOf(home.turn)
  cam.yaw += turned
  if (turned && walkDir[1] === 0) {
    const a = Math.atan2(walkDir[0], walkDir[2]) + turned
    walkDir = snapped([Math.sin(a), 0, Math.cos(a)])
  }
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
// point's own time. The room's axes tell it where the pillars cross the walls.
function drawContents(u: (name: string) => WebGLUniformLocation | null, room: Furnishing) {
  gl!.uniform1f(u('uHideHere'), state.hideHere ? 1 : 0)
  gl!.uniform1f(u('uLevel'), picture.width / canvas.width) // the drawn picture's pixels per screen pixel
  // a room is LAP room units across: the shader wants seconds a room unit
  gl!.uniform1f(u('uLag'), (lag() * PERIOD) / LAP)
  gl!.uniform1f(u('uHue'), hueShift() / LAP)
  gl!.uniform1fv(u('uKnob'), knobValues(state.knobs))
  gl!.uniform1f(u('uFlow'), wrap(state.flow))
  gl!.uniform1f(u('uFlowRate'), knob('speed') * knob('flow'))
  gl!.uniform4fv(
    u('uAxis'),
    room.axes.flatMap((a, i) => [...a, room.halves[i]]),
  )
  gl!.uniform1fv(u('uScrew'), room.screws)
  gl!.uniform1f(u('uMirror'), room.mirrored ? 1 : 0)
  gl!.uniform1f(u('uSpongeCell'), room.cell)
}
const flatFurnishings = new Map<FlatRoom, Furnishing>()
const flatFurnished = (r: FlatRoom) => flatFurnishings.get(r) ?? flatFurnishings.set(r, flatFurnish(r)).get(r)!
// the flat room's pillars, as the shader's two arrays (segmentsOf has the edges too, unused for now)
const flatLines = new Map<FlatRoom, { a: number[]; b: number[]; n: number }>()
function linesOf(r: FlatRoom) {
  let lines = flatLines.get(r)
  if (!lines) {
    const segs = segmentsOf(r).filter((s) => s.axis >= 0)
    lines = {
      a: segs.flatMap((s) => [...s.a, s.axis]),
      b: segs.flatMap((s) => [...s.w, s.len]),
      n: segs.length,
    }
    flatLines.set(r, lines)
  }
  return lines
}
const furnished = new Map<curved.Space, Furnishing>()
const furnishingOf = (s: curved.Space) => furnished.get(s) ?? furnished.set(s, furnish(s)).get(s)!

function drawFlat() {
  const { program, u } = programOf(FRAGMENT, 'flat')
  gl!.useProgram(program)
  const f = frameOf(state.cam)
  gl!.uniform2f(u('uRes'), picture.width, picture.height)
  gl!.uniform3fv(u('uPos'), state.cam.pos)
  gl!.uniformMatrix3fv(u('uView'), false, [...f.right, ...f.up, ...f.forward])
  gl!.uniform1f(u('uTime'), wrap(state.clock)) // everything repeats each cycle; this keeps the numbers small
  const room = state.choice.flat!
  gl!.uniform1i(u('uFaces'), Math.min(room.faces.length, MAX_FLAT_FACES))
  gl!.uniform4fv(
    u('uFace'),
    room.faces.flatMap((f) => [...f.normal, f.dist]),
  )
  const lines = linesOf(room)
  gl!.uniform4fv(u('uSegA'), lines.a)
  gl!.uniform4fv(u('uSegB'), lines.b)
  gl!.uniform1i(u('uSegs'), lines.n)
  // each face's turn, column after column
  gl!.uniformMatrix3fv(
    u('uTurn'),
    false,
    room.faces.flatMap((f) => {
      const m = glueTurnOf(f)
      return [0, 1, 2].flatMap((j) => [m[0][j], m[1][j], m[2][j]])
    }),
  )
  gl!.uniform1f(u('uTurned'), room.faces.some((f) => f.screw) ? 1 : 0)
  drawContents(u, flatFurnished(room))
}

function drawCurved(s: curved.Space) {
  const { program, u } = programOf(CURVED_FRAGMENT, 'curved')
  gl!.useProgram(program)
  const f = state.frame
  gl!.uniform2f(u('uRes'), picture.width, picture.height)
  gl!.uniformMatrix4fv(u('uCam'), false, [...f.right, ...f.up, ...f.forward, ...f.pos])
  gl!.uniform1f(u('uTime'), wrap(state.clock)) // everything repeats each cycle; this keeps the numbers small
  gl!.uniform1f(u('uK'), s.k)
  gl!.uniform1f(u('uSize'), s.inradius / Math.SQRT2)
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
  const lines = curvedLinesOf(s)
  gl!.uniform4fv(u('uLineA'), lines.a)
  gl!.uniform4fv(u('uLineU'), lines.u)
  gl!.uniform4fv(u('uLineR'), lines.r)
  gl!.uniform3fv(u('uLineMap0'), lines.map0)
  gl!.uniform3fv(u('uLineMap1'), lines.map1)
  gl!.uniform1i(u('uLines'), lines.n)
  drawContents(u, furnishingOf(s))
}

// the curved room's pillars, as the shader's arrays (linesOf has the edges too, unused for now)
const curvedLines = new Map<
  curved.Space,
  { a: number[]; u: number[]; r: number[]; map0: number[]; map1: number[]; n: number }
>()
function curvedLinesOf(sp: curved.Space) {
  let lines = curvedLines.get(sp)
  if (!lines) {
    const ls = curved.linesOf(sp).filter((l) => l.axis >= 0)
    // a point of the line, in the room's map (room units: the direction from O, at the true distance)
    const size = sp.inradius / Math.SQRT2
    const mapAt = (l: curved.Line, t: number) => {
      const x = [0, 1, 2, 3].map((i) => curved.C(t, sp.k) * l.a[i] + curved.S(t, sp.k) * l.u[i]) as curved.Vec4
      const r = curved.distance(x, curved.O, sp.k) / size
      const len = Math.hypot(x[0], x[1], x[2])
      return len > 1e-12 ? [x[0], x[1], x[2]].map((v) => (v / len) * r) : [0, 0, 0]
    }
    lines = {
      a: ls.flatMap((l) => l.a),
      u: ls.flatMap((l) => l.u),
      r: ls.flatMap((l) => [l.lo, l.hi, l.axis, 0]),
      map0: ls.flatMap((l) => mapAt(l, l.lo)),
      map1: ls.flatMap((l) => mapAt(l, l.hi)),
      n: ls.length,
    }
    curvedLines.set(sp, lines)
  }
  return lines
}

const timer = gpuTimer(gl)
let last = performance.now()
// ---- the bench (bench.ts) ----
// &scenes=neon,fractal benches only those scenes
const benchScenes = params.get('scenes')?.split(',')
const benchSpaces = params.get('spaces')?.split(',') // &spaces=3,4,5 benches only those spaces
const BENCH_RUNS = benchRuns(
  CHOICES.map((c) => c.key),
  SCENES.length,
).filter(
  (r) => (!benchScenes || benchScenes.includes(SCENES[r.scene].id)) && (!benchSpaces || benchSpaces.includes(r.space)),
)
let bench: BenchState | null = null
// every run starts the same: the same view, the knobs at their start, the clock at nought, nothing toggled on
function startRun(r: BenchRun) {
  state.choice = CHOICES.find((c) => c.key === r.space)!
  state.scene = r.scene
  state.cam = startCam()
  restart()
  state.knobs = knobsAtStart(knobStates())
  Object.assign(state, { fly: false, hideHere: false, wander: false, clock: 0, flow: 0 })
  buildKnobs()
  show()
}
function benchFrame(t: number, gpu: number[]) {
  if (!bench) {
    bench = newBench(t)
    startRun(BENCH_RUNS[0])
    return
  }
  const step = stepBench(bench, BENCH_RUNS, t, gpu, (r) => ({
    name: CHOICES.find((c) => c.key === r.space)!.name,
    sceneId: SCENES[r.scene].id,
  }))
  if (step === 'start') startRun(BENCH_RUNS[bench.run])
  if (step === 'done') void sendBench(bench)
}
async function sendBench(b: BenchState) {
  const info = gl!.getExtension('WEBGL_debug_renderer_info')
  const renderer = String(gl!.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl!.RENDERER))
  const report = {
    label: params.get('label') ?? '',
    renderer,
    size: BENCH_SIZE,
    at: new Date().toISOString(),
    results: b.results,
  }
  panel.hidden = false
  panel.innerHTML = `<b>bench done</b> · ${renderer}<br>${b.results
    .map((r) => `${r.space} ${r.sceneId}: ${r.gpuMs.toFixed(1)} ms`)
    .join(' · ')}`
  try {
    await fetch(`http://localhost:${benchPort}/`, { method: 'POST', body: JSON.stringify(report) })
    panel.innerHTML += '<br>sent'
  } catch (e) {
    panel.innerHTML += `<br>not sent: ${String(e)}`
  }
}

// ?wall: the wall piece's pace, 30 frames a second, with the sharpness aiming at the longer frame
const wall = params.get('wall') !== null
const aimGpu = wall ? WALL_GPU : TARGET_GPU
const aimFrame = wall ? 1 / WALL_FPS : TARGET_FRAME
requestAnimationFrame(function tick(now) {
  // on the wall, skip the screen's refreshes in between (a few ms early is fine: they come on the beat)
  if (wall && now - last < 1000 / WALL_FPS - 4) {
    requestAnimationFrame(tick)
    return
  }
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  const t = now / 1000
  stepKnobs(state.knobs, dt, t, state.wander)
  state.clock += dt * knob('speed')
  state.flow += dt * knob('speed') * knob('flow')
  if (state.wander || ++knobFrames % 10 === 0) showKnobs()
  // steer the sharpness by the GPU's own time where it's known, else by the time between frames
  const gpu = timer.done()
  measure(t, gpu)
  if (benchPort !== null) benchFrame(t, gpu)
  else if (state.sharp) {
    const was = state.sharp.level
    if (timer.available) for (const g of gpu) state.sharp = adapt(state.sharp, g, t, state.scale, aimGpu)
    else state.sharp = adapt(state.sharp, dt, t, state.scale, aimFrame)
    if (state.sharp.level !== was) {
      fit()
      show()
    }
  }
  const s = state.choice.space
  if (s) moveCurved(s, dt, t)
  else moveFlat(dt, t)
  timer.begin()
  gl.bindFramebuffer(gl.FRAMEBUFFER, picture.frame)
  gl.viewport(0, 0, picture.width, picture.height)
  if (s) drawCurved(s)
  else drawFlat()
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  post(picture, canvas, Object.fromEntries(POST_KNOBS.map((id) => [id, knob(id)])) as Look)
  timer.end()
  requestAnimationFrame(tick)
})
buildKnobs()

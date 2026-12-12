// Space: a page of its own, apart from Bermuda. You float inside a rhombic dodecahedral room whose faces are glued
// together, so looking out through any face you see the room again, and again, without end (lattice.ts).
import { frameOf, home, TWISTS, type Camera, type Twist } from './lattice'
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
const program = gl.createProgram()
gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX))
gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT))
gl.linkProgram(program)
if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'link failed')
gl.useProgram(program)
const u = (name: string) => gl.getUniformLocation(program, name)
const loc = {
  res: u('uRes'),
  pos: u('uPos'),
  view: u('uView'),
  time: u('uTime'),
  twist: u('uTwist'),
  edges: u('uEdges'),
}

const TWIST_NAMES: Record<Twist, string> = { 1: 'straight across', 2: 'half turn', 4: 'quarter turn' }
const state = {
  cam: { pos: [0.9, 0.35, -0.9], yaw: -0.5, pitch: -0.12 } as Camera,
  twist: 4 as Twist,
  edges: true,
  fly: true, // drift on its own until a hand takes over
  scale: 0.75, // pixels drawn per screen pixel
  shown: true,
}

// the size of what is drawn, a little under the screen's: marching rays is heavy
const fit = () => {
  const s = Math.min(window.devicePixelRatio, 2) * state.scale
  canvas.width = Math.round(canvas.clientWidth * s)
  canvas.height = Math.round(canvas.clientHeight * s)
}
new ResizeObserver(fit).observe(canvas)

const held = new Set<string>()
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase()
  if (k === '1' || k === '2' || k === '3') state.twist = TWISTS[Number(k) - 1]
  else if (k === 'e') state.edges = !state.edges
  else if (k === 'f') state.fly = !state.fly
  else if (k === 'h') state.shown = !state.shown
  else if (k === '[' || k === ']') {
    state.scale = Math.min(1.5, Math.max(0.25, state.scale + (k === ']' ? 0.25 : -0.25)))
    fit()
  } else if (k === 'enter')
    void (document.fullscreenElement ? document.exitFullscreen() : document.body.requestFullscreen())
  else held.add(k === ' ' ? 'space' : k)
  show()
})
addEventListener('keyup', (e) => held.delete(e.key === ' ' ? 'space' : e.key.toLowerCase()))
addEventListener('blur', () => held.clear())

// drag to look
let dragging = false
canvas.addEventListener('pointerdown', (e) => {
  dragging = true
  canvas.setPointerCapture(e.pointerId)
})
canvas.addEventListener('pointerup', () => (dragging = false))
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return
  state.cam.yaw += e.movementX * 0.004
  state.cam.pitch = Math.max(-1.5, Math.min(1.5, state.cam.pitch - e.movementY * 0.004))
})

function show() {
  panel.hidden = !state.shown
  panel.innerHTML = `<b>Rhombic dodecahedral space</b> · ${TWIST_NAMES[state.twist]}<br>
    1 straight · 2 half turn · 3 quarter turn — how the copies above and below are turned<br>
    drag to look · W A S D to move · space / shift up and down · F ${state.fly ? 'stop drifting' : 'drift'}<br>
    E edges ${state.edges ? 'off' : 'on'} · [ ] sharpness (${state.scale}) · Enter full screen · H hide this`
}
show()

let last = performance.now()
requestAnimationFrame(function tick(now) {
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  const t = now / 1000
  const cam = state.cam
  if (state.fly && held.size === 0 && !dragging) {
    // a slow wander: forward, the heading and tilt swaying
    cam.yaw += Math.sin(t * 0.11) * 0.12 * dt
    cam.pitch += (Math.sin(t * 0.07) * 0.35 - cam.pitch) * 0.2 * dt
  }
  const { right, forward } = frameOf(cam)
  const speed = 1.4 * dt
  const move = (dir: number[], by: number) => dir.forEach((x, i) => (cam.pos[i] += x * by))
  if (held.has('w') || held.has('arrowup')) move(forward, speed)
  if (held.has('s') || held.has('arrowdown')) move(forward, -speed)
  if (held.has('d') || held.has('arrowright')) move(right, speed)
  if (held.has('a') || held.has('arrowleft')) move(right, -speed)
  if (held.has('space')) move([0, 1, 0], speed)
  if (held.has('shift')) move([0, 1, 0], -speed)
  if (state.fly && held.size === 0) move(forward, 0.45 * dt)
  state.cam = home(cam, state.twist)

  const f = frameOf(state.cam)
  gl.viewport(0, 0, canvas.width, canvas.height)
  gl.uniform2f(loc.res, canvas.width, canvas.height)
  gl.uniform3fv(loc.pos, state.cam.pos)
  gl.uniformMatrix3fv(loc.view, false, [...f.right, ...f.up, ...f.forward])
  gl.uniform1f(loc.time, t)
  gl.uniform1f(loc.twist, state.twist)
  gl.uniform1f(loc.edges, state.edges ? 1 : 0)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  requestAnimationFrame(tick)
})

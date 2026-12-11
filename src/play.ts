// The controllers' defaults: what the X-Touch Mini (in MC mode) and the DJ2GO2 do out of the box, with nothing
// learned. A control a look or the app has learned does that instead.
//
// X-Touch Mini, on the side the knobs work on (A or B, picked by layer A and B):
//   knobs 1-8      zoom, spin, shape, density, hue, colour flow, lines, speed; a knob pushed puts its own back
//                  (shape and density are the look's macros, else its first level's scale and turn)
//   top row 1-8    looks 1-8
//   << and >>      the look before and after;  record  a walk step now;  stop  the look as it was
//   LOOP           its next preset;  play  pause or run (lit: running);  2nd  cut the fader to the other end
//   MC             the walk on or off (walk.ts; lit: walking);  fader  the A/B fader
// DJ2GO2, deck 1 on A and deck 2 on B, each touching its own side alone:
//   crossfader     the A/B fader;  pitch fader  the deck's speed (deck.ts), 1x in the middle, 1/4x to 4x
//   jog wheel      spun on, the deck faster; spun back, slower and then backwards, as fast as it is spun;
//                  a hand on its top holds the deck, to scratch it
//   play           the next look (lit: the deck the crossfader favours);  cue  the look as it was (lit: the
//                  deck playing backwards)
//   sync           its next preset;  pads 1-4  its presets 1-4;  load 1 and 2  a random look onto the deck
//   PFL            the X-Touch's knobs onto this deck (lit: they are)
import type { Deck } from './deck'
import { DJ2GO2, JOG_STEP, keyOf, KNOB_STEP, XTOUCH, type Message } from './midi'
import { setKnob, setMacro, update } from './motion'
import { clamp, hardRange, PERIOD, kindOf, resolve, type Address, type Scene } from './scene'
import type { Side } from './ui/Picture'

export { DJ2GO2, XTOUCH }

// A knob's turn: on a macro of the look, if it has the one named, else on a knob of the look (each click a step,
// or a factor for one that spans scales), or on the app's speed (bpm).
export type Nudge = {
  name: string
  macro?: string
  address?: (s: Scene) => Address
  step?: number // added each click
  factor?: number // multiplied each click
}
export const MACRO_STEP = 1 / 40 // a macro's share a click
const macroOf = (scene: Scene, n: Nudge) => (n.macro ? scene.macros.find((m) => m.id === n.macro) : undefined)
const first = (s: Scene) => `levels[${s.levels[0].id}]`
export const NUDGES: Nudge[] = [
  { name: 'zoom', address: () => 'frame.zoom', factor: 1.04 },
  { name: 'spin', address: () => 'frame.turn', step: 4 },
  { name: 'shape', macro: 'shape', address: (s) => `${first(s)}.affine.scale`, factor: 1.02 },
  { name: 'density', macro: 'density', address: (s) => `${first(s)}.affine.turn`, step: 3 },
  { name: 'hue', address: () => 'palette.hue', step: 4 },
  { name: 'colour flow', address: () => 'palette.time', step: 0.04 },
  { name: 'lines', address: () => 'line.width', factor: 1.08 },
  { name: 'speed', factor: 1.03 },
]
export const SPEED = 7 // the speed knob's place
export const BPM: [number, number] = [10, 300]
export const BPM_HOME = 60
const PITCH_SPEED = 4 // a pitch fader at an end plays its deck this much faster, or slower
const PITCH_DEAD = 0.04 // the share either side of a pitch fader's middle that keeps the deck at 1x

export type Action =
  | { nudge: number; clicks: number; side?: Side }
  | { home: number; side?: Side } // a knob back to the look's own
  | { look: 'next' | 'previous' | 'random' | number; side?: Side }
  | { preset: 'next' | number; side?: Side }
  | { restore: true; side?: Side } // the look as it was
  | { jog: number; side: Side } // clicks, on the deck's speed
  | { pitch: number; side: Side } // the deck's own speed
  | { touch: boolean; side: Side } // a hand on the jog wheel's top
  | { fader: number }
  | { cut: true }
  | { pause: true }
  | { walk: 'toggle' | 'step' | 'back' }
  | { knobs: Side }

// side left out: the side the knobs work on

// The X-Touch Mini's buttons in MC mode, as twinky names them
const XT_PUSH = 0x20
const XT_TOP = [0x59, 0x5a, 0x28, 0x29, 0x2a, 0x2b, 0x2c, 0x2d]
const XT = { layerA: 0x54, layerB: 0x55, loop: 0x56, mc: 0x57, second: 0x58, back: 0x5b, forward: 0x5c }
const XT2 = { stop: 0x5d, play: 0x5e, record: 0x5f }
// The DJ2GO2's
const DJ = { play: 0x00, cue: 0x01, sync: 0x02, pfl: 0x1b, touch: 0x50, pads: 0x14, loads: [0x02, 0x03], xfader: 0x08 }
const DJ_PITCH = 0x09
const DJ_JOG = 0x06

const deck = (channel: number): Side | undefined => (channel === 1 ? 'a' : channel === 2 ? 'b' : undefined)

// What a known controller's message does by default, or undefined.
export function defaultAction(m: Message): Action | undefined {
  if (m.surface === XTOUCH) {
    if (m.kind === 'cc' && m.channel === 1 && m.number >= 0x10 && m.number < 0x18 && m.delta !== undefined)
      return { nudge: m.number - 0x10, clicks: Math.round(m.delta / KNOB_STEP) }
    if (m.kind === 'cc' && m.channel === 9) return { fader: m.value }
    if (m.kind !== 'note' || m.channel !== 1) return
    const n = m.number
    if (n >= XT_PUSH && n < XT_PUSH + 8) return { home: n - XT_PUSH }
    if (XT_TOP.includes(n)) return { look: XT_TOP.indexOf(n) }
    if (n === XT.layerA) return { knobs: 'a' }
    if (n === XT.layerB) return { knobs: 'b' }
    if (n === XT.back) return { look: 'previous' }
    if (n === XT.forward) return { look: 'next' }
    if (n === XT2.record) return { walk: 'step' }
    if (n === XT2.stop) return { restore: true }
    if (n === XT.loop) return { preset: 'next' }
    if (n === XT2.play) return { pause: true }
    if (n === XT.second) return { cut: true }
    if (n === XT.mc) return { walk: 'toggle' }
    return
  }
  if (m.surface === DJ2GO2) {
    const side = deck(m.channel)
    if (m.kind === 'cc') {
      if (m.channel === 16 && m.number === DJ.xfader) return { fader: m.value }
      if (side && m.number === DJ_JOG && m.delta !== undefined) return { jog: Math.round(m.delta / JOG_STEP), side }
      if (side && m.number === DJ_PITCH) {
        // pulled down (its top value), faster
        const share = (m.value - 0.5) * 2
        const off = Math.abs(share) < PITCH_DEAD ? 0 : (share - Math.sign(share) * PITCH_DEAD) / (1 - PITCH_DEAD)
        return { pitch: PITCH_SPEED ** off, side }
      }
      return
    }
    // the jog wheel's top, touched and let go; every other button acts on its press
    if (side && m.number === DJ.touch) return { touch: m.value > 0, side }
    if (m.value === 0) return
    if (m.channel === 16 && DJ.loads.includes(m.number))
      return { look: 'random', side: DJ.loads.indexOf(m.number) === 0 ? 'a' : 'b' }
    const pads = m.channel === 5 ? 'a' : m.channel === 6 ? 'b' : undefined
    if (pads && m.number >= DJ.pads && m.number < DJ.pads + 4) return { preset: m.number - DJ.pads, side: pads }
    if (!side) return
    if (m.number === DJ.play) return { look: 'next', side }
    if (m.number === DJ.cue) return { restore: true, side }
    if (m.number === DJ.sync) return { preset: 'next', side }
    if (m.number === DJ.pfl) return { knobs: side }
  }
}

// A knob turned by clicks: stepped, or scaled, inside its hard range; one that comes round wraps.
export function nudge(scene: Scene, n: Nudge, clicks: number): Scene {
  const m = macroOf(scene, n)
  if (m) return update(scene, (d) => setMacro(d, m.id, clamp(m.value + clicks * MACRO_STEP, [0, 1])))
  const address = n.address!(scene)
  const knob = resolve(scene, address)
  if (!knob) return scene
  const [lo, hi] = hardRange(address)
  let v = n.factor ? knob.value * n.factor ** clicks : knob.value + n.step! * clicks
  const period = PERIOD[kindOf(address)]
  v = period ? ((((v - lo) % (hi - lo)) + (hi - lo)) % (hi - lo)) + lo : clamp(v, [lo, hi])
  return setKnob(scene, address, v)
}

// The app's speed turned by clicks.
export const nudgeBpm = (bpm: number, clicks: number) =>
  Math.round(clamp(bpm * NUDGES[SPEED].factor! ** clicks, BPM) * 10) / 10

// A knob put back to the look's own (home), as it stands in its bank.
export function homeKnob(scene: Scene, home: Scene | undefined, n: Nudge): Scene {
  const m = macroOf(scene, n)
  const ownMacro = home && macroOf(home, n)
  if (m) return ownMacro ? update(scene, (d) => setMacro(d, m.id, ownMacro.value)) : scene
  const address = n.address!(scene)
  const own = home && resolve(home, address)
  return own ? setKnob(scene, address, own.value) : scene
}

// Where a knob sits, 0 to 1, for its ring: on a log scale for one that scales.
function place(scene: Scene, n: Nudge, bpm: number): number {
  const m = macroOf(scene, n)
  if (m) return m.value
  if (!n.address) return Math.log(bpm / BPM[0]) / Math.log(BPM[1] / BPM[0])
  const address = n.address(scene)
  const knob = resolve(scene, address)
  if (!knob) return 0
  const [lo, hi] = hardRange(address)
  if (n.factor && lo > 0) return clamp(Math.log(knob.value / lo) / Math.log(hi / lo), [0, 1])
  return clamp((knob.value - lo) / (hi - lo), [0, 1])
}

export type Shown = {
  pair: Record<Side, Scene>
  side: Side // the knobs'
  fader: number
  bpm: number
  running: boolean
  walking: boolean
  looks: Scene[]
  presets: Record<Side, number>
  decks: Record<Side, Deck>
}

// What the controllers show by default, as echoes() gives it (the bytes any controller would take, which each
// surface puts in its own terms), keyed for one surface alone: `${surface}|${key}`.
export function defaultLights(s: Shown): Map<string, number[]> {
  const out = new Map<string, number[]>()
  const xt = (bytes: number[]) =>
    out.set(`${XTOUCH}|${keyOf(bytes[0] >= 0xb0 ? 'cc' : 'note', (bytes[0] & 0x0f) + 1, bytes[1])}`, bytes)
  const dj = (bytes: number[]) => out.set(`${DJ2GO2}|${keyOf('note', (bytes[0] & 0x0f) + 1, bytes[1])}`, bytes)
  const lit = (on: boolean) => (on ? 1 : 0)
  const scene = s.pair[s.side]
  NUDGES.forEach((n, k) => xt([0xb0, 0x10 + k, Math.round(place(scene, n, s.bpm) * 127)]))
  XT_TOP.forEach((note, i) => xt([0x90, note, lit(s.looks[i]?.name === scene.name)]))
  xt([0x90, XT.layerA, lit(s.side === 'a')])
  xt([0x90, XT.layerB, lit(s.side === 'b')])
  xt([0x90, XT2.play, lit(s.running)])
  xt([0x90, XT.mc, lit(s.walking)])
  for (const [channel, side] of [
    [0, 'a'],
    [1, 'b'],
  ] as const) {
    dj([0x90 | channel, DJ.play, lit(s.fader < 0.5 === (side === 'a'))])
    dj([0x90 | channel, DJ.pfl, lit(s.side === side)])
    dj([0x90 | channel, DJ.cue, lit(s.decks[side].rate < 0)])
    for (let p = 0; p < 4; p++) dj([0x94 + channel, DJ.pads + p, lit(s.presets[side] === p)])
  }
  return out
}

// The lights to send: what learned controls show, and the defaults on every control nothing learned.
export function withDefaults(learned: Map<string, number[]>, defaults: Map<string, number[]>) {
  const out = new Map(learned)
  for (const [key, bytes] of defaults) if (!learned.has(key.slice(key.indexOf('|') + 1))) out.set(key, bytes)
  return out
}

// What each known controller does by default, for the MIDI block.
export const HELP: Record<string, string[]> = {
  [XTOUCH]: [
    "knobs: zoom · spin · shape · density · hue · colour flow · lines · speed (push: back to the look's own)",
    'top row: looks 1-8 · fader: A/B',
    '<< >>: look before, after · record: a walk step now · stop: the look as it was',
    'LOOP: next preset · play: pause · 2nd: cut A/B · MC: the walk on or off',
    'layer A, B: which side the knobs and buttons play',
  ],
  [DJ2GO2]: [
    'deck 1 plays A, deck 2 plays B · crossfader: A/B',
    'jog: spin on to speed up, back to slow down and reverse · touch its top to hold and scratch',
    "pitch: the deck's speed, 1/4x to 4x (middle: 1x) · cue lights while it plays backwards",
    'play: next look · cue: the look as it was · sync: next preset · pads: presets 1-4',
    "load 1, 2: a random look onto the deck · PFL: the X-Touch's knobs onto the deck",
  ],
}

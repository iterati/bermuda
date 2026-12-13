// The knobs: everything about the scenes that can be turned while they play. Each knob is a setting from 0 to 1,
// which is what a slider gives now and a MIDI controller will give later, mapped to the real value the shader
// wants (min to max, along a curve where small values need fine control).
//
// Nothing jumps: the value shown glides towards the setting, and with wander on, the setting itself drifts round
// where it was put, each knob at its own slow, unrelated pace. Anything that sets a speed advances a clock
// (main.ts), so turning it changes the pace, never the place.
export type KnobScene = 'all' | 'fractal' | 'swarm' | 'neon'
export type Knob = {
  id: string
  scene: KnobScene
  name: string
  min: number
  max: number
  init: number // the real value it starts at
  power?: number // the curve from setting to value: value = min + (max − min)·setting^power
}

export const KNOBS: Knob[] = [
  { id: 'speed', scene: 'all', name: 'speed', min: 0, max: 3, init: 1, power: 1.5 },
  {
    id: 'lag',
    scene: 'all',
    name: 'time shift (share of the cycle a room)',
    min: 0,
    max: 0.5,
    init: 1 / 128,
    power: 3,
  },
  { id: 'hueShift', scene: 'all', name: 'hue shift (turn a room)', min: 0, max: 1 / 6, init: 1 / 24, power: 2 },

  { id: 'foldA', scene: 'fractal', name: 'fold one', min: -1.2, max: 1.2, init: 0.3 },
  { id: 'foldB', scene: 'fractal', name: 'fold two', min: -1.2, max: 1.2, init: 0 },
  { id: 'foldDrift', scene: 'fractal', name: 'folds drifting', min: 0, max: 2, init: 1 },
  { id: 'pushX', scene: 'fractal', name: 'push one', min: 0.3, max: 1.6, init: 1 },
  { id: 'pushY', scene: 'fractal', name: 'push two', min: 0, max: 1.2, init: 0.55 },
  { id: 'pushZ', scene: 'fractal', name: 'push three', min: 0, max: 1.2, init: 0.3 },
  { id: 'grow', scene: 'fractal', name: 'growth (lacy ↔ dense)', min: 3.2, max: 1.5, init: 2 },
  { id: 'puff', scene: 'fractal', name: 'puff', min: 0.8, max: 2.4, init: 1.6 },
  { id: 'zoom', scene: 'fractal', name: 'size', min: 2.6, max: 1.3, init: 1.7 },
  { id: 'fractalHue', scene: 'fractal', name: 'colour', min: 0, max: 1, init: 0 },
  { id: 'fractalBand', scene: 'fractal', name: 'colour range', min: 0, max: 0.6, init: 0.12 },
  // the fold machine: each fold's stages, each from off (0) to on (1), so one fractal morphs into another
  { id: 'mirrorX', scene: 'fractal', name: 'mirror x', min: 0, max: 1, init: 1 },
  { id: 'mirrorY', scene: 'fractal', name: 'mirror y', min: 0, max: 1, init: 1 },
  { id: 'mirrorZ', scene: 'fractal', name: 'mirror z', min: 0, max: 1, init: 1 },
  { id: 'sort', scene: 'fractal', name: 'sort (all ways alike)', min: 0, max: 1, init: 1 },
  { id: 'boxFold', scene: 'fractal', name: 'box fold', min: 0, max: 1, init: 0 },
  { id: 'ballFold', scene: 'fractal', name: 'ball fold', min: 0, max: 1, init: 0 },
  // what it's built of: balls, blocks, beams
  { id: 'block', scene: 'fractal', name: 'blocks', min: 0, max: 1, init: 0 },
  { id: 'beams', scene: 'fractal', name: 'beams', min: 0, max: 1, init: 0 },

  { id: 'sparks', scene: 'swarm', name: 'sparks', min: 0.25, max: 4, init: 4 },
  { id: 'sparkSize', scene: 'swarm', name: 'size', min: 0.4, max: 3, init: 1 },
  { id: 'spread', scene: 'swarm', name: 'spread', min: 0.15, max: 1, init: 1 },
  { id: 'twirl', scene: 'swarm', name: 'twirl', min: -2, max: 2, init: 1 },
  { id: 'sparkHue', scene: 'swarm', name: 'colour', min: 0, max: 1, init: 0 },
  { id: 'sparkRange', scene: 'swarm', name: 'colour range', min: 0, max: 1, init: 1 },

  { id: 'pulses', scene: 'neon', name: 'pulses a room', min: 0, max: 6, init: 2 },
  { id: 'pulseSharp', scene: 'neon', name: 'pulse sharpness', min: 1, max: 12, init: 3 },
  { id: 'thick', scene: 'neon', name: 'thickness', min: 0.006, max: 0.14, init: 0.045, power: 1.6 },
  { id: 'glow', scene: 'neon', name: 'glow', min: 0, max: 3, init: 1 },
  { id: 'shapes', scene: 'neon', name: 'shapes', min: 0, max: 1.6, init: 1 },
  { id: 'neonHue', scene: 'neon', name: 'colour', min: 0, max: 1, init: 0 },
  { id: 'neonRun', scene: 'neon', name: 'colours down a pillar', min: 0, max: 3, init: 1 },
  { id: 'reach', scene: 'neon', name: 'how far it shows', min: 0.6, max: 0.08, init: 0.3 },
  // the pillars' patterns: bands, a Truchet tree, a Kali fold, and between two, both mixed
  { id: 'pattern', scene: 'neon', name: 'pattern (bands · tiles · folds)', min: 0, max: 2, init: 1 },
  { id: 'detail', scene: 'neon', name: 'pattern detail', min: 0, max: 4, init: 2 },
  { id: 'cells', scene: 'neon', name: 'pattern cells round', min: 1, max: 8, init: 3 },
  { id: 'flow', scene: 'neon', name: 'pattern flow (rooms a cycle)', min: -4, max: 4, init: 1 },

  // the room's edges, in every scene: in neon they're neon too
  { id: 'edges', scene: 'all', name: 'edges', min: 0, max: 1.5, init: 0 },
  { id: 'edgeThick', scene: 'all', name: 'edge thickness', min: 0.004, max: 0.06, init: 0.014, power: 1.6 },
]
export type KnobId = (typeof KNOBS)[number]['id']

// Presets: a few settings of a scene's knobs. Picking one sets them, and the knobs glide there, so it's a morph.
export type Preset = { name: string; scene: KnobScene; values: Record<string, number> }
export const PRESETS: Preset[] = [
  {
    name: 'coral',
    scene: 'fractal',
    values: {
      mirrorX: 1,
      mirrorY: 1,
      mirrorZ: 1,
      sort: 1,
      boxFold: 0,
      ballFold: 0,
      block: 0,
      beams: 0,
      grow: 2,
      puff: 1.6,
      pushX: 1,
      pushY: 0.55,
      pushZ: 0.3,
      foldA: 0.3,
      foldB: 0,
      zoom: 1.7,
    },
  },
  {
    name: 'citadel',
    scene: 'fractal',
    values: {
      mirrorX: 1,
      mirrorY: 1,
      mirrorZ: 1,
      sort: 1,
      boxFold: 0,
      ballFold: 0,
      block: 1,
      beams: 0,
      grow: 2.3,
      puff: 1.1,
      pushX: 1,
      pushY: 0.4,
      pushZ: 0.15,
      foldA: 0.08,
      foldB: 0.04,
      zoom: 1.6,
    },
  },
  {
    name: 'sponge',
    scene: 'fractal',
    values: {
      mirrorX: 1,
      mirrorY: 1,
      mirrorZ: 1,
      sort: 1,
      boxFold: 0,
      ballFold: 0,
      block: 0.35,
      beams: 0.9,
      grow: 3,
      puff: 1.2,
      pushX: 1.2,
      pushY: 1.2,
      pushZ: 0.6,
      foldA: 0,
      foldB: 0,
      zoom: 1.5,
    },
  },
  {
    name: 'box and ball',
    scene: 'fractal',
    values: {
      mirrorX: 0,
      mirrorY: 0,
      mirrorZ: 0,
      sort: 0,
      boxFold: 1,
      ballFold: 1,
      block: 0.6,
      beams: 0,
      grow: 2.1,
      puff: 1.3,
      pushX: 0.9,
      pushY: 0.5,
      pushZ: 0.7,
      foldA: 0.5,
      foldB: -0.4,
      zoom: 2.2,
    },
  },
  {
    name: 'spires',
    scene: 'fractal',
    values: {
      mirrorX: 1,
      mirrorY: 0,
      mirrorZ: 0.4,
      sort: 0.3,
      boxFold: 0.3,
      ballFold: 0,
      block: 0.7,
      beams: 0.2,
      grow: 2.2,
      puff: 1.2,
      pushX: 1,
      pushY: 1.1,
      pushZ: 0.2,
      foldA: 0.7,
      foldB: 0.25,
      zoom: 1.8,
    },
  },
]

export const valueOf = (k: Knob, setting: number) =>
  k.min + (k.max - k.min) * Math.min(1, Math.max(0, setting)) ** (k.power ?? 1)
export const settingOf = (k: Knob, value: number) =>
  Math.min(1, Math.max(0, (value - k.min) / (k.max - k.min))) ** (1 / (k.power ?? 1))

// A knob's state: where it's set, where it is (gliding there), and its wander's own pace.
export type KnobState = { set: number; now: number; rate: number; phase: number }
export const knobStates = (): KnobState[] =>
  KNOBS.map((k, i) => {
    const s = settingOf(k, k.init)
    // paces in no simple ratio to one another, so the drifts never line up
    return { set: s, now: s, rate: 0.021 + 0.013 * ((i * 0.618034) % 1), phase: i * 2.399 }
  })

export const GLIDE = 3 // how fast a knob catches up with its setting, per second: most of the way in a second
export const WANDER = 0.18 // how far either way a knob wanders from its setting

// one frame: each knob glides towards its setting (or round it, wandering), dt seconds on, at time t
export function stepKnobs(states: KnobState[], dt: number, t: number, wander: boolean) {
  const k = 1 - Math.exp(-GLIDE * dt)
  for (const s of states) {
    const aim = wander ? Math.min(1, Math.max(0, s.set + WANDER * Math.sin(t * s.rate * 2 * Math.PI + s.phase))) : s.set
    s.now += (aim - s.now) * k
  }
}

export const knobValues = (states: KnobState[]) => KNOBS.map((k, i) => valueOf(k, states[i].now))
export const knobIndex = (id: KnobId) => KNOBS.findIndex((k) => k.id === id)

// what the shader reads: uKnob, and a name for each
export const KNOB_GLSL = `uniform float uKnob[${KNOBS.length}];
${KNOBS.map((k, i) => `#define K_${k.id.replace(/[A-Z]/g, (c) => '_' + c).toUpperCase()} uKnob[${i}]`).join('\n')}
`

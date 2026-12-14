// The knobs: everything about the scenes that can be turned while they play. Each knob is a setting from 0 to 1,
// which is what a slider gives now and a MIDI controller will give later, mapped to the real value the shader
// wants (min to max, along a curve where small values need fine control).
//
// Nothing jumps: the value shown glides towards the setting, and with wander on, the setting itself drifts round
// where it was put, each knob at its own slow, unrelated pace. Anything that sets a speed advances a clock
// (main.ts), so turning it changes the pace, never the place.
export type KnobScene = 'all' | 'fractal' | 'neon' | 'sponge'
export type Knob = {
  id: string
  scene: KnobScene
  name: string
  min: number
  max: number
  init: number // the real value it starts at
  power?: number // the curve from setting to value: value = min + (max − min)·setting^power
  // how much of WANDER it wanders (1 if not given). The time shift doesn't: every room further away is that much
  // further back in time, so a small drift in it scrubs far rooms back and forth through seconds of their time;
  // the hue shift likewise spins far rooms' colours. Both stay where they're put.
  wander?: number
  // set at either end, it stays there: wandering off an end would work out something more (the architecture
  // knob between its ends works out both the folds and the building). Near an end, it wanders only to the end.
  endsStay?: boolean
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
    wander: 0,
  },
  {
    id: 'hueShift',
    scene: 'all',
    name: 'hue shift (turn a room)',
    min: 0,
    max: 1 / 6,
    init: 1 / 24,
    power: 2,
    wander: 0,
  },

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
  // fog: further copies fade sooner, and a ray stops once they're too faint to show (the far ones are only specks)
  {
    id: 'fractalFog',
    scene: 'fractal',
    name: 'how far it shows (far ↔ near)',
    min: 0.06,
    max: 0.5,
    init: 0.18,
    power: 1.5,
  },
  { id: 'fractalBand', scene: 'fractal', name: 'colour range', min: 0, max: 0.6, init: 0.12 },
  // the fold machine: each fold's stages, each from off (0) to on (1), so one fractal morphs into another
  { id: 'mirrorX', scene: 'fractal', name: 'mirror x', min: 0, max: 1, init: 1 },
  { id: 'mirrorY', scene: 'fractal', name: 'mirror y', min: 0, max: 1, init: 1 },
  { id: 'mirrorZ', scene: 'fractal', name: 'mirror z', min: 0, max: 1, init: 1 },
  { id: 'sort', scene: 'fractal', name: 'sort (all ways alike)', min: 0, max: 1, init: 1 },
  // what it's built of: balls, blocks, beams
  { id: 'block', scene: 'fractal', name: 'blocks', min: 0, max: 1, init: 0 },
  { id: 'beams', scene: 'fractal', name: 'beams', min: 0, max: 1, init: 0 },
  // the building (a Menger sponge, loosened), and the knob that morphs the folds into it
  {
    id: 'architecture',
    scene: 'fractal',
    name: 'architecture (folds ↔ building)',
    min: 0,
    max: 1,
    init: 0,
    endsStay: true,
  },
  { id: 'windows', scene: 'fractal', name: 'windows', min: 0.4, max: 1.5, init: 1 },
  { id: 'holesSide', scene: 'fractal', name: 'holes through the sides', min: 0, max: 1, init: 1 },
  { id: 'holesUp', scene: 'fractal', name: 'shafts down', min: 0, max: 1, init: 1 },
  { id: 'storey', scene: 'fractal', name: 'storeys', min: 1, max: 3, init: 1 },
  { id: 'setback', scene: 'fractal', name: 'setbacks', min: 0, max: 1, init: 0 },
  { id: 'levels', scene: 'fractal', name: 'levels', min: 1, max: 4, init: 3 },
  { id: 'shift', scene: 'fractal', name: 'shift each level', min: 0, max: 1, init: 0 },
  { id: 'twist', scene: 'fractal', name: 'turn each level', min: -1, max: 1, init: 0 },

  // the sponge: how open it is (a third is Menger's own), how many levels, how far you see, its colours
  { id: 'open', scene: 'sponge', name: 'openness (Menger ↔ lattice)', min: 1 / 3, max: 0.16, init: 0.24 },
  { id: 'spongeLevels', scene: 'sponge', name: 'levels', min: 1, max: 5, init: 4 },
  { id: 'spongeFog', scene: 'sponge', name: 'depth (far ↔ near)', min: 0.04, max: 0.6, init: 0.2, power: 1.5 },
  { id: 'spongeHue', scene: 'sponge', name: 'colour', min: 0, max: 1, init: 0.55 },
  { id: 'spongeBand', scene: 'sponge', name: 'colour range, level to level', min: 0, max: 0.4, init: 0.2 },

  { id: 'pulses', scene: 'neon', name: 'pulses a room', min: 0, max: 6, init: 2 },
  { id: 'pulseSharp', scene: 'neon', name: 'pulse sharpness', min: 1, max: 12, init: 3 },
  { id: 'thick', scene: 'neon', name: 'thickness', min: 0.006, max: 0.14, init: 0.045, power: 1.6 },
  { id: 'glow', scene: 'neon', name: 'glow', min: 0, max: 3, init: 0.5 }, // low: the bloom glows too
  { id: 'shapes', scene: 'neon', name: 'shapes', min: 0, max: 1.6, init: 1 },
  { id: 'neonHue', scene: 'neon', name: 'colour', min: 0, max: 1, init: 0 },
  { id: 'neonRun', scene: 'neon', name: 'colours down a pillar', min: 0, max: 3, init: 1 },
  { id: 'reach', scene: 'neon', name: 'how far it shows', min: 0.6, max: 0.08, init: 0.3 },
  // the pillars' patterns: bands, a Truchet tree, a Kali fold, and between two, both mixed
  { id: 'pattern', scene: 'neon', name: 'pattern (bands · tiles · folds)', min: 0, max: 2, init: 1 },
  { id: 'detail', scene: 'neon', name: 'pattern detail', min: 0, max: 4, init: 2 },
  { id: 'cells', scene: 'neon', name: 'pattern cells round', min: 1, max: 8, init: 3 },
  { id: 'flow', scene: 'neon', name: 'pattern flow (rooms a cycle)', min: -4, max: 4, init: 1 },

  // the post layer (post.ts), on every scene. Those that can be off stay off when the knobs wander.
  { id: 'exposure', scene: 'all', name: 'exposure', min: 0.25, max: 4, init: 1.4, power: 2, wander: 0 },
  { id: 'bloom', scene: 'all', name: 'bloom', min: 0, max: 1.5, init: 0.5, endsStay: true },
  { id: 'bloomThreshold', scene: 'all', name: 'bloom threshold', min: 0, max: 3, init: 0.8 },
  { id: 'contrast', scene: 'all', name: 'contrast', min: 0.7, max: 1.5, init: 1.15 },
  { id: 'saturation', scene: 'all', name: 'saturation', min: 0, max: 1.8, init: 1.25 },
  { id: 'shadowHue', scene: 'all', name: 'shadow tint hue', min: 0, max: 1, init: 0.62 },
  { id: 'shadowTint', scene: 'all', name: 'shadow tint', min: 0, max: 0.1, init: 0.008, endsStay: true },
  { id: 'highlightHue', scene: 'all', name: 'highlight tint hue', min: 0, max: 1, init: 0.08 },
  { id: 'highlightTint', scene: 'all', name: 'highlight tint', min: 0, max: 0.15, init: 0.02, endsStay: true },
  { id: 'aberration', scene: 'all', name: 'chromatic aberration', min: 0, max: 0.012, init: 0.0015, endsStay: true },
  { id: 'vignette', scene: 'all', name: 'vignette', min: 0, max: 0.8, init: 0.25, endsStay: true },
  { id: 'grain', scene: 'all', name: 'grain', min: 0, max: 0.12, init: 0.02, endsStay: true },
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
      architecture: 0,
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
      architecture: 0,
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
      architecture: 0,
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
      architecture: 0,
    },
  },
  {
    name: 'menger',
    scene: 'fractal',
    values: {
      architecture: 1,
      windows: 1,
      holesSide: 1,
      holesUp: 1,
      storey: 1,
      setback: 0,
      levels: 3,
      shift: 0,
      twist: 0,
    },
  },
  {
    name: 'tower',
    scene: 'fractal',
    values: {
      architecture: 1,
      windows: 0.9,
      holesSide: 1,
      holesUp: 0,
      storey: 2.2,
      setback: 0.6,
      levels: 3,
      shift: 0,
      twist: 0,
    },
  },
  {
    name: 'ziggurat',
    scene: 'fractal',
    values: {
      architecture: 1,
      windows: 0.7,
      holesSide: 1,
      holesUp: 0.3,
      storey: 1.4,
      setback: 1,
      levels: 3,
      shift: 0,
      twist: 0,
    },
  },
  {
    name: 'arcology',
    scene: 'fractal',
    values: {
      architecture: 1,
      windows: 1.2,
      holesSide: 1,
      holesUp: 1,
      storey: 1,
      setback: 0.3,
      levels: 3.5,
      shift: 0.35,
      twist: 0.25,
    },
  },
  {
    name: 'hive',
    scene: 'fractal',
    values: {
      architecture: 1,
      windows: 1.35,
      holesSide: 0.8,
      holesUp: 1,
      storey: 1.6,
      setback: 0,
      levels: 4,
      shift: 0.8,
      twist: -0.6,
    },
  },
]

// Grades: presets of the post layer's knobs, for any scene
const grade = (name: string, values: Record<string, number>): Preset => ({ name, scene: 'all', values })
export const GRADES: Preset[] = [
  grade('clean', {
    exposure: 1.4,
    bloom: 0.3,
    bloomThreshold: 1.2,
    contrast: 1.1,
    saturation: 1.15,
    shadowTint: 0,
    highlightTint: 0,
    aberration: 0,
    vignette: 0,
    grain: 0,
  }),
  // teal shadows and warm highlights, a soft bloom, grain
  grade('film', {
    exposure: 1.4,
    bloom: 0.45,
    bloomThreshold: 0.9,
    contrast: 1.2,
    saturation: 1,
    shadowHue: 0.52,
    shadowTint: 0.025,
    highlightHue: 0.09,
    highlightTint: 0.05,
    aberration: 0.003,
    vignette: 0.45,
    grain: 0.045,
  }),
  // big bloom, loud colour, violet shadows and cyan highlights
  grade('neon club', {
    exposure: 1.3,
    bloom: 0.9,
    bloomThreshold: 0.5,
    contrast: 1.3,
    saturation: 1.5,
    shadowHue: 0.75,
    shadowTint: 0.025,
    highlightHue: 0.52,
    highlightTint: 0.04,
    aberration: 0.004,
    vignette: 0.35,
    grain: 0.015,
  }),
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
  for (const [i, s] of states.entries()) {
    const knob = KNOBS[i]
    const by = Math.min(WANDER * (knob.wander ?? 1), knob.endsStay ? Math.min(s.set, 1 - s.set) : Infinity)
    const aim = wander ? Math.min(1, Math.max(0, s.set + by * Math.sin(t * s.rate * 2 * Math.PI + s.phase))) : s.set
    s.now += (aim - s.now) * k
  }
}

export const knobValues = (states: KnobState[]) => KNOBS.map((k, i) => valueOf(k, states[i].now))
export const knobIndex = (id: KnobId) => KNOBS.findIndex((k) => k.id === id)

// what the shader reads: uKnob, and a name for each
export const KNOB_GLSL = `uniform float uKnob[${KNOBS.length}];
${KNOBS.map((k, i) => `#define K_${k.id.replace(/[A-Z]/g, (c) => '_' + c).toUpperCase()} uKnob[${i}]`).join('\n')}
`

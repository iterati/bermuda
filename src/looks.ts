// The built-in looks: LOOKS, the bank, and ARCHIVE, the looks before it (the nine Tapestries re-made in spirit
// through the level chain, remixes across levels and the first retro prints), kept as the tests' fixtures.
// Periods are in clock units, one a second at the default 60 bpm; angles are in degrees.
import { stopsFromCosine, stopsFromHex } from './colour'
import { setMacro, update } from './motion'
import type { Address, Finish, Knob, Level, Macro, Modulator, Preset, Scene, Shape, VariationKind } from './scene'

type K = number | Knob
// a fresh knob each time: linked levels built from one spec must not share knob objects
const k = (x: K): Knob => (typeof x === 'number' ? { value: x } : structuredClone(x))
const R3 = Math.sqrt(3)
const SQUARE: [number, number] = [0, 1]
const HEX: [number, number] = [0.5, R3 / 2]

export const star = (n: number, m: K, r: K, o: { round?: K; twist?: K } = {}): Shape => ({
  n,
  m: k(m),
  r: k(r),
  round: k(o.round ?? 0),
  twist: k(o.twist ?? 0),
})

type LevelSpec = {
  link?: string
  weight?: K
  scale?: K
  turn?: K
  offset?: [K, K]
  vary?: [VariationKind, K][]
  e2?: [K, K]
  parity?: boolean
  cellTurn?: K
  cellPhase?: K
  shape?: Shape
  variants?: { share: K; shape: Shape; below?: Level[] }[]
  at?: K
  speed?: K
  cellSpread?: K
}

export function level(id: string, s: LevelSpec = {}): Level {
  const out: Level = {
    id,
    weight: k(s.weight ?? 1),
    affine: { scale: k(s.scale ?? 1), turn: k(s.turn ?? 0), offset: [k(s.offset?.[0] ?? 0), k(s.offset?.[1] ?? 0)] },
    variations: (s.vary ?? [['linear', 1]]).map(([kind, weight]) => ({ kind, weight: k(weight) })),
    lattice: { kind: 'oblique', e2: [k(s.e2?.[0] ?? SQUARE[0]), k(s.e2?.[1] ?? SQUARE[1])] },
    cell: { by: s.parity ? 'parity' : 'none', turn: k(s.cellTurn ?? 0), phase: k(s.cellPhase ?? 0) },
    variants: (s.variants ?? [{ share: 1, shape: s.shape ?? star(6, 2, 0.4) }]).map((v) => ({
      share: k(v.share),
      shape: structuredClone(v.shape),
      ...(v.below ? { below: v.below } : {}),
    })),
    colour: { at: k(s.at ?? 0), speed: k(s.speed ?? 0.5), cellSpread: k(s.cellSpread ?? 0) },
  }
  if (s.link) out.link = s.link
  return out
}

// count levels, the first the leader and the rest linked to it: they share its knobs, with its spreads across them
const linked = (prefix: string, count: number, s: LevelSpec) =>
  Array.from({ length: count }, (_, i) => level(`${prefix}${i + 1}`, i ? { ...s, link: `${prefix}1` } : s))

export const mod = (
  id: string,
  wave: Modulator['wave'],
  period: number,
  targets: [Address, number, number?][],
  o: { phase?: number; glide?: number; harmonics?: [number, number]; steps?: number[] } = {},
): Modulator => ({
  id,
  wave,
  period,
  phase: o.phase ?? 0,
  glide: o.glide ?? 0,
  ...(o.harmonics ? { harmonics: o.harmonics } : {}),
  ...(o.steps ? { steps: o.steps } : {}),
  targets: targets.map(([knob, depth, phaseSpread]) => ({
    knob,
    depth,
    ...(phaseSpread === undefined ? {} : { phaseSpread }),
  })),
})

type SceneSpec = {
  name: string
  zoom?: K
  turn?: K
  origin?: [K, K]
  levels: Level[]
  rings?: K
  drift?: K
  radialWeight?: K
  line?: Scene['line']['kind']
  width?: K
  falloff?: K
  units?: Scene['line']['units']
  palette?: string | string[] // a cosine preset's name, or exact colours
  hue?: K
  contrast?: K
  radius?: K
  time?: K
  composite?: Scene['composite']
  aa?: Scene['post']['aa']
  finish?: Finish
  gamma?: K
  modulators?: Modulator[]
  macros?: Macro[]
  presets?: Preset[]
}

export const scene = (s: SceneSpec): Scene => ({
  name: s.name,
  frame: { origin: [k(s.origin?.[0] ?? 0), k(s.origin?.[1] ?? 0)], zoom: k(s.zoom ?? 1), turn: k(s.turn ?? 0) },
  levels: s.levels,
  contour: { rings: k(s.rings ?? 0), drift: k(s.drift ?? 0), radialWeight: k(s.radialWeight ?? 0) },
  line: { kind: s.line ?? 'glow', width: k(s.width ?? 0.0025), falloff: k(s.falloff ?? 1.2), units: s.units ?? 'cell' },
  palette: {
    stops: Array.isArray(s.palette) ? stopsFromHex(s.palette) : stopsFromCosine(s.palette ?? 'rainbow', 6),
    hue: k(s.hue ?? 0),
    contrast: k(s.contrast ?? 1),
    radius: k(s.radius ?? 0.4),
    time: k(s.time ?? 0),
  },
  composite: s.composite ?? 'add',
  post: { aa: s.aa ?? 2, gamma: k(s.gamma ?? 2.2), ...(s.finish ? { finish: s.finish } : {}) },
  modulators: s.modulators ?? [],
  macros: s.macros ?? [],
  presets: s.presets ?? [],
})

// a print finish (scene.ts' Finish): its inks on paper, size in pixels
const print = (
  kind: Finish['kind'],
  paper: string,
  inks: string[],
  o: { size?: K; density?: K; grain?: K; scanlines?: K } = {},
): Finish => ({
  kind,
  size: k(o.size ?? 6),
  density: k(o.density ?? 1),
  grain: k(o.grain ?? 0),
  scanlines: k(o.scanlines ?? 0),
  paper,
  inks,
})

// a palette preset: a cosine preset's stops as preset values
const palettePreset = (name: string, cosine: string): Preset => ({
  name,
  values: Object.fromEntries(
    stopsFromCosine(cosine, 6).flatMap((s, i) => s.lch.map((c, j) => [`palette.stops[${i}].lch[${j}]`, c.value])),
  ),
})

const spokes = (n: number, r: number) => star(n, n, r)

export const ARCHIVE: Scene[] = [
  scene({
    name: 'Tapestry 1 - Rainbow hex rings',
    zoom: 1.78,
    levels: linked('sq', 4, {
      scale: { value: 1.75, play: [1.25, 2.25] },
      shape: star(6, 2, 0.5, { twist: 30 }),
      at: { value: 0, spread: 1 },
      speed: 0.35,
    }),
    rings: 1.9,
    drift: 0.25,
    falloff: 1.5,
    time: 1 / 3,
    gamma: 1,
    modulators: [
      mod('breathe', 'cos', 119, [['levels[sq1].affine.scale', 0.5]]),
      mod('size', 'tri', 17, [['levels[sq1].variants[0].shape.r', 0.4]]),
      mod('gain', 'cos', 69, [['contour.radialWeight', 2]]),
    ],
  }),
  scene({
    name: 'Tapestry 2 - Hexagram bands',
    zoom: 1.78,
    levels: [
      ...linked('star', 2, { scale: 1.75, shape: star(6, 3, 0.5), at: 0, speed: 0.4, cellSpread: 0.15 }),
      ...linked('hex', 2, {
        scale: 1.75,
        shape: star(6, 2, 0.5, { twist: 30 }),
        at: 0.25,
        speed: 0.4,
        cellSpread: 0.15,
      }),
    ],
    rings: { value: 3.8, spread: -2.5 },
    drift: 0.25,
    line: 'band',
    width: { value: 0.012, spread: 0.03 },
    falloff: 0.3,
    time: 1 / 3,
    gamma: 1,
    modulators: [
      mod('breathe', 'cos', 119, [
        ['levels[star1].affine.scale', 0.5],
        ['levels[hex1].affine.scale', 0.5],
      ]),
      mod('size', 'tri', 17, [
        ['levels[star1].variants[0].shape.r', 0.35],
        ['levels[hex1].variants[0].shape.r', 0.35],
      ]),
      mod('gain', 'cos', 69, [['contour.radialWeight', 1.5]]),
    ],
  }),
  scene({
    name: 'Tapestry 3 - sdStar is fun',
    zoom: 1.78,
    levels: linked('st', 4, {
      scale: 1.5,
      variants: [4, 6, 8, 12].map((n) => ({ share: 0.25, shape: star(n, n - 0.1, 0.5, { round: 0.5 }) })),
      at: { value: 0, spread: 1 },
      speed: 0.4,
    }),
    radialWeight: 1,
    falloff: 1.1,
    gamma: 1,
    modulators: [
      mod('scale', 'cos', 30, [['levels[st1].affine.scale', 0.5]], { phase: 0.5 }),
      mod(
        'morph',
        'cos',
        7,
        [0, 1, 2, 3].map((v) => [`levels[st1].variants[${v}].shape.round`, 0.5, 0.5] as [Address, number, number]),
      ),
      mod(
        'size',
        'cos',
        11,
        [0, 1, 2, 3].map((v) => [`levels[st1].variants[${v}].shape.r`, 0.2] as [Address, number]),
      ),
      mod('gain', 'cos', 5, [['contour.radialWeight', 1]], { phase: 0.5 }),
      mod('hue', 'cos', 25, [['palette.hue', 20]], { phase: 0.25 }),
    ],
    presets: [
      {
        name: 'Green stars on red circles',
        // the first half of the palette green, the second red, and each level its own colour
        values: Object.fromEntries([
          ...[0, 1, 2, 3, 4, 5].flatMap((i) =>
            (i < 3 ? [0.82, 0.21, 145] : [0.6, 0.22, 25]).map((v, j) => [`palette.stops[${i}].lch[${j}]`, v]),
          ),
          ['levels[st1].colour.speed', 1],
        ]),
      },
      palettePreset('Embers', 'ember'),
    ],
  }),
  scene({
    name: 'Tapestry 4 - You spin me right round',
    zoom: 1.78,
    levels: [
      level('core', {
        scale: 0.15,
        variants: [4, 8, 12, 16].map((n) => ({ share: 0.25, shape: spokes(n, 0.5) })),
        at: 0,
      }),
      level('a1', {
        scale: { value: 1, spread: 4 },
        turn: 45,
        shape: spokes(4, 0.5),
        at: { value: 0.25, spread: 0.5 },
      }),
      level('b1', {
        scale: { value: 2, spread: 4 },
        turn: -45,
        shape: spokes(8, 0.5),
        at: { value: 0.5, spread: 0.5 },
      }),
      level('a2', { link: 'a1', scale: 3, turn: 45, shape: spokes(4, 0.5), at: 0.5 }),
      level('b2', { link: 'b1', scale: 4, turn: -45, shape: spokes(8, 0.5), at: 0.75 }),
    ],
    radialWeight: 1,
    line: 'smooth',
    width: { value: 0.004, spread: 0.03 },
    falloff: 1,
    radius: 0.5,
    modulators: [
      mod('spin', 'ramp', 283, [['frame.turn', 180]]),
      mod('pulse', 'cos', 30, [
        ['levels[a1].affine.scale', 0.12],
        ['levels[b1].affine.scale', 0.12],
      ]),
      mod(
        'morph',
        'cos',
        7,
        [0, 1, 2, 3].map((v) => [`levels[core].variants[${v}].shape.round`, 0.5] as [Address, number]),
      ),
      mod('gain', 'cos', 5, [['contour.radialWeight', 1]], { phase: 0.5 }),
      mod('hue', 'cos', 6.28, [['palette.hue', 90]]),
    ],
  }),
  scene({
    name: 'Tapestry 5 - Spatial distortions',
    zoom: 1.78,
    levels: [
      level('core', { scale: 0.15, shape: spokes(8, 0.5), at: 0 }),
      ...linked('w', 4, {
        scale: { value: 1, spread: 3 },
        turn: { value: 45, spread: 180 },
        vary: [
          ['linear', 1],
          ['radial', { value: 0.15, play: [0, 0.4] }],
        ],
        variants: [
          { share: 0.5, shape: spokes(4, 0.5) },
          { share: 0.5, shape: spokes(8, 0.5) },
        ],
        at: { value: 0.2, spread: 0.6 },
      }),
    ],
    radialWeight: 1.5,
    width: { value: 0.005, spread: -0.0035 },
    falloff: 1,
    palette: 'warm',
    radius: 0.5,
    modulators: [
      mod('sequence', 'steps', 10, [['levels[core].variants[0].shape.round', 0.5]], {
        steps: [0, 1, 0, 0],
        glide: 0.6,
      }),
      mod('rotate', 'steps', 10, [['levels[w1].affine.turn', 22.5]], { steps: [0, 0, 0.5, 1], glide: 0.8 }),
      mod('warp', 'cos', 30, [['levels[w1].variations[1].weight', 0.15]]),
      mod(
        'size',
        'beat',
        30,
        [
          ['levels[w1].variants[0].shape.r', 0.2],
          ['levels[w1].variants[1].shape.r', 0.2],
        ],
        { harmonics: [4, 3] },
      ),
      mod('gain', 'cos', 5, [['contour.radialWeight', 1]], { phase: 0.5 }),
      mod('hue', 'cos', 6.28, [['palette.hue', 60]]),
    ],
  }),
  scene({
    name: 'Tapestry 6 - Coloured layers',
    zoom: 1.78,
    levels: linked('c', 8, {
      scale: { value: 1.3, spread: -0.2 },
      turn: { value: 45, spread: 315 },
      shape: spokes(4, 0.5),
      at: { value: 0, spread: 1 },
      speed: 0.6,
      cellSpread: 0.2,
    }),
    line: 'smooth',
    width: { value: 0.003, spread: 0.026 },
    falloff: 1,
    radius: 0.3,
    modulators: [
      mod('panX', 'cos', 45, [['frame.origin[0]', 0.3]]),
      mod('panY', 'cos', 45, [['frame.origin[1]', 0.3]], { phase: 0.14 }),
      mod('scale', 'beat', 36, [['levels[c1].affine.scale', 0.1]], { harmonics: [4, 3] }),
      mod('cross', 'tri', 7, [['levels[c1].variants[0].shape.r', 0.25]]),
      mod('hue', 'cos', 60, [['palette.hue', 180]]),
      mod('spread', 'cos', 29, [['levels[c1].colour.at', 0.3, 1]]),
    ],
  }),
  scene({
    name: 'Tapestry 7 - Hexes',
    levels: linked('h', 5, {
      scale: { value: 1.56, play: [1.35, 1.75] },
      turn: 30,
      e2: HEX,
      vary: [
        ['linear', 1],
        ['radial', { value: 0, spread: 0.12 }],
      ],
      shape: star(6, { value: 3.5, play: [1.01, 6] }, 0.35),
      at: { value: 0, spread: 1 },
      speed: 0.3,
    }),
    line: 'hard',
    width: { value: 0.004, spread: 0.02 },
    radius: 0.2,
    modulators: [
      mod('nest', 'cos', 36, [['levels[h1].affine.scale', 0.17]], { phase: 0.5 }),
      mod('warp', 'cos', 15, [['levels[h1].variations[1].weight', 0.05]]),
      mod('character', 'tri', 15, [['levels[h1].variants[0].shape.m', 2.5]], { phase: 0.25 }),
      mod('size', 'cos', 21, [['levels[h1].variants[0].shape.r', 0.23]], { phase: 0.4 }),
      mod('hue', 'cos', 60, [['palette.hue', 180]]),
      mod('radial', 'cos', 7, [['palette.radius', 0.1]]),
    ],
    presets: [palettePreset('Ice', 'ice'), palettePreset('Dusk', 'dusk')],
  }),
  scene({
    name: 'Tapestry 8 - Pinwheels',
    zoom: 1.6,
    levels: linked('p', 5, {
      scale: 1.9,
      turn: 30,
      e2: HEX,
      parity: true,
      cellTurn: { value: 0, spread: 150 },
      shape: star(6, { value: 3.5, play: [1.01, 6] }, 0.58),
      at: { value: 0, spread: 1 },
      speed: 0.4,
    }),
    line: 'hard',
    width: { value: 0.0028, spread: 0.012 },
    radius: 0.3,
    modulators: [
      mod('nest', 'cos', 36, [['levels[p1].affine.scale', 0.17]], { phase: 0.5 }),
      mod('pinwheel', 'beat', 60, [['levels[p1].cell.turn', 50]], { harmonics: [3, 2] }),
      mod('character', 'tri', 15, [['levels[p1].variants[0].shape.m', 2.5, 3.14]], { phase: 0.25 }),
      mod('size', 'cos', 21, [['levels[p1].variants[0].shape.r', 0.29]], { phase: 0.4 }),
      mod('hue', 'cos', 60, [['palette.hue', 180]]),
    ],
  }),
  scene({
    name: 'Tapestry 7b - Slower and offset',
    zoom: 2,
    origin: [0, -1],
    levels: linked('s', 5, {
      scale: { value: 1.47, spread: 0.3 },
      turn: 30,
      e2: HEX,
      vary: [
        ['linear', 1],
        ['radial', 0.04],
      ],
      shape: star(6, { value: 3, play: [1.01, 5] }, 0.39),
      at: { value: 0.5, spread: 1 },
      speed: 0.45,
      cellSpread: 0.3,
    }),
    line: 'hard',
    width: { value: 0.0025, spread: 0.0125 },
    composite: 'first',
    radius: 0.6,
    time: 1 / 65,
    modulators: [
      mod('nest', 'tri', 36, [['levels[s1].affine.scale', 0.13]], { phase: 0.5 }),
      mod('warp', 'tri', 21, [['levels[s1].variations[1].weight', 0.04]]),
      mod('size', 'tri', 33, [['levels[s1].variants[0].shape.r', 0.25]], { phase: 0.4 }),
      mod('character', 'tri', 21, [['levels[s1].variants[0].shape.m', 2, 0.5]], { phase: 0.25 }),
      mod('step', 'tri', 29, [['levels[s1].colour.at', 0.5]]),
      mod('gradient', 'beat', 17, [['palette.radius', 0.3]], { harmonics: [2, 3] }),
    ],
  }),
  // ---- remixes across levels ----
  scene({
    name: 'Remix - Square into hex',
    levels: [
      level('sq', { scale: 0.6, shape: star(6, 2, 0.42, { twist: 30 }), at: 0.1 }),
      level('hexA', { scale: 1.5, turn: 30, e2: HEX, shape: star(6, 3, 0.45), at: 0.4 }),
      level('hexB', { scale: R3, turn: 30, e2: HEX, shape: star(6, 2, 0.4), at: 0.7 }),
    ],
    rings: 3,
    drift: 0.4,
    falloff: 1.15,
    width: 0.0035,
    modulators: [
      mod('zoom', 'cos', 40, [['levels[sq].affine.scale', 0.1]]),
      mod('character', 'tri', 15, [['levels[hexA].variants[0].shape.m', 1.5]]),
      mod('hue', 'ramp', 50, [['palette.hue', 180]]),
    ],
  }),
  scene({
    name: 'Remix - Star ladder',
    levels: [
      level('four', { scale: 0.7, e2: HEX, shape: star(4, 3.9, 0.45, { round: 0.3 }), at: 0 }),
      level('six', { scale: R3, turn: 30, e2: HEX, shape: star(6, 5.9, 0.42, { round: 0.3 }), at: 0.33 }),
      level('eight', { scale: R3, turn: 30, e2: HEX, shape: star(8, 7.9, 0.4, { round: 0.3 }), at: 0.66 }),
    ],
    width: 0.003,
    modulators: [
      mod('morph', 'cos', 9, [
        ['levels[four].variants[0].shape.round', 0.3],
        ['levels[six].variants[0].shape.round', 0.3],
        ['levels[eight].variants[0].shape.round', 0.3],
      ]),
      mod('twist', 'tri', 40, [['levels[six].variants[0].shape.twist', 30]]),
      mod('hue', 'ramp', 30, [['palette.hue', 180]]),
    ],
  }),
  scene({
    name: 'Remix - Pinwheel crosses',
    levels: [
      level('wheel', { scale: 0.7, e2: HEX, parity: true, cellTurn: 15, shape: star(6, 3, 0.45), at: 0.05 }),
      level('cross', { scale: 2, turn: 45, shape: spokes(4, 0.45), at: 0.4 }),
      level('hex', { scale: 2, e2: HEX, shape: star(6, 2, 0.4), at: 0.75 }),
    ],
    line: 'smooth',
    width: { value: 0.012, spread: 0.01 },
    falloff: 1,
    palette: 'warm',
    modulators: [
      mod('pinwheel', 'beat', 24, [['levels[wheel].cell.turn', 30]], { harmonics: [3, 2] }),
      mod('cross', 'tri', 7, [['levels[cross].variants[0].shape.r', 0.15]]),
      mod('hue', 'cos', 40, [['palette.hue', 40]]),
    ],
  }),
  scene({
    name: 'Remix - Swirled lattice',
    levels: [
      level('sw', {
        scale: 0.6,
        turn: 45,
        vary: [
          ['linear', 0.65],
          ['swirl', { value: 0.35, play: [0, 0.6] }],
        ],
        shape: star(4, 2, 0.45),
        at: 0,
      }),
      level('hexA', { scale: 1.6, turn: 30, e2: HEX, shape: star(6, 3, 0.45), at: 0.35 }),
      level('hexB', { scale: R3, turn: 30, e2: HEX, shape: star(6, 2, 0.4), at: 0.7 }),
    ],
    width: 0.003,
    palette: 'dusk',
    modulators: [
      mod('swirl', 'cos', 20, [['levels[sw].variations[1].weight', 0.3]]),
      mod('spin', 'ramp', 120, [['levels[sw].affine.turn', 180]]),
      mod('hue', 'cos', 33, [['palette.hue', 60]]),
    ],
  }),
  scene({
    name: 'Remix - Branching cells',
    zoom: 0.9,
    levels: [
      level('root', {
        scale: 0.55,
        turn: 45,
        variants: [
          {
            share: 0.5,
            shape: star(4, 2, 0.48, { twist: 45 }),
            below: [
              level('hexA', { scale: 1.8, turn: 30, e2: HEX, shape: star(6, 3, 0.45), at: 0.3 }),
              level('hexB', { scale: R3, turn: 30, e2: HEX, shape: star(6, 2, 0.4), at: 0.45 }),
            ],
          },
          {
            share: 0.5,
            shape: star(4, 2, 0.48, { twist: 45 }),
            below: [
              level('sqA', { scale: 2.2, shape: spokes(4, 0.45), at: 0.7 }),
              level('sqB', { scale: 2, turn: 45, shape: star(4, 2, 0.4), at: 0.85 }),
            ],
          },
        ],
        at: 0,
      }),
    ],
    width: 0.003,
    modulators: [
      mod('share', 'cos', 23, [['levels[root].variants[0].share', 0.4]]),
      mod('size', 'cos', 13, [['levels[root].variants[1].below[sqA].variants[0].shape.r', 0.15]]),
      mod('hue', 'ramp', 45, [['palette.hue', 180]]),
    ],
  }),
  scene({
    name: 'Remix - Square to hex',
    levels: [
      level('base', { scale: 0.8, e2: [0.25, 0.933], shape: star(6, 2, 0.45, { twist: 30 }), at: 0 }),
      ...linked('nest', 2, {
        scale: 1.57,
        turn: 37.5,
        e2: [0.25, 0.933],
        shape: star(6, 2, 0.4),
        at: { value: 0.3, spread: 0.6 },
      }),
    ],
    width: 0.004,
    falloff: 1.3,
    palette: 'ice',
    macros: [
      {
        id: 'lattice',
        name: 'Square to hex',
        value: 0.5,
        targets: [
          { knob: 'levels[base].lattice.e2[0]', from: 0, to: 0.5 },
          { knob: 'levels[base].lattice.e2[1]', from: 1, to: R3 / 2 },
          { knob: 'levels[nest1].lattice.e2[0]', from: 0, to: 0.5 },
          { knob: 'levels[nest1].lattice.e2[1]', from: 1, to: R3 / 2 },
          { knob: 'levels[nest1].affine.scale', from: Math.SQRT2, to: R3 },
          { knob: 'levels[nest1].affine.turn', from: 45, to: 30 },
        ],
      },
    ],
    modulators: [
      mod('character', 'tri', 19, [['levels[nest1].variants[0].shape.m', 1, 0.5]]),
      mod('hue', 'cos', 40, [['palette.hue', 90]]),
    ],
    presets: [
      {
        name: 'Square',
        values: {
          'levels[base].lattice.e2[0]': 0,
          'levels[base].lattice.e2[1]': 1,
          'levels[nest1].lattice.e2[0]': 0,
          'levels[nest1].lattice.e2[1]': 1,
          'levels[nest1].affine.scale': Math.SQRT2,
          'levels[nest1].affine.turn': 45,
        },
      },
      {
        name: 'Hex',
        values: {
          'levels[base].lattice.e2[0]': 0.5,
          'levels[base].lattice.e2[1]': R3 / 2,
          'levels[nest1].lattice.e2[0]': 0.5,
          'levels[nest1].lattice.e2[1]': R3 / 2,
          'levels[nest1].affine.scale': R3,
          'levels[nest1].affine.turn': 30,
        },
      },
    ],
  }),
  scene({
    name: 'Remix - Breathing lattice',
    levels: linked('b', 4, {
      scale: { value: 1.57, spread: 0.2 },
      turn: 37.5,
      e2: [0.25, 0.933],
      shape: star(6, { value: 2.5, play: [1.3, 4] }, 0.42, { twist: 30 }),
      at: { value: 0, spread: 1 },
      speed: 0.7,
    }),
    rings: 3,
    drift: 0.6,
    width: 0.003,
    palette: 'dusk',
    modulators: [
      mod('lattice', 'cos', 24, [
        ['levels[b1].lattice.e2[0]', 0.25, 0.4],
        ['levels[b1].lattice.e2[1]', -0.067, 0.4],
        ['levels[b1].affine.turn', 7.5, 0.4],
      ]),
      mod('character', 'tri', 17, [['levels[b1].variants[0].shape.m', 1.2, 0.8]]),
      mod('hue', 'ramp', 80, [['palette.hue', 180]]),
    ],
  }),
  // Retro: the print finishes, each a look drawn at AA 1, as the finish hides the edges AA would smooth
  scene({
    name: 'Retro - Sunday funnies',
    zoom: 1.4,
    levels: [
      level('pop', { scale: 0.8, e2: HEX, shape: star(8, 3, 0.42, { round: 0.2 }), at: 0, cellSpread: 0.5 }),
      level('dot', { scale: R3, turn: 30, e2: HEX, shape: star(4, 2, 0.3, { round: 0.6 }), at: 0.5 }),
    ],
    line: 'smooth',
    width: 0.03,
    falloff: 0.8,
    rings: 0.5,
    drift: 0.6,
    aa: 1,
    finish: print('benday', '#f3ead2', ['#e03a2f', '#f2c40f', '#2a62c9', '#1a1a1a'], {
      size: 7,
      density: 0.7,
      grain: 0.15,
    }),
    modulators: [
      mod('twist', 'tri', 24, [['levels[pop].variants[0].shape.twist', 40]]),
      mod('hue', 'ramp', 40, [['palette.hue', 180]]),
      mod('pulse', 'cos', 4, [['levels[dot].variants[0].shape.r', 0.1]]),
    ],
  }),
  scene({
    name: 'Retro - Pow',
    zoom: 1.2,
    levels: [
      level('burst', { scale: 0.6, e2: SQUARE, parity: true, cellTurn: 11, shape: star(12, 11, 0.48), at: 0 }),
      level('core', { scale: 2, turn: 45, e2: SQUARE, shape: star(12, 1.6, 0.35), at: 0.3 }),
    ],
    line: 'hard',
    width: 0.035,
    composite: 'first',
    palette: 'warm',
    aa: 1,
    finish: print('benday', '#f7efd9', ['#e5262b', '#f7d417', '#141414'], { size: 9, density: 0.6, grain: 0.1 }),
    modulators: [
      mod('spikes', 'beat', 8, [['levels[burst].variants[0].shape.m', 3]], { harmonics: [1, 3] }),
      mod('turn', 'ramp', 60, [['levels[burst].cell.turn', 180]]),
      mod('spin', 'tri', 30, [['levels[core].affine.turn', 30]]),
    ],
  }),
  scene({
    name: 'Retro - Newsprint',
    zoom: 1.6,
    levels: [
      level('sq', {
        scale: 0.9,
        vary: [
          ['linear', 1],
          ['swirl', { value: 0.15, play: [0, 0.4] }],
        ],
        e2: SQUARE,
        shape: star(4, 2, 0.45, { round: 0.4 }),
        at: 0,
        cellSpread: 0.6,
      }),
      level('hx', { scale: R3, turn: 30, e2: HEX, shape: star(6, 2, 0.4, { round: 0.3 }), at: 0.4 }),
    ],
    line: 'glow',
    width: 0.006,
    falloff: 1,
    rings: 0.4,
    drift: 0.3,
    aa: 1,
    finish: print('halftone', '#efe6d0', [], { size: 5, density: 0.8, grain: 0.3 }),
    modulators: [
      mod('swirl', 'cos', 30, [['levels[sq].variations[1].weight', 0.15]]),
      mod('hue', 'ramp', 45, [['palette.hue', 180]]),
    ],
  }),
  scene({
    name: 'Retro - Pocket screen',
    zoom: 1.5,
    levels: [
      level('hx', { scale: 0.8, e2: HEX, shape: star(6, 2, 0.4, { round: 0.5 }), at: 0 }),
      level('in', { scale: R3, turn: 30, e2: HEX, parity: true, cellTurn: 20, shape: star(3, 1.5, 0.35), at: 0.5 }),
    ],
    line: 'glow',
    width: 0.008,
    rings: 3,
    drift: 1,
    aa: 1,
    finish: print('dither', '#0f380f', ['#306230', '#8bac0f', '#9bbc0f'], { size: 4, density: 1.2 }),
    modulators: [
      mod('breathe', 'cos', 8, [['levels[hx].affine.scale', 0.15]]),
      mod('turn', 'tri', 20, [['levels[in].cell.turn', 40]]),
    ],
  }),
  scene({
    name: 'Retro - CGA',
    zoom: 1.3,
    levels: [
      level('sq', { scale: 0.7, e2: SQUARE, parity: true, cellTurn: 45, shape: star(4, 3, 0.45), at: 0 }),
      level('st', { scale: 2, e2: SQUARE, shape: star(8, 4, 0.4, { round: 0.2 }), at: 0.5 }),
    ],
    line: 'glow',
    width: 0.006,
    falloff: 1.1,
    aa: 1,
    finish: print('dither', '#000000', ['#55ffff', '#ff55ff', '#ffffff'], { size: 3, scanlines: 0.5 }),
    modulators: [
      mod('turn', 'tri', 16, [['levels[sq].cell.turn', 45]]),
      mod('hue', 'ramp', 20, [['palette.hue', 180]]),
      mod('zoom', 'cos', 25, [['levels[st].affine.scale', 0.4]]),
    ],
  }),
  scene({
    name: 'Retro - Atomic age',
    zoom: 1.3,
    levels: [
      level('burst', { scale: 0.75, e2: HEX, shape: star(8, 7.8, 0.5), at: 0, cellSpread: 1 }),
      level('boomerang', {
        scale: R3,
        turn: 30,
        e2: HEX,
        parity: true,
        cellTurn: 25,
        shape: star(3, 1.4, 0.3, { round: 0.5 }),
        at: 0.5,
      }),
    ],
    line: 'smooth',
    width: 0.025,
    falloff: 0.7,
    palette: 'warm',
    aa: 1,
    finish: print('poster', '#f1e4c6', ['#2a8c8c', '#e0a526', '#e8664a', '#2b2b2b'], { grain: 0.35 }),
    modulators: [
      mod('spin', 'ramp', 40, [['levels[boomerang].cell.turn', 180]]),
      mod('twinkle', 'cos', 6, [['levels[burst].variants[0].shape.r', 0.12]]),
      mod('hue', 'cos', 30, [['palette.hue', 60]]),
    ],
  }),
  scene({
    name: 'Retro - Psychedelic poster',
    zoom: 1.2,
    levels: [
      level('melt', {
        scale: 0.8,
        vary: [
          ['linear', 0.7],
          ['swirl', { value: 0.3, play: [0, 0.6] }],
          ['sinusoidal', 0.4],
        ],
        e2: HEX,
        shape: star(6, 2, 0.45, { round: 0.8 }),
        at: 0,
        cellSpread: 0.5,
      }),
    ],
    line: 'smooth',
    width: 0.06,
    falloff: 0.6,
    rings: 4,
    drift: 1.5,
    aa: 1,
    finish: print('poster', '#2b0f3a', ['#ff3d8b', '#ff9a1f', '#f4f01e', '#18c6b0'], { density: 1.3, grain: 0.1 }),
    modulators: [
      mod('swirl', 'cos', 20, [['levels[melt].variations[1].weight', 0.3]]),
      mod('hue', 'ramp', 30, [['palette.hue', 180]]),
      mod('breathe', 'cos', 12, [['levels[melt].affine.scale', 0.15]]),
    ],
  }),
]

// A macro: one knob, 0 to 1, moving each target from its from to its to.
const macro = (id: string, name: string, value: number, targets: [Address, number, number][]): Macro => ({
  id,
  name,
  value,
  targets: targets.map(([knob, from, to]) => ({ knob, from, to })),
})

// A look of the bank: every one has two macros, shape and density (the X-Touch's knobs 3 and 4), each set where
// its value says, so a macro turned moves its knobs from where they stand.
function banked(s: SceneSpec & { shape: Macro; density: Macro }): Scene {
  const look = scene({ ...s, macros: [s.shape, s.density] })
  return update(look, (d) => d.macros.forEach((m) => setMacro(d, m.id, m.value)))
}
const shape = (value: number, targets: [Address, number, number][]) => macro('shape', 'shape', value, targets)
const density = (value: number, targets: [Address, number, number][]) => macro('density', 'density', value, targets)

// Flat colours for the Solid looks
const JEWEL = ['#1b3a6b', '#2f8f9d', '#e0b84c', '#c2412d', '#5e2a5c', '#f2ead8']
const PASTEL = ['#f6d6d6', '#f6c1a6', '#faedcb', '#c9e4de', '#c6def1', '#dbcdf0']
const MIDCENTURY = ['#264653', '#2a9d8f', '#e9c46a', '#f4a261', '#e76f51', '#f1faee']
const BAUHAUS = ['#d62828', '#f7b801', '#1d4e89', '#f1e9da', '#111111']
const SUNSET = ['#2d1e4f', '#6b2d5c', '#c0456b', '#f08a5d', '#f9c74f', '#fdf0d5']
const SEVENTIES = ['#3b1f0f', '#8c3b12', '#e07b24', '#f2b134', '#7a8c2e', '#f4e3c1']
// a palette of flat colours: each held across its own share, the next coming in over a short blend
const flat = (hexes: string[]) => hexes.slice(0, 4).flatMap((h) => [h, h])
// the last level of a Solid: one shape over all, in the palette at at
const ground = (at: number) => level('ground', { shape: star(4, 2, 2), at, speed: 1 })
const hexPreset = (name: string, hexes: string[]): Preset => ({
  name,
  values: Object.fromEntries(
    stopsFromHex(hexes).flatMap((s, i) => s.lch.map((c, j) => [`palette.stops[${i}].lch[${j}]`, c.value])),
  ),
})

// The bank: few looks, each open wide by its macros, presets and knobs. Tapestries are line work in light,
// Solids flat colour and gradients, Groovy swirls and spirals, Retro the print finishes.
export const LOOKS: Scene[] = [
  banked({
    name: 'Tapestry 1 - Hex lace',
    zoom: 1.78,
    levels: [
      ...linked('star', 2, { scale: 1.75, shape: star(6, 3, 0.5), at: 0, speed: 0.4, cellSpread: 0.15 }),
      ...linked('hex', 2, {
        scale: 1.75,
        shape: star(6, 2, 0.5, { twist: 30 }),
        at: 0.25,
        speed: 0.4,
        cellSpread: 0.15,
      }),
    ],
    radialWeight: 0.8,
    rings: { value: 3.8, spread: -2.5 },
    drift: 0.25,
    line: 'band',
    width: { value: 0.012, spread: 0.03 },
    falloff: 0.3,
    time: 1 / 3,
    shape: shape(0.4, [
      ['levels[star1].variants[0].shape.m', 1.5, 5.25],
      ['levels[star1].variants[0].shape.round', 0, 0.5],
      ['levels[hex1].variants[0].shape.m', 1.3, 2.5],
    ]),
    density: density(0.3, [
      ['levels[star1].affine.scale', 1.3, 2.2],
      ['levels[hex1].affine.scale', 1.3, 2.2],
      ['contour.rings', 1.5, 6],
    ]),
    modulators: [
      mod('breathe', 'cos', 60, [['levels[star1].affine.scale', 0.2]]),
      mod('size', 'tri', 17, [['levels[hex1].variants[0].shape.r', 0.12]]),
      mod('hue', 'ramp', 90, [['palette.hue', 180]]),
    ],
    presets: [palettePreset('Ice', 'ice'), palettePreset('Embers', 'ember'), palettePreset('Dusk', 'dusk')],
  }),
  banked({
    name: 'Tapestry 2 - Star kaleidoscope',
    zoom: 1.78,
    levels: linked('st', 4, {
      scale: 1.5,
      variants: [4, 6, 8, 12].map((n) => ({ share: 0.25, shape: star(n, n - 0.1, 0.5, { round: 0.5 }) })),
      at: { value: 0, spread: 1 },
      speed: 0.4,
    }),
    radialWeight: 1,
    falloff: 1.1,
    gamma: 1,
    shape: shape(
      0.9,
      [4, 6, 8, 12].map((n, v) => [`levels[st1].variants[${v}].shape.m`, 2, n - 0.1] as [Address, number, number]),
    ),
    density: density(0.5, [
      ['levels[st1].affine.scale', 1.1, 1.9],
      ['contour.radialWeight', 2, 0.3],
    ]),
    modulators: [
      mod('scale', 'cos', 30, [['levels[st1].affine.scale', 0.3]], { phase: 0.5 }),
      mod(
        'morph',
        'cos',
        7,
        [0, 1, 2, 3].map((v) => [`levels[st1].variants[${v}].shape.round`, 0.5, 0.5] as [Address, number, number]),
      ),
      mod('gain', 'cos', 5, [['contour.radialWeight', 0.6]], { phase: 0.5 }),
      mod('hue', 'cos', 25, [['palette.hue', 20]], { phase: 0.25 }),
    ],
    presets: [palettePreset('Embers', 'ember'), palettePreset('Forest', 'forest'), palettePreset('Ice', 'ice')],
  }),
  banked({
    name: 'Tapestry 3 - Starburst',
    zoom: 1.78,
    levels: [
      level('core', {
        scale: 0.15,
        variants: [4, 8, 12, 16].map((n) => ({ share: 0.25, shape: spokes(n, 0.5) })),
        at: 0,
      }),
      level('a1', {
        scale: { value: 1, spread: 4 },
        turn: 45,
        vary: [
          ['linear', 1],
          ['radial', { value: 0, play: [0, 0.4] }],
        ],
        shape: spokes(4, 0.5),
        at: { value: 0.25, spread: 0.5 },
      }),
      level('b1', {
        scale: { value: 2, spread: 4 },
        turn: -45,
        shape: spokes(8, 0.5),
        at: { value: 0.5, spread: 0.5 },
      }),
      level('a2', { link: 'a1', scale: 3, turn: 45, shape: spokes(4, 0.5), at: 0.5 }),
      level('b2', { link: 'b1', scale: 4, turn: -45, shape: spokes(8, 0.5), at: 0.75 }),
    ],
    radialWeight: 1,
    line: 'smooth',
    width: { value: 0.004, spread: 0.03 },
    falloff: 1,
    radius: 0.5,
    shape: shape(1, [
      ['levels[a1].variants[0].shape.m', 2, 4],
      ['levels[b1].variants[0].shape.m', 2, 8],
    ]),
    density: density(0.4, [
      ['levels[a1].affine.scale', 0.6, 1.6],
      ['levels[b1].affine.scale', 1.2, 3.2],
    ]),
    modulators: [
      mod('spin', 'ramp', 283, [['frame.turn', 180]]),
      mod('pulse', 'cos', 30, [
        ['levels[a1].affine.scale', 0.12],
        ['levels[b1].affine.scale', 0.12],
      ]),
      mod(
        'morph',
        'cos',
        7,
        [0, 1, 2, 3].map((v) => [`levels[core].variants[${v}].shape.round`, 0.5] as [Address, number]),
      ),
      mod('gain', 'cos', 5, [['contour.radialWeight', 1]], { phase: 0.5 }),
      mod('hue', 'cos', 6.28, [['palette.hue', 90]]),
    ],
    presets: [
      { name: 'Warped', values: { 'levels[a1].variations[1].weight': 0.2 } },
      palettePreset('Warm', 'warm'),
      palettePreset('Ice', 'ice'),
    ],
  }),
  banked({
    name: 'Tapestry 4 - Lattice',
    levels: [
      level('base', { scale: 0.8, e2: [0.25, 0.933], shape: star(6, 2, 0.45, { twist: 30 }), at: 0 }),
      ...linked('nest', 2, {
        scale: 1.57,
        turn: 37.5,
        e2: [0.25, 0.933],
        shape: star(6, 2, 0.4),
        at: { value: 0.3, spread: 0.6 },
      }),
    ],
    width: 0.004,
    falloff: 1.3,
    palette: 'ice',
    shape: shape(0.5, [
      ['levels[base].lattice.e2[0]', 0, 0.5],
      ['levels[base].lattice.e2[1]', 1, R3 / 2],
      ['levels[nest1].lattice.e2[0]', 0, 0.5],
      ['levels[nest1].lattice.e2[1]', 1, R3 / 2],
      ['levels[nest1].affine.scale', Math.SQRT2, R3],
      ['levels[nest1].affine.turn', 45, 30],
    ]),
    density: density(0.2, [
      ['contour.rings', 0, 3],
      ['levels[base].affine.scale', 0.7, 1.3],
    ]),
    modulators: [
      mod('character', 'tri', 19, [['levels[nest1].variants[0].shape.m', 1, 0.5]]),
      mod('hue', 'cos', 40, [['palette.hue', 90]]),
    ],
    presets: [palettePreset('Rainbow', 'rainbow'), palettePreset('Dusk', 'dusk'), palettePreset('Forest', 'forest')],
  }),

  // Solids: flat colour and gradients, filled shapes painted top down (first), in exact colours (gamma 1), each
  // on a ground that fills what the shapes leave
  banked({
    name: 'Solid 1 - Mosaic',
    zoom: 1.4,
    levels: [
      level('gem', {
        scale: 0.9,
        e2: HEX,
        shape: star(6, 1.5, 0.22, { round: 0.2 }),
        at: 0.5,
        speed: 1,
        cellSpread: 0.6,
      }),
      level('tile', { e2: HEX, parity: true, shape: star(6, 2, 0.47), at: 0, speed: 1, cellSpread: 1 }),
      ground(0.75),
    ],
    line: 'fill',
    width: 0.008,
    composite: 'first',
    palette: flat(JEWEL),
    radius: 0,
    time: 0.02,
    gamma: 1,
    shape: shape(0.2, [
      ['levels[gem].variants[0].shape.m', 1.2, 6],
      ['levels[tile].variants[0].shape.round', 0, 1],
    ]),
    density: density(0.6, [
      ['levels[tile].variants[0].shape.r', 0.35, 0.5],
      ['levels[gem].variants[0].shape.r', 0.1, 0.35],
    ]),
    modulators: [
      mod('turn', 'tri', 30, [['levels[gem].cell.turn', 60]]),
      mod('shimmer', 'steps', 8, [['levels[gem].colour.at', 0.25]], { steps: [0, 1, 0.5, 0.25], glide: 0.3 }),
    ],
    presets: [
      hexPreset('Mid-century', flat(MIDCENTURY)),
      hexPreset('Bauhaus', flat(BAUHAUS)),
      hexPreset('Pastel', flat(PASTEL)),
    ],
  }),
  banked({
    name: 'Solid 2 - Gradient blooms',
    zoom: 1.2,
    levels: [
      ...linked('bloom', 2, {
        scale: { value: 1.2, spread: 0.6 },
        e2: HEX,
        shape: star(6, 2, 0.4, { round: 1 }),
        at: { value: 0, spread: 0.4 },
        speed: 1,
        cellSpread: 0.5,
      }),
      ground(0.8),
    ],
    line: 'fill',
    width: 0.25,
    falloff: 1.2,
    composite: 'first',
    palette: SUNSET,
    radius: 0.3,
    time: 0.03,
    gamma: 1,
    shape: shape(1, [
      ['levels[bloom1].variants[0].shape.round', 0, 1],
      ['levels[bloom1].variants[0].shape.m', 4, 2],
    ]),
    density: density(0.3, [
      ['line.width', 0.02, 0.5],
      ['levels[bloom1].affine.scale', 0.8, 1.8],
    ]),
    modulators: [
      mod('breathe', 'cos', 20, [['levels[bloom1].variants[0].shape.r', 0.1]]),
      mod('drift', 'cos', 45, [['levels[bloom1].affine.turn', 30]]),
    ],
    presets: [hexPreset('Seventies', SEVENTIES), hexPreset('Jewel', JEWEL), palettePreset('Dusk', 'dusk')],
  }),
  banked({
    name: 'Solid 3 - Stripes',
    zoom: 1.3,
    levels: [
      level('band', {
        scale: 0.7,
        e2: SQUARE,
        parity: true,
        shape: star(4, 2, 0.5, { round: 0.3 }),
        at: 0,
        speed: 1,
        cellSpread: 0.5,
      }),
      ground(0.9),
    ],
    rings: 6,
    drift: 0.6,
    line: 'band',
    width: 0.03,
    falloff: 0.4,
    composite: 'first',
    palette: MIDCENTURY,
    radius: 0.2,
    gamma: 1,
    shape: shape(0.3, [
      ['levels[band].variants[0].shape.round', 0, 1],
      ['levels[band].lattice.e2[0]', 0, 0.5],
      ['levels[band].lattice.e2[1]', 1, R3 / 2],
    ]),
    density: density(0.4, [
      ['contour.rings', 2, 12],
      ['levels[band].affine.scale', 0.4, 1.2],
    ]),
    modulators: [mod('turn', 'tri', 24, [['levels[band].cell.turn', 45]])],
    presets: [hexPreset('Seventies', SEVENTIES), hexPreset('Jewel', JEWEL), hexPreset('Bauhaus', BAUHAUS)],
  }),
  banked({
    name: 'Solid 4 - Bauhaus',
    zoom: 1.2,
    levels: [
      level('block', {
        scale: 2.4,
        e2: SQUARE,
        parity: true,
        variants: [
          { share: 0.5, shape: star(4, 2, 0.4) },
          { share: 0.5, shape: star(4, 2, 0.42, { round: 1 }) },
        ],
        at: 0.1,
        speed: 1,
        cellSpread: 1,
      }),
      ground(0.85),
    ],
    line: 'fill',
    width: 0.006,
    composite: 'first',
    palette: flat(BAUHAUS),
    radius: 0,
    gamma: 1,
    shape: shape(0.5, [
      ['levels[block].variants[0].share', 1, 0],
      ['levels[block].variants[0].shape.m', 1.3, 2],
    ]),
    density: density(0.5, [
      ['levels[block].affine.scale', 1.2, 3.6],
      ['levels[block].variants[1].shape.r', 0.25, 0.48],
    ]),
    modulators: [
      mod('turn', 'steps', 16, [['levels[block].cell.turn', 45]], { steps: [0, 1, 1, 0], glide: 0.5 }),
      mod('swap', 'steps', 12, [['levels[block].colour.at', 0.25]], { steps: [0, 1, 0.5, 0], glide: 0.2 }),
    ],
    presets: [
      hexPreset('Mid-century', flat(MIDCENTURY)),
      hexPreset('Jewel', flat(JEWEL)),
      hexPreset('Seventies', flat(SEVENTIES)),
    ],
  }),

  // Groovy: swirls and spirals
  banked({
    name: 'Groovy 1 - Swirl',
    zoom: 1.1,
    levels: [
      level('swirl', {
        scale: 0.8,
        vary: [
          ['linear', 0.6],
          ['swirl', { value: 0.4, play: [0, 1] }],
        ],
        e2: HEX,
        shape: star(6, 2, 0.45, { round: 1 }),
        at: 0.2,
        speed: 1,
        cellSpread: 0.4,
      }),
      ground(0.85),
    ],
    rings: 5,
    drift: 1,
    line: 'smooth',
    width: 0.05,
    falloff: 0.6,
    composite: 'first',
    palette: SEVENTIES,
    radius: 0.3,
    gamma: 1,
    shape: shape(0.4, [['levels[swirl].variations[1].weight', 0, 1]]),
    density: density(0.4, [
      ['contour.rings', 2, 10],
      ['levels[swirl].affine.scale', 0.5, 1.3],
    ]),
    modulators: [
      mod('swirl', 'cos', 20, [['levels[swirl].variations[1].weight', 0.2]]),
      mod('turn', 'ramp', 60, [['frame.turn', 180]]),
    ],
    presets: [palettePreset('Rainbow', 'rainbow'), hexPreset('Pastel', PASTEL), hexPreset('Jewel', JEWEL)],
  }),
  banked({
    name: 'Groovy 2 - Spiral',
    zoom: 0.6,
    levels: [
      level('spiral', {
        scale: 1,
        vary: [['polar', 1]],
        e2: [0.3, 1],
        shape: star(4, 2, 0.45, { round: 1 }),
        at: 0,
        cellSpread: 0.3,
      }),
    ],
    rings: 3,
    drift: 1.5,
    line: 'smooth',
    width: 0.06,
    falloff: 0.7,
    composite: 'first',
    palette: 'rainbow',
    radius: 0.5,
    shape: shape(0.6, [
      ['levels[spiral].lattice.e2[0]', 0, 0.5],
      ['levels[spiral].variants[0].shape.round', 0, 1],
    ]),
    density: density(0.4, [
      ['levels[spiral].affine.scale', 0.5, 2.5],
      ['contour.rings', 1, 8],
    ]),
    modulators: [
      mod('wind', 'cos', 30, [['levels[spiral].lattice.e2[0]', 0.1]]),
      mod('hue', 'ramp', 40, [['palette.hue', 180]]),
    ],
    presets: [hexPreset('Seventies', SEVENTIES), hexPreset('Mid-century', MIDCENTURY), palettePreset('Dusk', 'dusk')],
  }),
  banked({
    name: 'Groovy 3 - Poster',
    zoom: 1.2,
    levels: [
      level('melt', {
        scale: 0.8,
        vary: [
          ['linear', 0.7],
          ['swirl', { value: 0.3, play: [0, 0.8] }],
          ['sinusoidal', 0.4],
        ],
        e2: HEX,
        shape: star(6, 2, 0.45, { round: 0.8 }),
        at: 0,
        cellSpread: 0.5,
      }),
    ],
    line: 'smooth',
    width: 0.06,
    falloff: 0.6,
    rings: 4,
    drift: 1.5,
    aa: 1,
    finish: print('poster', '#2b0f3a', ['#ff3d8b', '#ff9a1f', '#f4f01e', '#18c6b0'], { density: 1.3, grain: 0.1 }),
    shape: shape(0.4, [['levels[melt].variations[1].weight', 0, 0.8]]),
    density: density(0.3, [
      ['contour.rings', 2, 10],
      ['levels[melt].affine.scale', 0.5, 1.3],
    ]),
    modulators: [
      mod('swirl', 'cos', 20, [['levels[melt].variations[1].weight', 0.2]]),
      mod('hue', 'ramp', 30, [['palette.hue', 180]]),
      mod('breathe', 'cos', 12, [['levels[melt].affine.scale', 0.15]]),
    ],
  }),

  // Retro: the print finishes, at AA 1, as the finish hides the edges AA would smooth
  banked({
    name: 'Retro 1 - Comic',
    zoom: 1.4,
    levels: [
      level('pop', { scale: 0.8, e2: HEX, shape: star(8, 3, 0.42, { round: 0.2 }), at: 0, cellSpread: 0.5 }),
      level('dot', { scale: R3, turn: 30, e2: HEX, shape: star(4, 2, 0.3, { round: 0.6 }), at: 0.5 }),
    ],
    line: 'smooth',
    width: 0.03,
    falloff: 0.8,
    rings: 0.5,
    drift: 0.6,
    aa: 1,
    finish: print('benday', '#f3ead2', ['#e03a2f', '#f2c40f', '#2a62c9', '#1a1a1a'], {
      size: 7,
      density: 0.7,
      grain: 0.15,
    }),
    shape: shape(0.3, [
      ['levels[pop].variants[0].shape.m', 1.5, 7],
      ['levels[dot].variants[0].shape.round', 0, 1],
    ]),
    density: density(0.4, [
      ['levels[pop].affine.scale', 0.5, 1.3],
      ['line.width', 0.015, 0.06],
    ]),
    modulators: [
      mod('twist', 'tri', 24, [['levels[pop].variants[0].shape.twist', 40]]),
      mod('hue', 'ramp', 40, [['palette.hue', 180]]),
      mod('pulse', 'cos', 4, [['levels[dot].variants[0].shape.r', 0.1]]),
    ],
  }),
  banked({
    name: 'Retro 2 - Newsprint',
    zoom: 1.6,
    levels: [
      level('sq', {
        scale: 0.9,
        vary: [
          ['linear', 1],
          ['swirl', { value: 0.15, play: [0, 0.5] }],
        ],
        e2: SQUARE,
        shape: star(4, 2, 0.45, { round: 0.4 }),
        at: 0,
        cellSpread: 0.6,
      }),
      level('hx', { scale: R3, turn: 30, e2: HEX, shape: star(6, 2, 0.4, { round: 0.3 }), at: 0.4 }),
    ],
    line: 'glow',
    width: 0.006,
    falloff: 1,
    rings: 0.4,
    drift: 0.3,
    aa: 1,
    finish: print('halftone', '#efe6d0', [], { size: 5, density: 0.8, grain: 0.3 }),
    shape: shape(0.3, [
      ['levels[sq].variants[0].shape.round', 0, 1],
      ['levels[hx].variants[0].shape.m', 1.3, 4],
    ]),
    density: density(0.3, [
      ['levels[sq].affine.scale', 0.6, 1.6],
      ['contour.rings', 0, 2],
    ]),
    modulators: [
      mod('swirl', 'cos', 30, [['levels[sq].variations[1].weight', 0.15]]),
      mod('hue', 'ramp', 45, [['palette.hue', 180]]),
    ],
  }),
]

// The walk, bermuda's autopilot, after twinky's, on two clocks. The walk's: every so often (its pace) a step on
// the look on show, which blends there: most turn one or two of the play knobs (the X-Touch's, speed aside) a
// little, some reroll the look, from its own in the bank, with one of its presets and its macros picked at random.
// The looks', its span: a look holds alone for the span, then a new one, rerolled, comes in on the other side and
// the A/B fader fades across to it over the span again, so the walk spends as long between looks as on one; each
// step in a fade nudges both. Its controls: on, pace, span, stay (no change of look), a step now, a change now and
// back (the last steps undone, blending back).
import { applyPreset, setMacro, update } from './motion'
import { nudge, NUDGES, SPEED } from './play'
import type { Scene } from './scene'
import type { Side } from './ui/Picture'

export const PACES = [16, 8, 4, 2] // the seconds between steps, slow to fast
export const PACE_NAMES = ['slow', 'easy', 'brisk', 'fast']
export const SPANS = [10, 20, 30, 60, 120, 300] // the seconds a look holds alone, and the fade to the next takes
export const REROLL = 0.15 // the share of steps that reroll the look
export const GLIDE = 0.75 // a step blends over this share of the time to the next
export const SKIP_FADE = 2 // a change asked for (the player's next, C, back) fades over these seconds
// 90 -> '1m 30s'
export const span = (s: number) => (s < 60 ? `${s}s` : `${Math.floor(s / 60)}m${s % 60 ? ` ${s % 60}s` : ''}`)
export const BACK_STEPS = 10
const TURNS = NUDGES.map((_, k) => k).filter((k) => k !== SPEED)
const CLICKS = [2, 10] // a turn's clicks either way, as many as a hand might give

export type Rand = () => number
export type Step = 'turn' | 'reroll'
// pace and span: their places in PACES and SPANS
export type WalkState = { on: boolean; pace: number; span: number; stay: boolean }
export const newWalk = (): WalkState => ({ on: false, pace: 1, span: 2, stay: false })
// what a step left from, for back: both sides, the fader's end on show and the knobs' side
export type Back = { pair: Record<Side, Scene>; presets: Record<Side, number>; fader: number; side: Side }

const pick = <T>(xs: readonly T[], r: Rand): T => xs[Math.min(xs.length - 1, Math.floor(r() * xs.length))]

export const kindOfStep = (r: Rand): Step => (r() < REROLL ? 'reroll' : 'turn')

// One or two play knobs turned a few clicks either way.
export function turn(scene: Scene, r: Rand): Scene {
  let out = scene
  for (let i = r() < 0.4 ? 2 : 1; i > 0; i--) {
    const clicks = Math.round(CLICKS[0] + r() * (CLICKS[1] - CLICKS[0])) * (r() < 0.5 ? -1 : 1)
    out = nudge(out, NUDGES[pick(TURNS, r)], clicks)
  }
  return out
}

// The look as the bank has it, on one of its presets (or none), its macros anywhere, and a turn on top.
export function reroll(home: Scene, r: Rand): { scene: Scene; preset: number } {
  const preset = home.presets.length ? Math.floor(r() * (home.presets.length + 1)) - 1 : -1
  let scene = preset < 0 ? structuredClone(home) : applyPreset(home, home.presets[preset])
  if (scene.macros.length) scene = update(scene, (d) => d.macros.forEach((m) => setMacro(d, m.id, r())))
  return { scene: turn(scene, r), preset }
}

// A look of the bank other than the one on show.
export function another(looks: Scene[], name: string, r: Rand): Scene | undefined {
  const rest = looks.filter((l) => l.name !== name)
  return rest.length ? pick(rest, r) : undefined
}

// The A/B fader on its way to an end, from performance.now()'s start, smoothstepped; drawn by the picture each
// frame until it lands, when the app sets the fader there.
export type Fade = { from: number; to: number; start: number; seconds: number }
export function fadeAt(f: Fade, now: number): number {
  const x = Math.min(1, Math.max(0, (now - f.start) / 1000 / f.seconds))
  return f.from + (f.to - f.from) * x * x * (3 - 2 * x)
}

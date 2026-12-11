// Listening: the music as bermuda hears it, and how the picture moves to it. An ear turns each frame's spectrum
// (an AnalyserNode's bytes, listen.ts) into bands that sit 0 to 1 whatever the volume (each against its own
// recent peak), a kick (an onset in the bass: 1 as it lands, then falling away) and a tempo from the onsets'
// spacing. react() then moves whatever is drawn, every look alike, on top of its own motion: the kick pumps the
// zoom and flashes the contrast, the bass thickens the lines and pushes the rings, the mids flow the colours and
// the loudness drives the clock.
import type { Live } from './motion'
import { clamp, hardRange, type Scene } from './scene'

export type Bands = { level: number; bass: number; mid: number; high: number }
export type Hearing = Bands & {
  kick: number // 1 on an onset, falling away over KICK_FALL
  onset: boolean // an onset this frame
  bpm?: number // the tempo the onsets keep, once they keep one
}
const BANDS = ['bass', 'mid', 'high', 'level'] as const
// the level is the three bands' mean, so the sparse top of the spectrum does not drown it
export const RANGES: Record<Exclude<keyof Bands, 'level'>, [number, number]> = {
  bass: [30, 150],
  mid: [150, 2000],
  high: [2000, 11000],
}
const PEAK_FALL = 3 // seconds a band's peak takes to fall to a third, so a quiet passage fills the range again
const FLOOR_RISE = 4 // seconds its floor (its quiet between hits) takes to rise most of the way to it
const FLOOR_MAX = 0.5 // its floor's highest, against its peak, so a steady sound reads loud and not as nothing
const GATE = 0.005 // a band below this, against full scale, is silence
const ATTACK = 0.03 // seconds a band takes to rise, and to fall
const RELEASE = 0.18
const KICK_FALL = 0.14
const FLUX_TIME = 1.5 // the seconds the onset threshold averages the bass's rises over
const ONSET_GAP = 0.22 // the least time between onsets (at most ~270 a minute)
const ONSET_MIN = 0.12 // the least rise of the bass, against its range, that is an onset
const TEMPO_WINDOW = 10 // the seconds of onsets the tempo is found in
export const TEMPO: [number, number] = [80, 160] // the tempo is found in this octave, doubled or halved into it

export type Ear = {
  time: number // its own clock, seconds
  peak: Bands
  floor: Bands
  out: Bands // the bands as heard, smoothed
  bass: number // last frame's bass, unsmoothed, for its rise
  flux: { mean: number; sq: number }
  lastOnset: number // when the last onset landed, on the ear's clock (-Infinity: none yet)
  onsets: number[] // the last TEMPO_WINDOW seconds' onsets
  heard: Hearing // the latest frame's, for whatever reads it between frames
}
const zero = (): Bands => ({ level: 0, bass: 0, mid: 0, high: 0 })
export const newEar = (): Ear => ({
  time: 0,
  peak: zero(),
  floor: zero(),
  out: zero(),
  bass: 0,
  flux: { mean: 0, sq: 0 },
  lastOnset: -Infinity,
  onsets: [],
  heard: { ...zero(), kick: 0, onset: false },
})

// A band's raw energy, 0 to 1: the mean of its bins' bytes (the analyser's dB scale), squared to open it up.
export function bandOf(spectrum: Uint8Array, binHz: number, [lo, hi]: [number, number]): number {
  const from = Math.max(1, Math.floor(lo / binHz))
  const to = Math.min(spectrum.length - 1, Math.floor(hi / binHz))
  if (to < from) return 0
  let sum = 0
  for (let i = from; i <= to; i++) sum += (spectrum[i] / 255) ** 2
  return sum / (to - from + 1)
}

const ease = (from: number, to: number, time: number, dt: number) => to + (from - to) * Math.exp(-dt / time)

// The ear hears one frame: the spectrum after dt seconds. Returns (and keeps, as ear.heard) what it heard.
export function hear(ear: Ear, spectrum: Uint8Array, binHz: number, dt: number): Hearing {
  ear.time += dt
  const now: Bands = zero()
  const raws = zero()
  for (const band of BANDS) {
    const raw = (raws[band] =
      band === 'level' ? (raws.bass + raws.mid + raws.high) / 3 : bandOf(spectrum, binHz, RANGES[band]))
    ear.peak[band] = Math.max(raw, GATE, ease(ear.peak[band], 0, PEAK_FALL, dt))
    ear.floor[band] = Math.min(raw, FLOOR_MAX * ear.peak[band], ease(ear.floor[band], raw, FLOOR_RISE, dt))
    const span = ear.peak[band] - ear.floor[band]
    now[band] = raw < GATE ? 0 : clamp((raw - ear.floor[band]) / Math.max(span, GATE), [0, 1])
    ear.out[band] = ease(ear.out[band], now[band], now[band] > ear.out[band] ? ATTACK : RELEASE, dt)
  }
  // an onset: the bass rising well past its usual rise, not too soon after the last
  const rise = Math.max(0, now.bass - ear.bass)
  ear.bass = now.bass
  const { flux } = ear
  const sd = Math.sqrt(Math.max(0, flux.sq - flux.mean ** 2))
  const onset = rise > Math.max(ONSET_MIN, flux.mean + 2 * sd) && ear.time - ear.lastOnset >= ONSET_GAP
  const k = 1 - Math.exp(-dt / FLUX_TIME)
  flux.mean += (rise - flux.mean) * k
  flux.sq += (rise * rise - flux.sq) * k
  if (onset) {
    ear.lastOnset = ear.time
    ear.onsets = [...ear.onsets.filter((t) => ear.time - t <= TEMPO_WINDOW), ear.time]
  }
  const kick = ear.lastOnset === -Infinity ? 0 : Math.exp(-(ear.time - ear.lastOnset) / KICK_FALL)
  const bpm = onset ? tempoOf(ear.onsets) : ear.time - ear.lastOnset > 4 ? undefined : ear.heard.bpm
  ear.heard = { ...ear.out, kick, onset, bpm }
  return ear.heard
}

// The tempo a run of onset times keeps, in TEMPO, or undefined while there are too few: every pair up to four
// onsets apart votes for its spacing (folded into the octave), the nearer pairs louder, and the votes' peak wins.
export function tempoOf(onsets: number[]): number | undefined {
  if (onsets.length < 6) return undefined
  const [lo, hi] = TEMPO
  const votes = new Float64Array((hi - lo) * 2)
  for (let i = 0; i < onsets.length; i++)
    for (let j = i + 1; j < Math.min(onsets.length, i + 5); j++) {
      let bpm = (60 * (j - i)) / (onsets[j] - onsets[i])
      if (!isFinite(bpm) || bpm <= 0) continue
      while (bpm < lo) bpm *= 2
      while (bpm >= hi) bpm /= 2
      for (let c = 0; c < votes.length; c++) votes[c] += Math.exp(-(((lo + c / 2 - bpm) / 1.2) ** 2) / 2) / (j - i)
    }
  let best = 0
  for (let c = 1; c < votes.length; c++) if (votes[c] > votes[best]) best = c
  // the peak's centre, from its neighbours
  let sum = 0
  let at = 0
  for (let c = Math.max(0, best - 4); c <= Math.min(votes.length - 1, best + 4); c++) {
    sum += votes[c]
    at += votes[c] * (lo + c / 2)
  }
  return Math.round((at / sum) * 10) / 10
}

// How the picture moves to the music: each reaction's share 0 to 1 (2 for twice), all under amount, and on.
export type Reacts = {
  on: boolean
  amount: number
  pump: number
  lines: number
  flash: number
  colour: number
  drive: number
  follow: boolean // the bpm follows the music's tempo
  beat: boolean // the walk steps, and changes look, on a kick
}
export const REACTIONS = [
  { key: 'pump', name: 'pump', title: 'each kick punches the zoom in' },
  { key: 'lines', name: 'lines', title: 'the bass thickens the lines' },
  { key: 'flash', name: 'flash', title: 'kicks and highs flash the contrast' },
  { key: 'colour', name: 'colour', title: 'the mids flow the colours on, and each kick turns the hue' },
  { key: 'drive', name: 'drive', title: 'the louder, the faster everything moves; the bass pushes the rings out' },
] as const
export const newReacts = (): Reacts => ({
  on: true,
  amount: 1,
  pump: 0.6,
  lines: 0.5,
  flash: 0.4,
  colour: 0.5,
  drive: 0.5,
  follow: false,
  beat: true,
})
// What a browser kept, over the defaults: anything missing or not of its kind is the default's.
export function parseReacts(text: string): Reacts {
  const kept = JSON.parse(text) as Record<string, unknown>
  const out = newReacts()
  for (const [key, value] of Object.entries(out) as [keyof Reacts, unknown][]) {
    const v = kept?.[key]
    if (typeof v === typeof value && (typeof v !== 'number' || (isFinite(v) && v >= 0 && v <= 2)))
      (out as Record<string, unknown>)[key] = v
  }
  return out
}

// The clock's rate the music drives: 1 in silence, faster as it gets louder.
export const driveOf = (h: Hearing, r: Reacts) => (r.on ? 1 + 1.5 * r.drive * r.amount * h.level : 1)

// The drawn scene (fresh from advance) moved to what was heard, and its live clock pushed on by dt seconds.
export function react(scene: Scene, live: Live, h: Hearing, r: Reacts, dt: number) {
  if (!r.on || r.amount <= 0) return
  const a = r.amount
  const set = (knob: { value: number }, address: string, value: number) =>
    (knob.value = clamp(value, hardRange(address)))
  set(scene.frame.zoom, 'frame.zoom', scene.frame.zoom.value * (1 + 0.15 * r.pump * a * h.kick))
  set(scene.line.width, 'line.width', scene.line.width.value * (1 + 1.5 * r.lines * a * h.bass))
  set(
    scene.palette.contrast,
    'palette.contrast',
    scene.palette.contrast.value + 0.6 * r.flash * a * (0.7 * h.kick + 0.3 * h.high),
  )
  set(scene.palette.hue, 'palette.hue', scene.palette.hue.value + 30 * r.colour * a * h.kick)
  live.colour = (((live.colour + 0.4 * r.colour * a * h.mid * dt) % 1) + 1) % 1
  live.drift = (live.drift + 2 * r.drive * a * h.bass * dt) % (2 * Math.PI)
}

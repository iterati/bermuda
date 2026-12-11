import { describe, expect, it } from 'vitest'
import { bandOf, BREAK, driveOf, hear, hit, newEar, newReacts, parseReacts, react, tempoOf } from './audio'
import { LOOKS } from './looks'
import { advance, newLive } from './motion'
import { hardRange } from './scene'

const BIN_HZ = 48000 / 2048
const BINS = 1024
// a spectrum: bass, mids and highs each at a byte level
function spectrum(bass: number, mid: number, high: number) {
  const s = new Uint8Array(BINS)
  for (let i = 0; i < BINS; i++) {
    const hz = i * BIN_HZ
    s[i] = hz < 150 ? bass : hz < 2000 ? mid : hz < 11000 ? high : 0
  }
  return s
}
// music at bpm for seconds at 60 frames a second: a kick in the bass on each beat for 60 ms (with kicks false, a
// breakdown: only a hat's bump in the bass off the beat), steady mids and highs
function play(bpm: number, seconds: number, ear = newEar(), kicks = true) {
  const dt = 1 / 60
  const onsets: number[] = []
  const drops: number[] = []
  for (let f = 0; f < seconds * 60; f++) {
    const t = f * dt
    const into = t % (60 / bpm)
    const h = hear(
      ear,
      spectrum(
        kicks ? (into < 0.06 ? 240 : 90) : into > 0.24 && into < 0.3 ? 115 : 90,
        160 + 30 * Math.sin(t * 3),
        120,
      ),
      BIN_HZ,
      dt,
    )
    if (h.onset) onsets.push(t)
    if (h.drop) drops.push(t)
  }
  return { ear, onsets, drops }
}

describe('the ear', () => {
  it('reads a band as the mean of its bins, squared', () => {
    expect(bandOf(spectrum(255, 0, 0), BIN_HZ, [30, 150])).toBeCloseTo(1)
    expect(bandOf(spectrum(0, 0, 0), BIN_HZ, [30, 150])).toBe(0)
  })

  it('hears silence as nothing', () => {
    const ear = newEar()
    let h = hear(ear, spectrum(0, 0, 0), BIN_HZ, 1 / 60)
    for (let i = 0; i < 120; i++) h = hear(ear, spectrum(0, 0, 0), BIN_HZ, 1 / 60)
    expect([h.level, h.bass, h.mid, h.high, h.kick]).toEqual([0, 0, 0, 0, 0])
    expect(h.onset).toBe(false)
  })

  it('finds a kick on every beat, and the tempo', () => {
    const { ear, onsets } = play(124, 12)
    // the first beats set its threshold; after that, every beat
    const late = onsets.filter((t) => t > 3)
    expect(late.length).toBeGreaterThanOrEqual(17)
    expect(late.length).toBeLessThanOrEqual(19)
    for (const t of late) expect((t % (60 / 124)) * 1000).toBeLessThan(40)
    expect(ear.heard.bpm).toBeGreaterThan(122)
    expect(ear.heard.bpm).toBeLessThan(126)
  })

  it('hears a steady sound as loud, not as nothing', () => {
    const ear = newEar()
    for (let i = 0; i < 60 * 20; i++) hear(ear, spectrum(150, 150, 100), BIN_HZ, 1 / 60)
    expect(ear.heard.level).toBeGreaterThan(0.9)
    expect(ear.heard.mid).toBeGreaterThan(0.9)
  })

  it('keeps every band between 0 and 1 whatever the volume', () => {
    const { ear } = play(128, 4)
    for (const v of [ear.heard.level, ear.heard.bass, ear.heard.mid, ear.heard.high, ear.heard.kick]) {
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThanOrEqual(1)
    }
  })

  it('hears a breakdown when the kick goes, and the drop when it comes back', () => {
    const { ear, drops } = play(124, 8)
    expect(drops).toEqual([]) // the first kick starts the listening, it is no drop
    expect(ear.heard.breakdown).toBe(false)
    play(124, BREAK + 2, ear, false)
    expect(ear.heard.breakdown).toBe(true)
    const back = play(124, 4, ear)
    expect(back.drops).toHaveLength(1)
    expect(back.drops[0]).toBeLessThan(0.1)
    expect(ear.heard.breakdown).toBe(false)
  })

  it('takes a kick by hand at once, but keeps no time by it', () => {
    const ear = newEar()
    hit(ear)
    expect(ear.heard.kick).toBe(1)
    const h = hear(ear, spectrum(0, 0, 0), BIN_HZ, 0.05)
    expect(h.kick).toBeGreaterThan(0.6)
    expect(ear.onsets).toEqual([])
  })

  it('folds a tempo into its octave', () => {
    const beats = (bpm: number, n: number) => Array.from({ length: n }, (_, i) => (i * 60) / bpm)
    expect(tempoOf(beats(120, 3))).toBeUndefined()
    expect(tempoOf(beats(140, 16))).toBeCloseTo(140, 0)
    expect(tempoOf(beats(70, 16))).toBeCloseTo(140, 0)
    expect(tempoOf(beats(174, 16))).toBeCloseTo(87, 0)
  })
})

describe('reacting', () => {
  const look = LOOKS[0]
  const heard = { level: 1, bass: 1, mid: 1, high: 1, kick: 1, onset: true, breakdown: false, drop: false }

  it('moves nothing while off, at amount 0 or in silence', () => {
    const still = advance(look, newLive(), 0, 60)
    for (const r of [
      { ...newReacts(), on: false },
      { ...newReacts(), amount: 0 },
    ]) {
      const s = advance(look, newLive(), 0, 60)
      react(s, newLive(), heard, r, 1 / 60)
      expect(s).toEqual(still)
    }
    const s = advance(look, newLive(), 0, 60)
    react(s, newLive(), { ...heard, level: 0, bass: 0, mid: 0, high: 0, kick: 0, onset: false }, newReacts(), 1 / 60)
    expect(s).toEqual(still)
    expect(driveOf({ ...heard, level: 0 }, newReacts())).toBe(1)
  })

  it('pumps the zoom, thickens the lines and flows the colours, inside the hard ranges', () => {
    const live = newLive()
    const s = advance(look, live, 0, 60)
    react(s, live, heard, { ...newReacts(), amount: 2, pump: 2, lines: 2, flash: 2, colour: 2, breathe: 2 }, 1 / 60)
    expect(s.frame.zoom.value).toBeGreaterThan(look.frame.zoom.value)
    expect(s.levels[0].affine.scale.value).toBeGreaterThan(look.levels[0].affine.scale.value)
    expect(s.line.width.value).toBeGreaterThan(look.line.width.value)
    expect(s.line.width.value).toBeLessThanOrEqual(hardRange('line.width')[1])
    expect(s.palette.contrast.value).toBeLessThanOrEqual(hardRange('palette.contrast')[1])
    expect(live.colour).toBeGreaterThan(0)
    expect(driveOf(heard, newReacts())).toBeGreaterThan(1)
  })

  it('swings the frame round a notch a kick, kept in its hard range', () => {
    const live = newLive()
    let turn = 0
    for (let i = 0; i < 60; i++) {
      const s = advance(look, live, 0, 60)
      react(s, live, { ...heard, kick: Math.exp(-i / 60 / 0.14) }, { ...newReacts(), spin: 1 }, 1 / 60)
      turn = s.frame.turn.value
      expect(Math.abs(turn)).toBeLessThanOrEqual(360)
    }
    expect(live.spin).toBeGreaterThan(9)
    expect(live.spin).toBeLessThan(13)
    expect(turn).toBeCloseTo(look.frame.turn.value + live.spin)
  })

  it('keeps what a browser saved, the rest the defaults', () => {
    expect(parseReacts('{"amount":1.5,"follow":true,"pump":"x","flash":99}')).toEqual({
      ...newReacts(),
      amount: 1.5,
      follow: true,
    })
  })
})

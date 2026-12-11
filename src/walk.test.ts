import { describe, expect, it } from 'vitest'
import { LOOKS } from './looks'
import { advance, easeTo, newLive, setKnob } from './motion'
import { knobsOf, resolve, type Scene } from './scene'
import { another, fadeAt, kindOfStep, SPANS, REROLL, reroll, span, turn } from './walk'

// a seeded random, so a test's steps are the same each run
const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
const moved = (a: Scene, b: Scene) =>
  knobsOf(b)
    .filter(({ address, knob }) => resolve(a, address)!.value !== knob.value)
    .map(({ address }) => address)

describe('the walk', () => {
  it('mostly turns and sometimes rerolls, a change of look on its own clock', () => {
    const r = seeded(7)
    const n = 20000
    const count = { turn: 0, reroll: 0 }
    for (let i = 0; i < n; i++) count[kindOfStep(r)]++
    expect(count.reroll / n).toBeCloseTo(REROLL, 1)
    expect(count.turn + count.reroll).toBe(n)
  })

  it('names its spans', () => {
    expect(SPANS.map(span)).toEqual(['10s', '20s', '30s', '1m', '2m', '5m'])
    expect(span(90)).toBe('1m 30s')
  })

  it('turns a knob or two of the look, not its structure', () => {
    const r = seeded(3)
    for (const look of LOOKS) {
      const next = turn(look, r)
      expect(moved(look, next).length).toBeGreaterThan(0)
      expect(knobsOf(next).map((k) => k.address)).toEqual(knobsOf(look).map((k) => k.address))
    }
  })

  it('rerolls a look onto one of its presets, its macros anywhere', () => {
    const r = seeded(11)
    const look = LOOKS[0]
    const picks = new Set<number>()
    for (let i = 0; i < 40; i++) {
      const { scene, preset } = reroll(look, r)
      picks.add(preset)
      expect(scene.name).toBe(look.name)
      for (const m of scene.macros) expect(m.value).toBeGreaterThanOrEqual(0)
    }
    // none, and every preset, come up
    expect(picks.size).toBe(look.presets.length + 1)
  })

  it('changes to another look', () => {
    const r = seeded(5)
    for (let i = 0; i < 50; i++) expect(another(LOOKS, LOOKS[2].name, r)!.name).not.toBe(LOOKS[2].name)
    expect(another([LOOKS[0]], LOOKS[0].name, r)).toBeUndefined()
  })

  it('fades the fader across, smoothly, and lands', () => {
    const f = { from: 0, to: 1, start: 1000, seconds: 2 }
    expect(fadeAt(f, 1000)).toBe(0)
    expect(fadeAt(f, 2000)).toBeCloseTo(0.5)
    expect(fadeAt(f, 9000)).toBe(1)
  })
})

describe('a knob eased to a new value', () => {
  const look = LOOKS[0]
  const zoom = (s: Scene) => s.frame.zoom.value

  it('blends there over the time given, and holds it after', () => {
    const live = newLive()
    advance(look, live, 0.01, 60)
    const next = setKnob(look, 'frame.zoom', zoom(look) * 2)
    easeTo(live, look, next, 1)
    const at = (dt: number) => zoom(advance(next, live, dt, 60))
    const quarter = at(0.25)
    expect(quarter).toBeGreaterThan(zoom(look))
    expect(quarter).toBeLessThan(zoom(look) * 1.5)
    expect(at(0.5)).toBeGreaterThan(quarter)
    expect(at(0.5)).toBeCloseTo(zoom(next))
    expect(at(0.1)).toBe(zoom(next))
    expect(live.ease.size).toBe(0)
  })

  it('takes the short way round a knob that comes round', () => {
    const live = newLive()
    const a = setKnob(look, 'palette.hue', 170)
    advance(a, live, 0.01, 60)
    const b = setKnob(a, 'palette.hue', -170)
    easeTo(live, a, b, 1)
    const mid = advance(b, live, 0.5, 60).palette.hue.value
    // 170 to -170 the short way passes 180, not 0
    expect(Math.abs(mid)).toBeGreaterThan(170)
  })
})

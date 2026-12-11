import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { newDeck } from './deck'
import { LOOKS } from './looks'
import { attach, ECHO_MS, JOG_STEP, KNOB_STEP, ring, type Message } from './midi'
import {
  BPM,
  defaultAction,
  defaultLights,
  DJ2GO2,
  homeKnob,
  nudge,
  nudgeBpm,
  NUDGES,
  withDefaults,
  XTOUCH,
  type Shown,
} from './play'
import { setKnob } from './motion'

const look = () => structuredClone(LOOKS[0])
const xt = (m: Omit<Message, 'surface'>): Message => ({ ...m, surface: XTOUCH })
const dj = (m: Omit<Message, 'surface'>): Message => ({ ...m, surface: DJ2GO2 })
const press = (channel: number, number: number) => ({ kind: 'note' as const, channel, number, value: 1 })

describe("the X-Touch Mini's defaults", () => {
  it('turns its knobs into nudges by their clicks, and a push into putting the knob back', () => {
    expect(defaultAction(xt({ kind: 'cc', channel: 1, number: 0x10, value: 0, delta: 3 * KNOB_STEP }))).toEqual({
      nudge: 0,
      clicks: 3,
    })
    expect(defaultAction(xt({ kind: 'cc', channel: 1, number: 0x17, value: 0, delta: -2 * KNOB_STEP }))).toEqual({
      nudge: 7,
      clicks: -2,
    })
    expect(defaultAction(xt(press(1, 0x22)))).toEqual({ home: 2 })
  })

  it('plays looks from its top row, its fader on A/B, and its other buttons', () => {
    expect(defaultAction(xt(press(1, 0x59)))).toEqual({ look: 0 })
    expect(defaultAction(xt(press(1, 0x2d)))).toEqual({ look: 7 })
    expect(defaultAction(xt({ kind: 'cc', channel: 9, number: 128, value: 0.25, fader: true }))).toEqual({
      fader: 0.25,
    })
    expect(defaultAction(xt(press(1, 0x5b)))).toEqual({ look: 'previous' })
    expect(defaultAction(xt(press(1, 0x5c)))).toEqual({ look: 'next' })
    expect(defaultAction(xt(press(1, 0x5f)))).toEqual({ walk: 'step' })
    expect(defaultAction(xt(press(1, 0x5d)))).toEqual({ restore: true })
    expect(defaultAction(xt(press(1, 0x56)))).toEqual({ preset: 'next' })
    expect(defaultAction(xt(press(1, 0x5e)))).toEqual({ pause: true })
    expect(defaultAction(xt(press(1, 0x58)))).toEqual({ cut: true })
    expect(defaultAction(xt(press(1, 0x57)))).toEqual({ walk: 'toggle' })
    expect(defaultAction(xt(press(1, 0x54)))).toEqual({ knobs: 'a' })
    expect(defaultAction(xt(press(1, 0x55)))).toEqual({ knobs: 'b' })
  })

  it('does nothing for a controller it does not know', () => {
    expect(defaultAction({ ...press(1, 0x59) })).toBeUndefined()
  })
})

describe("the DJ2GO2's defaults", () => {
  it('plays deck 1 on A and deck 2 on B, and the crossfader on A/B', () => {
    expect(defaultAction(dj({ kind: 'cc', channel: 16, number: 8, value: 0.75, fader: true }))).toEqual({
      fader: 0.75,
    })
    expect(defaultAction(dj({ kind: 'cc', channel: 2, number: 6, value: 0, delta: -2 * JOG_STEP }))).toEqual({
      jog: -2,
      side: 'b',
    })
    expect(defaultAction(dj({ kind: 'note', channel: 1, number: 0x50, value: 1 }))).toEqual({ touch: true, side: 'a' })
    expect(defaultAction(dj({ kind: 'note', channel: 1, number: 0x50, value: 0 }))).toEqual({ touch: false, side: 'a' })
    // any other button acts on its press alone
    expect(defaultAction(dj({ kind: 'note', channel: 1, number: 0x00, value: 0 }))).toBeUndefined()
    expect(defaultAction(dj(press(1, 0x00)))).toEqual({ look: 'next', side: 'a' })
    expect(defaultAction(dj(press(2, 0x01)))).toEqual({ restore: true, side: 'b' })
    expect(defaultAction(dj(press(1, 0x02)))).toEqual({ preset: 'next', side: 'a' })
    expect(defaultAction(dj(press(2, 0x1b)))).toEqual({ knobs: 'b' })
    expect(defaultAction(dj(press(6, 0x16)))).toEqual({ preset: 2, side: 'b' })
    expect(defaultAction(dj(press(16, 0x03)))).toEqual({ look: 'random', side: 'b' })
  })

  it("sets its deck's speed by its pitch fader: 1x through the middle, 4x pulled down and 1/4x pushed up", () => {
    const pitch = (value: number) => {
      const a = defaultAction(dj({ kind: 'cc', channel: 2, number: 9, value, fader: true }))
      return a && 'pitch' in a ? a.pitch : NaN
    }
    expect(pitch(0.5)).toBe(1)
    expect(pitch(0.51)).toBe(1)
    expect(pitch(1)).toBeCloseTo(4)
    expect(pitch(0)).toBeCloseTo(1 / 4)
  })
})

describe('the nudges', () => {
  it('step a knob, scale one that spans scales, and wrap one that comes round', () => {
    const s = look()
    const zoom = s.frame.zoom.value
    expect(nudge(s, NUDGES[0], 2).frame.zoom.value).toBeCloseTo(zoom * 1.04 ** 2)
    expect(nudge(s, NUDGES[0], 10000).frame.zoom.value).toBe(8)
    const turned = setKnob(s, 'frame.turn', 358)
    expect(nudge(turned, NUDGES[1], 1).frame.turn.value).toBeCloseTo(-358)
  })

  it("puts a knob back to its look's own", () => {
    const s = look()
    const moved = nudge(s, NUDGES[4], 20)
    expect(homeKnob(moved, LOOKS[0], NUDGES[4]).palette.hue.value).toBe(LOOKS[0].palette.hue.value)
  })

  it('turns the speed inside its range', () => {
    expect(nudgeBpm(60, 1)).toBeCloseTo(61.8)
    expect(nudgeBpm(60, 1000)).toBe(BPM[1])
    expect(nudgeBpm(60, -1000)).toBe(BPM[0])
  })
})

describe('the default lights', () => {
  const shown = (over: Partial<Shown> = {}): Shown => ({
    pair: { a: look(), b: structuredClone(LOOKS[3]) },
    side: 'a',
    fader: 0,
    bpm: 60,
    running: true,
    walking: false,
    looks: LOOKS,
    presets: { a: -1, b: 1 },
    decks: { a: newDeck(), b: newDeck() },
    ...over,
  })

  it('light the look on show, the side, the decks and the pads, each for its own controller', () => {
    const lights = defaultLights(shown())
    expect(lights.get(`${XTOUCH}|note 1/89`)).toEqual([0x90, 0x59, 1])
    expect(lights.get(`${XTOUCH}|note 1/90`)).toEqual([0x90, 0x5a, 0])
    expect(lights.get(`${XTOUCH}|note 1/84`)).toEqual([0x90, 0x54, 1])
    expect(lights.get(`${XTOUCH}|note 1/94`)).toEqual([0x90, 0x5e, 1])
    expect(lights.get(`${DJ2GO2}|note 1/0`)).toEqual([0x90, 0, 1])
    expect(lights.get(`${DJ2GO2}|note 2/0`)).toEqual([0x91, 0, 0])
    expect(lights.get(`${DJ2GO2}|note 6/21`)).toEqual([0x95, 0x15, 1])
    const b = defaultLights(shown({ side: 'b', fader: 1 }))
    expect(b.get(`${XTOUCH}|note 1/89`)).toEqual([0x90, 0x59, 0])
    expect(b.get(`${XTOUCH}|note 1/41`)).toEqual([0x90, 0x29, 1])
    expect(b.get(`${XTOUCH}|note 1/85`)).toEqual([0x90, 0x55, 1])
    expect(b.get(`${DJ2GO2}|note 2/27`)).toEqual([0x91, 0x1b, 1])
    expect(b.get(`${DJ2GO2}|note 2/0`)).toEqual([0x91, 0, 1])
    // cue lights on a deck playing backwards
    expect(lights.get(`${DJ2GO2}|note 1/1`)).toEqual([0x90, 1, 0])
    const back = { a: newDeck(), b: { ...newDeck(), rate: -2 } }
    expect(defaultLights(shown({ decks: back })).get(`${DJ2GO2}|note 2/1`)).toEqual([0x91, 1, 1])
  })

  it('give way to what a learned control shows', () => {
    const learned = new Map([['note 1/89', [0x90, 0x59, 0]]])
    const all = withDefaults(learned, defaultLights(shown()))
    expect(all.get('note 1/89')).toEqual([0x90, 0x59, 0])
    expect(all.has(`${XTOUCH}|note 1/89`)).toBe(false)
    expect(all.has(`${XTOUCH}|note 1/90`)).toBe(true)
  })
})

describe('the lights reach their own controller alone', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('sends the X-Touch its rings and LEDs, the DJ2GO2 its LEDs, and a generic controller neither', () => {
    type Port = { name: string; state: string; onmidimessage: ((e: unknown) => void) | null }
    const sent: Record<string, number[][]> = { xt: [], dj: [], other: [] }
    const port = (name: string): Port => ({ name, state: 'connected', onmidimessage: null })
    const inputs = [port('X-TOUCH MINI'), port('Numark MixTrack Go'), port('Other knobs')]
    const access = {
      inputs: new Map(inputs.map((p) => [p.name, p])),
      outputs: new Map(
        (['xt', 'dj', 'other'] as const).map((k, i) => [
          k,
          { name: inputs[i].name, state: 'connected', send: (b: number[]) => sent[k].push(b) },
        ]),
      ),
      onstatechange: null,
    } as unknown as MIDIAccess
    const s = look()
    const stop = attach(
      access,
      () =>
        defaultLights({
          pair: { a: s, b: s },
          side: 'a',
          fader: 0,
          bpm: 60,
          running: false,
          walking: false,
          looks: LOOKS,
          presets: { a: -1, b: -1 },
          decks: { a: newDeck(), b: newDeck() },
        }),
      { message: () => {}, inputs: () => {} },
    )
    // the generic controller has spoken, so it would be sent what any controller takes
    inputs[2].onmidimessage!({ data: new Uint8Array([0xb0, 1, 0]), target: inputs[2] })
    vi.advanceTimersByTime(ECHO_MS)
    expect(sent.other).toEqual([])
    // its rings on CC 48-55 and its LEDs at 127
    expect(sent.xt).toContainEqual([0xb0, 0x30 + 7, ring(Math.log(60 / BPM[0]) / Math.log(BPM[1] / BPM[0]))])
    expect(sent.xt).toContainEqual([0x90, 0x59, 127])
    expect(sent.xt.some(([status, n]) => status === 0x90 && n === 0)).toBe(false)
    expect(sent.dj).toContainEqual([0x90, 0, 127])
    expect(sent.dj.some(([status]) => (status & 0xf0) === 0xb0)).toBe(false)
    stop()
  })
})

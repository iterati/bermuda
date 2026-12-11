// MIDI learn: a controller's control changes (CC), each mapped to a knob or a macro of the look and saved in
// its JSON (Scene.midi), or to the A/B fader, and its buttons (notes), each a trigger of the app (both kept as the
// app's Controls). A knob takes the control's 0 to 127
// over its play range, else its hard range; a macro over 0 to 1. The controller is kept showing the look: each
// encoder gets its knob's value back on its own CC, so its ring shows it, and each button's LED is lit by its note.
//
// Two controllers are known by their port's name and spoken to in their own terms (surfaces, below), as twinky's
// midi.py does: the Behringer X-Touch Mini in its MC (Mackie Control) mode and the Numark DJ2GO2. Their endless
// knobs and jog wheels come in as steps (Message.delta), their faders as faders (Message.fader, learned with
// pickup), and what the app sends back is put into the messages each one's rings and LEDs answer to.
import { setMacro, update } from './motion'
import {
  clamp,
  playRange,
  resolve,
  type Controls,
  type Midi,
  type MidiTarget,
  type Scene,
  type Trigger,
  type TriggerTarget,
} from './scene'

// What the next control learns: a knob or macro of the look, the A/B fader, or a button's trigger.
export type Learning = MidiTarget | { fader: true } | TriggerTarget
// value 0 to 1; delta, for an endless knob or a jog wheel, the step it turned (a share of 0 to 1) in place of a
// value; fader, a physical fader, which learns with pickup
export type Message = {
  kind: 'cc' | 'note'
  channel: number
  number: number
  value: number
  delta?: number
  fader?: true
  surface?: string // the known controller it came from, by its surface's name
}

// A channel's pitch bend (the X-Touch Mini's fader in MC mode), kept as control 128, past the CCs' 0 to 127.
export const BEND = 128

export const HAS_MIDI = 'requestMIDIAccess' in navigator
export const ECHO_MS = 33 // the fastest each control is sent its value, about 30 a second
export const HOLD_MS = 250 // a control a hand moves is not sent its value for this long after

export const keyOf = (kind: 'cc' | 'note', channel: number, number: number) => `${kind} ${channel}/${number}`

// A generic controller's message: a CC, a note on or off, or a pitch bend as control BEND; else undefined.
function plain(data: Uint8Array): Message | undefined {
  const [status, number, value] = data
  const channel = (status & 0x0f) + 1
  if ((status & 0xf0) === 0xb0) return { kind: 'cc', channel, number, value: value / 127 }
  if ((status & 0xf0) === 0xe0)
    return { kind: 'cc', channel, number: BEND, value: (number | (value << 7)) / 16383, fader: true }
  // a note on at velocity 0 is a release
  if ((status & 0xe0) === 0x80)
    return { kind: 'note', channel, number, value: (status & 0xf0) === 0x90 ? value / 127 : 0 }
}

// A controller known by its port's name. read turns what it sends into a message (null to drop it, undefined to
// read it as any controller's); show turns what the app would send any controller (echoes' bytes) into what it
// answers to, or undefined for none of its own; hello is sent as it connects, and every LED again each resend ms.
export type Surface = {
  name: string
  read: (data: Uint8Array) => Message | null | undefined
  show: (bytes: number[]) => number[] | undefined
  hello: number[][]
  resend?: number
}

export const XTOUCH = 'X-Touch Mini'
export const DJ2GO2 = 'DJ2GO2'
export const KNOB_STEP = 1 / 48 // an X-Touch knob's click: two turns end to end
export const JOG_STEP = 1 / 256 // a DJ2GO2 jog wheel's click

// The X-Touch Mini in MC mode, as twinky drives it: its knobs CC 16-23 on channel 1, 1-63 clockwise and 65-127
// anticlockwise (the clicks, quicker turned the more); its rings CC 48-55, lit from the left to a place 1 to 11;
// its fader a pitch bend on channel 9; its buttons and their LEDs notes on channel 1, lit at 127.
const XT_KNOBS = 0x10
const XT_RINGS = 0x30
const XT_NOTES = new Set([
  ...[0x20, 0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27], // the knobs pushed
  ...[0x59, 0x5a, 0x28, 0x29, 0x2a, 0x2b, 0x2c, 0x2d], // the top row
  ...[0x54, 0x55, 0x56, 0x57, 0x58, 0x5b, 0x5c, 0x5d, 0x5e, 0x5f], // the bottom row and the layer buttons
])
export const ring = (value: number) => (2 << 4) | (1 + Math.round(value * 10))
export function xTouchMini(): Surface {
  return {
    name: XTOUCH,
    read: (data) => {
      const [status, number, value] = data
      if (status === 0xb0 && number >= XT_KNOBS && number < XT_KNOBS + 8)
        return value & 0x3f
          ? { kind: 'cc', channel: 1, number, value: 0, delta: (value < 64 ? value : -(value - 64)) * KNOB_STEP }
          : null
    },
    show: ([status, number, value]) => {
      if (status === 0xb0 && number >= XT_KNOBS && number < XT_KNOBS + 8)
        return [0xb0, XT_RINGS + number - XT_KNOBS, ring(value / 127)]
      if (status === 0x90 && XT_NOTES.has(number)) return [0x90, number, value ? 127 : 0]
    },
    // MC mode, which it keeps through a power off; its global channel is unknown, so the switch goes on all 16
    hello: Array.from({ length: 16 }, (_, c) => [0xb0 | c, 127, 1]),
  }
}

// The DJ2GO2 (Windows names it "Numark MixTrack Go"): each deck on channel 1 and 2, its pads on 5 and 6, the
// crossfader (CC 8) and the loads on 16. A pitch fader is 14 bits, CC 9 its high 7 and CC 41 its low; a jog wheel
// CC 6, 1-63 clicks on and 65-127 back. Its LEDs light at 127. Left alone it plays a demo chase round its LEDs
// until software asks who it is, and again once it hears nothing for a while: so it is asked as it connects and
// sent every LED each second.
const DJ_PITCH = 0x09
const DJ_PITCH_FINE = 0x29
const DJ_JOG = 0x06
const DJ_XFADER = 0x08
export const IDENTITY_REQUEST = [0xf0, 0x7e, 0x7f, 0x06, 0x01, 0xf7]
export function dj2go2(): Surface {
  const pitch = [
    [64, 0],
    [64, 0],
  ]
  return {
    name: DJ2GO2,
    read: (data) => {
      const [status, number, value] = data
      if ((status & 0xf0) !== 0xb0) return
      const channel = (status & 0x0f) + 1
      if (channel <= 2 && (number === DJ_PITCH || number === DJ_PITCH_FINE)) {
        pitch[channel - 1][number === DJ_PITCH ? 0 : 1] = value
        const [high, low] = pitch[channel - 1]
        return { kind: 'cc', channel, number: DJ_PITCH, value: ((high << 7) | low) / 16383, fader: true }
      }
      if (channel <= 2 && number === DJ_JOG)
        return value & 0x7f
          ? { kind: 'cc', channel, number, value: 0, delta: (value < 64 ? value : value - 128) * JOG_STEP }
          : null
      if (channel === 16 && number === DJ_XFADER)
        return { kind: 'cc', channel, number, value: value / 127, fader: true }
    },
    // its LEDs only: the decks' below the X-Touch's notes, the pads' and the master's
    show: ([status, number, value]) => {
      const channel = (status & 0x0f) + 1
      if ((status & 0xf0) !== 0x90) return
      if ((channel <= 2 && number < 0x20) || channel === 5 || channel === 6 || channel === 16)
        return [status, number, value ? 127 : 0]
    },
    hello: [IDENTITY_REQUEST],
    resend: 1000,
  }
}

// The surface for a port by its name, a fresh one (a DJ2GO2 holds its pitch faders' halves), or undefined.
export function surfaceOf(name: string): Surface | undefined {
  if (/x-touch mini/i.test(name)) return xTouchMini()
  if (/mixtrack go|dj2go/i.test(name)) return dj2go2()
}

// Hear every input of the access, inputs plugged in later too, and keep sending the controllers the messages
// read() gives (each keyed as echoes() keys it, or `${surface}|${key}` for one known controller alone), each once
// it changes. A known controller (a surface) is sent them in its own terms, whether it has
// spoken yet or not; any other only once its input has sent something, so never other gear or a through port
// that would play them back. Returns the hang-up.
export function attach(
  access: MIDIAccess,
  read: () => Map<string, number[]>,
  on: { message: (m: Message) => void; inputs: (names: string[]) => void },
) {
  const surfaces = new Map<string, Surface | undefined>() // by port name, each made once
  const surface = (name: string) => {
    if (!surfaces.has(name)) surfaces.set(name, surfaceOf(name))
    return surfaces.get(name)
  }
  const sent = new Map<string, Map<string, string>>() // by output, what each key was last sent
  const sentTo = (name: string) => sent.get(name) ?? sent.set(name, new Map()).get(name)!
  const resent = new Map<string, number>() // by output, when its every LED was last sent
  const greeted = new Set<string>() // the outputs sent their hello since they connected
  const moved = new Map<string, number>()
  const heard = new Set<string>()
  const onMessage = (e: MIDIMessageEvent) => {
    const data = e.data!
    const name = (e.target as MIDIInput).name!
    if (data.length < 3) return
    heard.add(name)
    const known = surface(name)
    const read = known?.read(data)
    if (read === null) return
    const plainly = read ?? plain(data)
    if (!plainly) return
    const m = known ? { ...plainly, surface: known.name } : plainly
    const key = keyOf(m.kind, m.channel, m.number)
    if (m.kind === 'cc') {
      // a turned encoder or a fader holds the value it sent, so it is not sent it back; an endless knob shows
      // nothing of its own, so its ring follows it at once
      if (m.delta === undefined) {
        for (const o of access.outputs.values()) sentTo(o.name!).set(key, String([...data]))
        moved.set(key, performance.now())
      }
      on.message(m)
      return
    }
    // a button pressed or let go may have set its own LED, so it is sent its state again; a press is a note on,
    // and a known controller's release is heard too (the DJ2GO2's jog wheel let go)
    for (const s of sent.values()) s.delete(key)
    if (m.value > 0 || m.surface) on.message(m)
  }
  const send = (output: MIDIOutput, bytes: number[]) => {
    try {
      output.send(bytes)
    } catch {
      // a SysEx message without SysEx access: the DJ2GO2 keeps its demo chase
    }
  }
  const plug = () => {
    // setting onmidimessage opens the port
    access.inputs.forEach((input) => (input.onmidimessage = onMessage))
    // a controller plugged in shows nothing yet, and a known one is greeted again
    sent.clear()
    for (const o of access.outputs.values()) if (o.state !== 'connected') greeted.delete(o.name!)
    on.inputs([...access.inputs.values()].filter((i) => i.state === 'connected').map((i) => i.name!))
  }
  plug()
  access.onstatechange = plug
  const echo = setInterval(() => {
    const now = performance.now()
    const outputs = [...access.outputs.values()].filter((o) => o.state === 'connected')
    let echoes: Map<string, number[]> | undefined
    for (const output of outputs) {
      const name = output.name!
      const s = surface(name)
      if (!s && !heard.has(name)) continue
      if (s && !greeted.has(name)) {
        greeted.add(name)
        for (const bytes of s.hello) send(output, bytes)
      }
      if (s?.resend && now - (resent.get(name) ?? -Infinity) >= s.resend) {
        resent.set(name, now)
        sent.delete(name)
      }
      echoes ??= read()
      const to = sentTo(name)
      for (const [key, generic] of echoes) {
        // a key `${surface}|...` is for that surface alone
        const bar = key.indexOf('|')
        if (bar >= 0 && key.slice(0, bar) !== s?.name) continue
        const bytes = s ? s.show(generic) : generic[1] < 128 ? generic : undefined
        if (!bytes || to.get(key) === String(bytes) || now - (moved.get(key) ?? -Infinity) < HOLD_MS) continue
        to.set(key, String(bytes))
        send(output, bytes)
      }
    }
  }, ECHO_MS)
  return () => {
    clearInterval(echo)
    access.onstatechange = null
    access.inputs.forEach((input) => (input.onmidimessage = null))
  }
}

const targetKey = (t: Learning) =>
  'knob' in t
    ? `knob ${t.knob}`
    : 'macro' in t
      ? `macro ${t.macro}`
      : 'fader' in t
        ? 'fader'
        : 'slot' in t
          ? `slot ${t.slot}`
          : `mode ${t.mode}`

export const same = (a: Learning, b: Learning) => targetKey(a) === targetKey(b)

export const mappingOf = (scene: Scene, t: MidiTarget) => scene.midi?.find((m) => same(m, t))

type Control = { channel: number; control: number; pickup?: true }

export const label = (m: Control | Trigger) =>
  `ch${m.channel} ${'note' in m ? `note ${m.note}` : m.control === BEND ? 'bend' : `cc${m.control}`}`

// Where a mapping's knob or macro sits, 0 to 1 over the control's range.
export function positionOf(scene: Scene, map: Midi): number {
  if ('macro' in map) return scene.macros.find((m) => m.id === map.macro)!.value
  const knob = resolve(scene, map.knob)!
  const [lo, hi] = playRange(map.knob, knob)
  return clamp((knob.value - lo) / (hi - lo), [0, 1])
}

// A pickup fader at its last position takes over from a value at a position, 0 to 1, once it comes within a step
// of it or passes it; until then it waits.
const near = (position: number, at: number | undefined) => at !== undefined && Math.abs(at - position) <= 1 / 127 + 1e-9
export const takes = (position: number, last: number | undefined, value: number) =>
  near(position, last) || near(position, value) || (last !== undefined && (last - position) * (value - position) < 0)
export const waiting = (map: Control, position: number, positions: ReadonlyMap<string, number>) =>
  !!map.pickup && !near(position, positions.get(keyOf('cc', map.channel, map.control)))

// Map a control change to a target, on a draft: the control's old mapping and the target's go. A known fader
// learns with pickup.
export function learn(draft: Scene, t: MidiTarget, m: Message) {
  draft.midi = [
    ...(draft.midi ?? []).filter((x) => !(x.channel === m.channel && x.control === m.number) && !same(x, t)),
    { channel: m.channel, control: m.number, ...(m.fader ? { pickup: true as const } : {}), ...t },
  ]
}

// The triggers with a note mapped to a target: the note's old trigger and the target's go.
export const learnTrigger = (triggers: Trigger[], t: TriggerTarget, m: Message): Trigger[] => [
  ...triggers.filter((x) => !(x.channel === m.channel && x.note === m.number) && !same(x, t)),
  { channel: m.channel, note: m.number, ...t },
]

export function unmap(draft: Scene, t: MidiTarget) {
  if (draft.midi) draft.midi = draft.midi.filter((m) => !same(m, t))
}

// Where a control change puts a target at a position: its value, or for an endless knob a step from there.
export const moveTo = (position: number, m: Message) =>
  m.delta === undefined ? m.value : clamp(position + m.delta, [0, 1])

// The scene with a control change on what it drives, or the scene itself when it drives nothing, or when it
// is a pickup fader that has not passed its target since its last position.
export function drive(scene: Scene, m: Message, last?: number): Scene {
  const map = scene.midi?.find((x) => x.channel === m.channel && x.control === m.number)
  if (!map) return scene
  const position = positionOf(scene, map)
  if (map.pickup && m.delta === undefined && !takes(position, last, m.value)) return scene
  const to = moveTo(position, m)
  return update(scene, (d) => {
    if ('macro' in map) return setMacro(d, map.macro, to)
    const knob = resolve(d, map.knob)!
    const [lo, hi] = playRange(map.knob, knob)
    knob.value = clamp(lo + (hi - lo) * to, [lo, hi])
  })
}

// What the controller should show: each encoder its value on its own CC (a pickup fader cannot move, so none),
// the A/B fader's CC its place when that is no pickup fader, and each button's LED on (velocity 1) or off (0) by
// its note, keyed as attach() keys the controls.
export function echoes(
  scene: Scene,
  controls: Controls,
  fader: number,
  lit: (t: Trigger) => boolean,
): Map<string, number[]> {
  const out = new Map<string, number[]>()
  const cc = (m: Control, at: number) =>
    !m.pickup && out.set(keyOf('cc', m.channel, m.control), [0xb0 | (m.channel - 1), m.control, Math.round(at * 127)])
  for (const m of scene.midi ?? []) cc(m, positionOf(scene, m))
  if (controls.fader) cc(controls.fader, fader)
  for (const t of controls.buttons)
    out.set(keyOf('note', t.channel, t.note), [0x90 | (t.channel - 1), t.note, lit(t) ? 1 : 0])
  return out
}

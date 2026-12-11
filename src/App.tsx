// Bermuda: the picture, and over it (Stage) or beside it (Edit) the fader from scene A to scene B, the chain,
// the picked chip's knobs, the modulators, the macros, MIDI and the bank. The controls edit one side, A or B; every
// change is instant, and so is MIDI, which plays the side being edited and the fader.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { hear, hit, newEar, newReacts, parseReacts, type Reacts } from './audio'
import { listen, type Input, type Source } from './listen'
import { LOOKS } from './looks'
import {
  attach,
  drive,
  echoes,
  HAS_MIDI,
  keyOf,
  learn,
  learnTrigger,
  moveTo,
  takes,
  waiting,
  type Learning,
} from './midi'
import { morphSize } from './morph'
import { jog, newDeck } from './deck'
import { applyPreset, capturePreset, easeTo, newLive, setKnob, update } from './motion'
import {
  allLevels,
  CHIPS,
  depthOf,
  hardRange,
  knobsOf,
  MAX_DEPTH,
  MAX_LEVELS,
  parseControls,
  parseScene,
  resolve,
  type Address,
  type Controls,
  type Edge,
  type Scene,
} from './scene'
import { Bank } from './ui/Bank'
import { Chain } from './ui/Chain'
import { CtlContext, Section, type Ctl } from './ui/controls'
import { Fader } from './ui/Fader'
import { KnobDetail } from './ui/KnobDetail'
import { Listen } from './ui/Listen'
import { Midi } from './ui/Midi'
import { Macros, Modulators } from './ui/Motion'
import {
  BPM_HOME,
  defaultAction,
  defaultLights,
  homeKnob,
  nudge,
  nudgeBpm,
  NUDGES,
  withDefaults,
  type Action,
} from './play'
import { Picture, type Side } from './ui/Picture'
import {
  another,
  BACK_STEPS,
  fadeAt,
  GLIDE,
  SPANS,
  kindOfStep,
  newWalk,
  PACE_NAMES,
  PACES,
  reroll,
  turn,
  SKIP_FADE,
  type Back,
  type Fade,
  span,
  type Step,
} from './walk'
import { Player } from './ui/Player'

// a phone, or any screen with ?play: the player alone (Player.tsx), the walk playing; ?full the whole app anywhere
const QUERY = new URLSearchParams(location.search)
const PLAYER =
  !QUERY.has('full') && (QUERY.has('play') || matchMedia('(pointer: coarse) and (max-width: 900px)').matches)

const STORE = 'bermuda.looks'
const CONTROLS = 'bermuda.midi'
const REACTS = 'bermuda.listen'
const LATE = 2000 // ms past its time a walk on the beat waits for a kick before it steps anyway
const HEAR_EVERY = 10 // ms between the ear's hearings
const ON_BEAT = 0.15 // seconds after a kick that a walk on the beat takes as on it
const DROP_FADE = 0.4 // seconds the new look takes to come in on a drop, near enough a cut
const CALM = 2 // in a breakdown the walk steps this many times slower, and the look holds up to this many spans

// What this browser keeps under a key, parsed: a store that fails its parse is set aside whole, so the next save
// does not write over what did parse.
function loadStored<T>(what: string, key: string, parse: (text: string) => T, empty: T): { value: T; error?: string } {
  const text = localStorage.getItem(key)
  if (!text) return { value: empty }
  try {
    return { value: parse(text) }
  } catch (err) {
    localStorage.setItem(`${key}.broken`, text)
    localStorage.removeItem(key)
    return { value: empty, error: `${what} moved to ${key}.broken: ${(err as Error).message}` }
  }
}

// Why a pair of scenes cannot play, alone or morphed into each other, past the shader's limits; or undefined.
function refusal(pair: Record<Side, Scene>): string | undefined {
  for (const s of [pair.a, pair.b])
    if (allLevels(s.levels).length > MAX_LEVELS || depthOf(s.levels) > MAX_DEPTH)
      return `a scene holds at most ${MAX_LEVELS} levels, ${MAX_DEPTH} deep`
  const { levels, depth } = morphSize(pair.a, pair.b)
  if (levels > MAX_LEVELS || depth > MAX_DEPTH)
    return `A into B morphs through ${levels} levels, ${depth} deep; the shader holds ${MAX_LEVELS}, ${MAX_DEPTH} deep`
}

const other = (side: Side): Side => (side === 'a' ? 'b' : 'a')

export function App() {
  const [initial] = useState(() =>
    loadStored('saved looks', STORE, (text) => (JSON.parse(text) as unknown[]).map(parseScene), [] as Scene[]),
  )
  const [initialControls] = useState(() =>
    loadStored('saved MIDI controls', CONTROLS, parseControls, { buttons: [] } as Controls),
  )
  const [saved, setSaved] = useState(initial.value)
  const [error, setError] = useState([initial.error, initialControls.error].filter(Boolean).join('; ') || undefined)
  const [pair, setPair] = useState<Record<Side, Scene>>(() => ({
    a: structuredClone(LOOKS[0]),
    // B starts on the first Solid, a look of another family to fade into
    b: structuredClone(LOOKS.find((l) => l.name.startsWith('Solid')) ?? LOOKS[1]),
  }))
  const [side, setSide] = useState<Side>('a')
  const [fader, setFader] = useState(0)
  // the walk (walk.ts): its controls, its fade across, and when it last stepped and what its steps left from
  const [walk, setWalk] = useState(() => ({ ...newWalk(), on: PLAYER }))
  const [fade, setFade] = useState<Fade | null>(null)
  // when it last stepped, when the look on show came in (its fade landed), and what its steps left from
  const walked = useRef<{ last: number; landed: number; back: Back[] }>({
    last: performance.now(),
    landed: performance.now(),
    back: [],
  })
  // a hand on the fader takes it from the walk's fade
  const moveFader = useCallback((x: number | ((x: number) => number)) => {
    setFade(null)
    setFader(x)
  }, [])
  const [edge, setEdge] = useState<Edge>({ seconds: 2, stagger: 0.4, deepFirst: false })
  const scene = pair[side]
  const setScene = useCallback((fn: (s: Scene) => Scene) => setPair((p) => ({ ...p, [side]: fn(p[side]) })), [side])
  const [shown, setShown] = useState(scene)
  const [fps, setFps] = useState(0)
  const [mode, setMode] = useState<'stage' | 'edit'>('stage')
  const [hidden, setHidden] = useState(false)
  const [picked, setPicked] = useState<string>(LOOKS[0].levels[0].id)
  const [focus, setFocus] = useState<Address | null>(null)
  const [bpm, setBpm] = useState(60)
  const [running, setRunning] = useState(true)
  const [lives] = useState(() => ({ a: newLive(), b: newLive() }))
  // each side's deck: its speed, which the DJ2GO2's pitch fader and jog wheel play (deck.ts)
  const [decks] = useState(() => ({ a: newDeck(), b: newDeck() }))
  // each side's preset in play, for [ and ]
  const [presets, setPresets] = useState<Record<Side, number>>({ a: -1, b: -1 })
  const [midi, setMidi] = useState<MIDIAccess | null>(null)
  const [inputs, setInputs] = useState<string[]>([])
  const [learning, setLearning] = useState<Learning | null>(null)
  const [controls, setControls] = useState(initialControls.value)
  const [positions, setPositions] = useState<ReadonlyMap<string, number>>(new Map())
  // listening (audio.ts, listen.ts): the ear the picture hears through, where the music comes in, and the reactions
  const [ear] = useState(newEar)
  const [input, setInput] = useState<Input | null>(null)
  const [starting, setStarting] = useState(false)
  const [reacts, setReacts] = useState(() => loadStored('listen settings', REACTS, parseReacts, newReacts()).value)
  const saveReacts = useCallback((next: Reacts) => {
    localStorage.setItem(REACTS, JSON.stringify(next))
    setReacts(next)
  }, [])
  const startListening = useCallback(
    (source: Source) => {
      setStarting(true)
      setInput(null)
      listen(source, () => {
        setInput(null)
        setError('listening stopped: the sound it was hearing ended (sharing stopped, or the input went)')
      })
        .then(
          (next) => {
            Object.assign(ear, newEar())
            setInput(next)
          },
          (err: Error) => setError(`listen: ${err.message}`),
        )
        .finally(() => setStarting(false))
    },
    [ear],
  )
  // an input let go (stopped, replaced, or the app gone) stops
  useEffect(() => () => input?.stop(), [input])
  // the ear hears about a hundred times a second, on its own clock, so a kick lands where it falls whatever the
  // frame rate; it hears on while the picture is paused, so its meter does
  useEffect(() => {
    if (!input) return
    let last = performance.now()
    const t = setInterval(() => {
      const now = performance.now()
      input.analyser.getByteFrequencyData(input.bins)
      hear(ear, input.bins, input.binHz, Math.min(0.1, (now - last) / 1000))
      last = now
    }, HEAR_EVERY)
    return () => clearInterval(t)
  }, [input, ear])
  // the bpm follows the tempo heard
  useEffect(() => {
    if (!input || !reacts.follow) return
    const t = setInterval(() => {
      const heard = ear.heard.bpm
      if (heard) setBpm((b) => (Math.abs(b - heard) >= 0.5 ? heard : b))
    }, 1000)
    return () => clearInterval(t)
  }, [input, reacts.follow, ear])
  // a hand on the bpm takes it from the music
  const handBpm = (fn: (b: number) => number) => {
    setBpm(fn)
    if (reacts.follow) saveReacts({ ...reacts, follow: false })
  }

  // with SysEx where the browser allows it, which the DJ2GO2's hello needs to stop its demo chase, else without
  const connect = useCallback(
    (sysex = true) =>
      navigator
        .requestMIDIAccess({ sysex })
        .catch((err: Error) => (sysex ? navigator.requestMIDIAccess() : Promise.reject(err)))
        .then(setMidi, (err: Error) => setError(`MIDI: ${err.message}`)),
    [],
  )
  // once this browser has let the page use MIDI, connect on load without asking again
  useEffect(() => {
    if (!HAS_MIDI) return
    const query = (sysex: boolean) =>
      navigator.permissions.query({ name: 'midi', sysex } as PermissionDescriptor).then((p) => p.state === 'granted')
    query(true).then(async (sysex) => {
      if (sysex || (await query(false))) connect(sysex)
    })
  }, [connect])
  const learnMidi = useCallback(
    (target: Learning | null) => {
      if (target && !midi) connect()
      setLearning(target)
    },
    [midi, connect],
  )
  const saveControls = useCallback((next: Controls) => {
    localStorage.setItem(CONTROLS, JSON.stringify(next))
    setControls(next)
  }, [])

  // a look saved under a built-in's name takes its place in the bank
  const looks = useMemo(
    () => [
      ...LOOKS.map((l) => saved.find((s) => s.name === l.name) ?? l),
      ...saved.filter((s) => !LOOKS.some((l) => l.name === s.name)),
    ],
    [saved],
  )
  // an edit past the shader's limits is refused
  const edit = useCallback(
    (fn: (d: Scene) => void) => {
      const next = update(scene, fn)
      const why = refusal({ ...pair, [side]: next })
      if (why) return setError(why)
      setScene(() => next)
    },
    [scene, pair, side, setScene],
  )
  // a look onto a side, the one being edited unless another is given
  const load = useCallback(
    (look: Scene, presetIndex?: number, to: Side = side) => {
      const next = presetIndex === undefined ? structuredClone(look) : applyPreset(look, look.presets[presetIndex])
      const why = refusal({ ...pair, [to]: next })
      if (why) return setError(why)
      // a new look starts its modulators and glides afresh
      Object.assign(lives[to], newLive())
      setPair((p) => ({ ...p, [to]: next }))
      setPresets((p) => ({ ...p, [to]: presetIndex ?? -1 }))
      if (to !== side) return
      setPicked(next.levels[0].id)
      setFocus(null)
      setLearning(null)
    },
    [lives, pair, side],
  )
  // A and B change places, and the fader and the edge's direction flip, so the picture stays as it is
  const swap = useCallback(() => {
    ;[lives.a, lives.b] = [lives.b, lives.a]
    setPair((p) => ({ a: p.b, b: p.a }))
    setFade(null)
    setFader((x) => 1 - x)
    setEdge((e) => ({ ...e, deepFirst: !e.deepFirst }))
    setSide(other)
  }, [lives])
  const copy = useCallback(() => {
    const to = other(side)
    const why = refusal({ ...pair, [to]: scene })
    if (why) return setError(why)
    const from = lives[side]
    Object.assign(lives[to], { ...from, phases: new Map(from.phases), smooth: new Map(from.smooth), ease: new Map() })
    setPair((p) => ({ ...p, [to]: structuredClone(p[side]) }))
  }, [lives, pair, scene, side])
  // full screen shows the picture alone, and leaving it (F again, or the browser's Esc) brings the controls back;
  // the browser takes it from a key or a click only, never from MIDI
  const fullscreen = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen()
    else document.documentElement.requestFullscreen().catch((err: Error) => setError(`full screen: ${err.message}`))
  }, [])
  useEffect(() => {
    const on = () => setHidden(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])
  const toggleLoop = useCallback(() => edit((d) => (d.loop ? delete d.loop : (d.loop = { seconds: 30 }))), [edit])
  const save = useCallback(() => {
    try {
      parseScene(structuredClone(scene))
    } catch (err) {
      return setError(`not saved: ${(err as Error).message}`)
    }
    const next = [...saved.filter((s) => s.name !== scene.name), structuredClone(scene)]
    localStorage.setItem(STORE, JSON.stringify(next))
    setSaved(next)
  }, [saved, scene])

  // a focused knob that an edit took away is dropped
  const focused = focus && knobsOf(scene).some((k) => k.address === focus) ? focus : null
  // and so is a knob or macro learning a control
  const learningNow =
    learning &&
    ('knob' in learning
      ? !resolve(scene, learning.knob)
      : 'macro' in learning && !scene.macros.some((m) => m.id === learning.macro))
      ? null
      : learning

  // The walk (walk.ts), on two clocks. A step, at its pace: a turn or a reroll of the look on show, and in a fade
  // of both, each its own, blending there (a step asked for, the player's nudge, is that kind). A change of look,
  // when the look has held alone for the span: a new one rerolled onto the other side, the fader fading across to
  // it over the seconds given, the knobs following; none while a fade runs.
  const showing: Side = fader < 0.5 ? 'a' : 'b'
  const kept: Back = { pair, presets, fader: showing === 'a' ? 0 : 1, side }
  const keep = () => (walked.current.back = [...walked.current.back, kept].slice(-BACK_STEPS))
  const stepWalk = (asked?: Step) => {
    walked.current.last = performance.now()
    const r = Math.random
    const nextPair = { ...pair }
    const nextPresets = { ...presets }
    for (const on of fade ? (['a', 'b'] as const) : [showing]) {
      const home = looks.find((l) => l.name === pair[on].name)
      const { scene, preset } =
        (asked ?? kindOfStep(r)) === 'reroll' && home
          ? reroll(home, r)
          : { scene: turn(pair[on], r), preset: presets[on] }
      nextPair[on] = scene
      nextPresets[on] = preset
    }
    if (refusal(nextPair)) return
    keep()
    for (const s of ['a', 'b'] as const)
      if (nextPair[s] !== pair[s]) easeTo(lives[s], pair[s], nextPair[s], PACES[walk.pace] * GLIDE)
    setPair(nextPair)
    setPresets(nextPresets)
  }
  const changeLook = (seconds: number) => {
    walked.current.landed = performance.now()
    if (fade) return
    const r = Math.random
    const look = another(looks, pair[showing].name, r)
    if (!look) return
    const to = other(showing)
    const { scene: next, preset } = reroll(look, r)
    if (refusal({ ...pair, [to]: next })) return
    keep()
    Object.assign(lives[to], newLive())
    setPair((p) => ({ ...p, [to]: next }))
    setPresets((p) => ({ ...p, [to]: preset }))
    if (side === showing) setSide(to)
    setFade({ from: fader, to: to === 'a' ? 0 : 1, start: performance.now(), seconds })
  }
  // back: both sides as the last step found them, blending back (a look it changed comes back afresh), and the
  // fader faded back to the end that was on show
  const walkBack = () => {
    const kept = walked.current.back.at(-1)
    if (!kept) return
    walked.current.back = walked.current.back.slice(0, -1)
    walked.current.last = performance.now()
    for (const s of ['a', 'b'] as const)
      if (kept.pair[s] !== pair[s]) {
        if (kept.pair[s].name === pair[s].name) easeTo(lives[s], pair[s], kept.pair[s], PACES[walk.pace] * GLIDE)
        else Object.assign(lives[s], newLive())
      }
    setPair(kept.pair)
    setPresets(kept.presets)
    setSide(kept.side)
    const at = fade ? fadeAt(fade, performance.now()) : fader
    if (at < 0.5 !== kept.fader < 0.5)
      setFade({ from: at, to: kept.fader, start: performance.now(), seconds: SKIP_FADE })
  }
  // on, it steps at once, and the look on show holds its time from now
  const toggleWalk = () => {
    walked.current.last = 0
    walked.current.landed = performance.now()
    setWalk((w) => ({ ...w, on: !w.on }))
  }

  // what a known controller's control does by default (play.ts), on a side or else the one the knobs work on
  const act = (a: Action) => {
    const to = ('side' in a && a.side) || side
    const home = (s: Scene) => looks.find((l) => l.name === s.name)
    const on = (fn: (s: Scene) => Scene) => setPair((p) => ({ ...p, [to]: fn(p[to]) }))
    if ('nudge' in a) {
      const n = NUDGES[a.nudge]
      if (n.address) on((s) => nudge(s, n, a.clicks))
      else handBpm((b) => nudgeBpm(b, a.clicks))
    } else if ('home' in a) {
      const n = NUDGES[a.home]
      if (n.address) on((s) => homeKnob(s, home(s), n))
      else handBpm(() => BPM_HOME)
    } else if ('look' in a) {
      const i = looks.findIndex((l) => l.name === pair[to].name)
      const n = looks.length
      let next = typeof a.look === 'number' ? a.look : a.look === 'next' ? i + 1 : a.look === 'previous' ? i - 1 : i
      // a random look is never the one on show
      if (a.look === 'random') while (n > 1 && next === i) next = Math.floor(Math.random() * n)
      const look = looks[(next + n) % n]
      if (look && (typeof a.look !== 'number' || a.look < n)) load(look, undefined, to)
    } else if ('preset' in a) {
      const n = pair[to].presets.length
      const next = a.preset === 'next' ? (presets[to] + 1) % n : a.preset
      if (!n || next >= n) return
      on((s) => applyPreset(s, s.presets[next]))
      setPresets((p) => ({ ...p, [to]: next }))
    } else if ('restore' in a) {
      const look = home(pair[to])
      if (look) load(look, undefined, to)
    } else if ('jog' in a) jog(decks[to], a.jog)
    else if ('pitch' in a) decks[to].pitch = a.pitch
    else if ('touch' in a) decks[to].held = a.touch
    else if ('fader' in a) moveFader(a.fader)
    else if ('cut' in a) moveFader((f) => (f < 0.5 ? 1 : 0))
    else if ('pause' in a) setRunning((r) => !r)
    else if ('walk' in a) (a.walk === 'toggle' ? toggleWalk : a.walk === 'step' ? stepWalk : walkBack)()
    else setSide(a.knobs)
  }
  const lit = { pair, side, fader, bpm, running, walking: walk.on, looks, presets, decks }

  // the MIDI handlers read the app as it is now
  const now = useRef({
    scene,
    setScene,
    fader,
    looks,
    mode,
    controls,
    load,
    learning: learningNow,
    act,
    lit,
    running,
    walk,
    stepWalk,
    changeLook,
    fading: !!fade,
    walkBack,
    toggleWalk,
    onBeat: !!input && reacts.beat,
    onMix: !!input && reacts.mix,
  })
  useEffect(() => {
    now.current = {
      scene,
      setScene,
      fader,
      looks,
      mode,
      controls,
      load,
      learning: learningNow,
      act,
      lit,
      running,
      walk,
      stepWalk,
      changeLook,
      fading: !!fade,
      walkBack,
      toggleWalk,
      onBeat: !!input && reacts.beat,
      onMix: !!input && reacts.mix,
    }
  })
  // the walk steps at its pace while the picture runs, and the look changes once it has held its time, unless
  // the walk stays; on the beat, each waits for a kick (LATE at most). Following the mix, a breakdown calms it
  // (slower steps, the look held for the drop, CALM spans at most) and the drop brings a new look in at once.
  useEffect(() => {
    if (!walk.on) return
    let dropped = ear.lastDrop
    const t = setInterval(() => {
      const { running, walk, stepWalk, changeLook, fading, onBeat, onMix } = now.current
      if (!running) return
      const at = performance.now()
      if (onMix && ear.lastDrop !== dropped) {
        dropped = ear.lastDrop
        if (ear.time - ear.lastDrop < 1) return walk.stay || fading ? stepWalk('reroll') : changeLook(DROP_FADE)
      }
      const calm = onMix && ear.heard.breakdown
      const kicked = !onBeat || ear.time - Math.max(ear.lastOnset, ear.lastHit) < ON_BEAT
      const due = (since: number, seconds: number) =>
        at - since >= seconds * 1000 && (kicked || at - since >= seconds * 1000 + LATE)
      if (due(walked.current.last, PACES[walk.pace] * (calm ? CALM : 1))) stepWalk()
      const span = SPANS[walk.span]
      if (!walk.stay && !fading && due(walked.current.landed, span * (calm ? CALM : 1))) changeLook(span)
    }, 50)
    return () => clearInterval(t)
  }, [walk.on, ear])
  // a fade across lands: the fader is where it took it
  useEffect(() => {
    if (!fade) return
    const t = setTimeout(
      () => {
        setFader(fade.to)
        setFade(null)
        walked.current.landed = performance.now()
      },
      Math.max(0, fade.start + fade.seconds * 1000 - performance.now()),
    )
    return () => clearTimeout(t)
  }, [fade])
  useEffect(() => {
    if (!midi) return
    const at = new Map<string, number>() // each control's last position, for pickup
    return attach(
      midi,
      () => {
        const { scene, fader, looks, mode, controls, lit } = now.current
        const learned = echoes(scene, controls, fader, (t) =>
          'slot' in t ? looks[t.slot]?.name === scene.name : t.mode === mode,
        )
        return withDefaults(learned, defaultLights(lit))
      },
      {
        inputs: setInputs,
        message: (m) => {
          const { scene, setScene, fader, looks, controls, load, learning, act } = now.current
          // a known controller's control does its default, unless something learned it or something is learning
          const claimed =
            m.kind === 'note'
              ? controls.buttons.some((x) => x.channel === m.channel && x.note === m.number)
              : (controls.fader?.channel === m.channel && controls.fader.control === m.number) ||
                !!scene.midi?.some((x) => x.channel === m.channel && x.control === m.number)
          const action = !learning && !claimed ? defaultAction(m) : undefined
          if (action) return act(action)
          // a release does nothing else
          if (m.kind === 'note' && m.value === 0) return
          // a target learning takes the first control of its kind: knobs, macros and the fader a CC, triggers a note
          if (m.kind === 'note') {
            if (learning && ('slot' in learning || 'mode' in learning)) {
              now.current.learning = null
              setLearning(null)
              return saveControls({ ...controls, buttons: learnTrigger(controls.buttons, learning, m) })
            }
            const t = controls.buttons.find((x) => x.channel === m.channel && x.note === m.number)
            if (t && 'mode' in t) setMode(t.mode)
            else if (t && looks[t.slot]) load(looks[t.slot])
            return
          }
          const key = keyOf('cc', m.channel, m.number)
          const last = at.get(key)
          // an endless knob has no position of its own
          if (m.delta === undefined) at.set(key, m.value)
          const ab = controls.fader && keyOf('cc', controls.fader.channel, controls.fader.control) === key
          // only a fader's position is shown, while it waits to pick up
          if (
            (ab && controls.fader!.pickup) ||
            scene.midi?.some((x) => x.pickup && keyOf('cc', x.channel, x.control) === key)
          )
            setPositions(new Map(at))
          if (learning && 'fader' in learning) {
            now.current.learning = null
            setLearning(null)
            // a fader learns with pickup, as it cannot move to where the A/B fader is; an endless knob needs none
            const { channel, number: control } = m
            return saveControls({
              ...controls,
              fader: m.delta === undefined ? { channel, control, pickup: true } : { channel, control },
            })
          }
          if (learning && ('knob' in learning || 'macro' in learning)) {
            now.current.learning = null
            setLearning(null)
            // the A/B fader lets the control go, and a control learning a target drives it from its first move
            if (ab) saveControls({ buttons: controls.buttons })
            setScene((s) =>
              drive(
                update(s, (d) => learn(d, learning, m)),
                m,
              ),
            )
          } else if (ab) {
            if (m.delta !== undefined || !controls.fader!.pickup || takes(fader, last, m.value))
              moveFader(moveTo(fader, m))
          } else setScene((s) => drive(s, m, last))
        },
      },
    )
  }, [midi, saveControls, moveFader])

  const ctl: Ctl = {
    scene,
    live: shown,
    focus: focused,
    setFocus,
    edit,
    setKnob: (address, value) => setScene((s) => setKnob(s, address, value)),
    pick: setPicked,
    learning: learningNow,
    learn: learnMidi,
    positions,
  }

  // the chips in chain order, for the arrow keys
  const chips = useMemo(
    () => ['frame', ...allLevels(scene.levels).map(({ level }) => level.id), ...CHIPS.slice(1)],
    [scene.levels],
  )
  const pickedChip = chips.includes(picked) ? picked : 'frame'

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
      if (e.key === 'Tab') {
        e.preventDefault()
        setHidden((h) => !h)
      } else if (e.key === 'e' || e.key === 'E') setMode((m) => (m === 'stage' ? 'edit' : 'stage'))
      else if (e.key === ' ') {
        e.preventDefault()
        setRunning((r) => !r)
      } else if (/^[0-9]$/.test(e.key) && !e.metaKey && !e.ctrlKey) {
        const look = looks[(Number(e.key) + 9) % 10]
        if (look) load(look)
      } else if (e.key === '[' || e.key === ']') {
        const n = scene.presets.length
        if (!n) return
        const next = (((presets[side] + (e.key === ']' ? 1 : -1)) % n) + n) % n
        setScene((s) => applyPreset(s, s.presets[next]))
        setPresets((p) => ({ ...p, [side]: next }))
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const i = chips.indexOf(pickedChip) + (e.key === 'ArrowRight' ? 1 : -1)
        setPicked(chips[(i + chips.length) % chips.length])
      } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && focused) {
        e.preventDefault()
        const [lo, hi] = hardRange(focused)
        const step = (hi - lo) * (e.shiftKey ? 0.1 : 0.01) * (e.key === 'ArrowUp' ? 1 : -1)
        setScene((s) => setKnob(s, focused, resolve(s, focused)!.value + step))
      } else if (e.key === 's' && !e.metaKey && !e.ctrlKey) save()
      else if (e.key === 'p')
        setScene((s) => update(s, (d) => d.presets.push(capturePreset(d, `Preset ${d.presets.length + 1}`))))
      else if ((e.key === 'm' || e.key === 'M') && focused && HAS_MIDI) learnMidi({ knob: focused })
      else if (e.key === 'Escape') {
        setFocus(null)
        setLearning(null)
      } else if (e.key === 'a' || e.key === 'b') setSide(e.key)
      else if (e.key === ',' || e.key === '.')
        moveFader((x) => Math.min(1, Math.max(0, x + (e.key === '.' ? 0.05 : -0.05))))
      else if (e.key === 'x') swap()
      else if (e.key === 'f' || e.key === 'F') fullscreen()
      else if (e.key === 'l') toggleLoop()
      else if (e.key === 'r') saveReacts({ ...reacts, on: !reacts.on })
      else if (e.key === 'k') hit(ear)
      else if (e.key === 'w') now.current.toggleWalk()
      else if (e.key === 'n') now.current.stepWalk()
      else if (e.key === 'c') now.current.changeLook(SKIP_FADE)
      else if (e.key === 'z') now.current.walkBack()
      else if (e.key === 't') setWalk((w) => ({ ...w, stay: !w.stay }))
      else if (e.key === '<' || e.key === '>')
        setWalk((w) => ({ ...w, pace: Math.min(PACES.length - 1, Math.max(0, w.pace + (e.key === '>' ? 1 : -1))) }))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [
    looks,
    load,
    save,
    scene,
    presets,
    side,
    chips,
    pickedChip,
    focused,
    setScene,
    swap,
    toggleLoop,
    learnMidi,
    fullscreen,
    moveFader,
    reacts,
    saveReacts,
    ear,
  ])

  const bank = (
    <Bank
      looks={looks}
      saved={new Set(saved.map((s) => s.name))}
      onLoad={load}
      onSave={save}
      onDelete={(name) => {
        const next = saved.filter((s) => s.name !== name)
        localStorage.setItem(STORE, JSON.stringify(next))
        setSaved(next)
      }}
      onError={setError}
    />
  )

  const faderPanel = (
    <Fader
      pair={pair}
      side={side}
      fader={fader}
      edge={edge}
      onSide={setSide}
      onFader={moveFader}
      onEdge={setEdge}
      onSwap={swap}
      onCopy={copy}
      onPair={(f) => {
        const why = refusal(f)
        if (why) return setError(why)
        Object.assign(lives.a, newLive())
        Object.assign(lives.b, newLive())
        setPair({ a: f.a, b: f.b })
        moveFader(f.at)
        setEdge(f.edge)
      }}
      onError={setError}
      pickup={
        controls.fader && waiting(controls.fader, fader, positions)
          ? `MIDI fader waiting: move it to ${Math.round(fader * 100)}% to pick up`
          : undefined
      }
    />
  )

  const listenBlock = (
    <Listen
      ear={ear}
      input={input}
      starting={starting}
      reacts={reacts}
      onReacts={saveReacts}
      onListen={startListening}
      onStop={() => setInput(null)}
    />
  )

  const midiBlock = (
    <Midi
      connected={!!midi}
      inputs={inputs}
      onConnect={() => connect()}
      looks={looks}
      controls={controls}
      fader={fader}
      onControls={saveControls}
    />
  )

  if (PLAYER)
    return (
      <div className="app player">
        <Picture
          pair={pair}
          side={side}
          fader={fader}
          fade={fade}
          edge={edge}
          bpm={bpm}
          running={running}
          lives={lives}
          decks={decks}
          ear={ear}
          input={input}
          reacts={reacts}
          lite
          onLive={setShown}
          onFps={setFps}
        />
        <Player
          title={pair[fade ? (fade.to < 0.5 ? 'a' : 'b') : showing].name}
          running={running}
          pace={walk.pace}
          changing={!!fade}
          canBack={walked.current.back.length > 0}
          onBack={() => now.current.walkBack()}
          onNudge={() => now.current.stepWalk('turn')}
          onNext={() => now.current.changeLook(SKIP_FADE)}
          span={walk.span}
          onSpan={() => setWalk((w) => ({ ...w, span: (w.span + 1) % SPANS.length }))}
          onPause={() => setRunning((r) => !r)}
          onPace={() => setWalk((w) => ({ ...w, pace: (w.pace + 1) % PACES.length }))}
          onFullscreen={document.fullscreenEnabled ? fullscreen : undefined}
          listening={!!input}
          onListen={() => (input ? setInput(null) : startListening({ kind: 'device' }))}
        />
      </div>
    )
  return (
    <CtlContext.Provider value={ctl}>
      <div className={`app ${mode}${hidden ? ' hidden' : ''}`}>
        <Picture
          pair={pair}
          side={side}
          fader={fader}
          fade={fade}
          edge={edge}
          bpm={bpm}
          running={running}
          lives={lives}
          decks={decks}
          ear={ear}
          input={input}
          reacts={reacts}
          onLive={setShown}
          onFps={setFps}
          onDoubleClick={fullscreen}
        />
        <header className="bar panel">
          <span className="brand">bermuda</span>
          <span className="dim fps" title="frames drawn a second">
            {fps ? (fps < 10 ? fps.toFixed(1) : Math.round(fps)) : '–'} fps
          </span>
          <input
            className="look-title"
            value={scene.name}
            onChange={(e) => e.target.value && edit((d) => (d.name = e.target.value))}
          />
          <span className="seg">
            <button className={mode === 'stage' ? 'on' : ''} onClick={() => setMode('stage')}>
              Stage
            </button>
            <button className={mode === 'edit' ? 'on' : ''} onClick={() => setMode('edit')}>
              Edit
            </button>
          </span>
          <button className="mini" onClick={fullscreen} title="full screen, the picture alone (F, or double-click it)">
            ⛶
          </button>
          <button className="mini" onClick={() => setRunning((r) => !r)} title="space">
            {running ? '❚❚' : '▶'}
          </button>
          <span
            className="seg"
            title="the walk: at its pace it turns a knob or two or rerolls the look's preset and macros, blending there, both looks in a fade; and each look holds alone for its span, then the next fades in over the span again (W; N a step now, C a new look now, Z back)"
          >
            <button className={walk.on ? 'on' : ''} onClick={() => now.current.toggleWalk()}>
              walk
            </button>
            <button className="mini" onClick={() => now.current.stepWalk()} title="a step now (N)">
              ⤳
            </button>
            <button className="mini" onClick={() => now.current.walkBack()} title="back: undo the last step (Z)">
              ↶
            </button>
          </span>
          <select
            value={walk.pace}
            title="the walk's pace (< >)"
            onChange={(e) => setWalk((w) => ({ ...w, pace: Number(e.target.value) }))}
          >
            {PACE_NAMES.map((name, i) => (
              <option key={name} value={i}>
                {name} ({PACES[i]}s)
              </option>
            ))}
          </select>
          <select
            value={walk.span}
            title="each look's span: it holds alone this long, then the fade to the next takes as long again"
            onChange={(e) => setWalk((w) => ({ ...w, span: Number(e.target.value) }))}
          >
            {SPANS.map((s, i) => (
              <option key={s} value={i}>
                looks {span(s)}
              </option>
            ))}
          </select>
          <label className="check" title="stay: the walk keeps this look, moving only its knobs (T)">
            <input type="checkbox" checked={walk.stay} onChange={() => setWalk((w) => ({ ...w, stay: !w.stay }))} />
            stay
          </label>
          <button
            className={`mini${input && reacts.on ? ' learning' : ''}`}
            onClick={() => saveReacts({ ...reacts, on: !reacts.on })}
            title={
              input ? `listening to ${input.label}: react on or off (R)` : 'not listening: see Listen to bring music in'
            }
          >
            ♪ {input ? (reacts.on ? 'on' : 'off') : '–'}
          </button>
          <label className="num">
            <span>bpm</span>
            <input
              type="number"
              min={10}
              max={300}
              value={bpm}
              onChange={(e) => {
                const v = e.target.valueAsNumber
                if (v >= 10) handBpm(() => Math.min(300, v))
              }}
            />
          </label>
          <label
            className="check"
            title="loop: every period snapped to the loop's length, so it plays round seamlessly (L)"
          >
            <input type="checkbox" checked={!!scene.loop} onChange={toggleLoop} />
            loop
          </label>
          {scene.loop && (
            <label className="num">
              <span>loop s</span>
              <input
                type="number"
                min={0.1}
                max={3600}
                value={scene.loop.seconds}
                onKeyDown={(e) => e.stopPropagation()}
                onChange={(e) => {
                  const v = e.target.valueAsNumber
                  if (v >= 0.1 && v <= 3600) edit((d) => (d.loop = { seconds: v }))
                }}
              />
            </label>
          )}
          <span className="dim keys">
            Tab hides · F full screen · E edit · Space pause · 1-0 looks · [ ] presets · ← → chips · ↑ ↓ knob · M MIDI
            learn · S save · P preset · A B side · , . fader · X swap · L loop · W walk · N step · C new look · Z back ·
            T stay · &lt; &gt; pace · R react · K kick
          </span>
        </header>
        {error && (
          <div className="error panel" onClick={() => setError(undefined)}>
            {error} <span className="dim">(click to close)</span>
          </div>
        )}
        {mode === 'stage' ? (
          <>
            <section className="panel top">{faderPanel}</section>
            <nav className="panel left">
              <Chain picked={pickedChip} />
            </nav>
            <aside className="panel right">
              {listenBlock}
              <Modulators />
              <Macros />
              {midiBlock}
              {bank}
            </aside>
            <section className="panel bottom">
              <KnobDetail />
              <Section chip={pickedChip} />
            </section>
          </>
        ) : (
          <aside className="rack">
            <div className="panel">{faderPanel}</div>
            <div className="panel rack-chain">
              <Chain picked={pickedChip} />
            </div>
            {focused && (
              <div className="panel">
                <KnobDetail />
              </div>
            )}
            {chips.map((chip) => (
              <div
                key={chip}
                className={`panel rack-section${chip === pickedChip ? ' picked' : ''}`}
                onClick={() => setPicked(chip)}
              >
                <Section chip={chip} />
              </div>
            ))}
            <div className="panel">{listenBlock}</div>
            <div className="panel">
              <Modulators />
              <Macros />
              {midiBlock}
            </div>
            <div className="panel">{bank}</div>
          </aside>
        )}
      </div>
    </CtlContext.Provider>
  )
}

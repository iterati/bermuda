// The picture: one canvas and the renderer, drawing every animation frame. Scenes A and B each run on their own
// clock; between the fader's ends it draws the morph. It hands the edited side's live scene up a few times a
// second so the knobs can show it. While it listens, the music moves both sides (audio.ts) on top of all that.
import { useEffect, useMemo, useRef } from 'react'
import { driveOf, react, type Ear, type Reacts } from '../audio'
import type { Input } from '../listen'
import { snapLoop } from '../loop'
import { morph } from '../morph'
import { rateOf, type Deck } from '../deck'
import { advance, type Live } from '../motion'
import { createRenderer } from '../render'
import { fadeAt, type Fade } from '../walk'
import type { Edge, Scene } from '../scene'

export type Side = 'a' | 'b'
type Props = {
  pair: Record<Side, Scene>
  side: Side
  fader: number
  fade?: Fade | null // the walk's fade across, drawn in place of the fader until it lands
  edge: Edge
  bpm: number
  running: boolean
  lives: Record<Side, Live>
  decks: Record<Side, Deck> // each side's clock runs at its deck's rate
  ear: Ear // what the music sounds like, heard from input on its own clock (App)
  input: Input | null
  reacts: Reacts
  onLive: (scene: Scene) => void
  onFps: (fps: number) => void // the frames drawn a second, counted over a second or more
  onDoubleClick?: () => void
  lite?: boolean // a phone's: one sample a pixel, at most a pixel a CSS pixel
}

export function Picture(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const { pair, bpm, lives, decks } = props
  // each side as it plays, snapped to its loop
  const lite = !!props.lite
  const snapped = useMemo(() => {
    const play = (s: Scene) => (lite ? { ...snapLoop(s, bpm), post: { ...s.post, aa: 1 as const } } : snapLoop(s, bpm))
    return { a: play(pair.a), b: play(pair.b) }
  }, [pair, bpm, lite])
  const latest = useRef({ ...props, snapped })
  useEffect(() => {
    latest.current = { ...props, snapped }
  })
  useEffect(() => {
    const el = canvas.current!
    const renderer = createRenderer(el)
    const fit = new ResizeObserver(() => {
      const scale = Math.min(window.devicePixelRatio, latest.current.lite ? 1 : 1.5)
      el.width = Math.round(el.clientWidth * scale)
      el.height = Math.round(el.clientHeight * scale)
    })
    fit.observe(el)
    let frame = 0
    let last = performance.now()
    let since = last
    let counted = 0
    let raf = requestAnimationFrame(function tick(now) {
      const { snapped, side, edge, bpm, running, onLive, onFps } = latest.current
      const fader = latest.current.fade ? fadeAt(latest.current.fade, now) : latest.current.fader
      counted++
      if (now - since >= 1000) {
        onFps((counted * 1000) / (now - since))
        since = now
        counted = 0
      }
      const dt = running ? Math.min(0.1, (now - last) / 1000) : 0
      last = now
      // the picture moves to what the ear last heard, while it runs
      const { input, ear, reacts } = latest.current
      const heard = input ? ear.heard : undefined
      const drive = heard ? driveOf(heard, reacts) : 1
      const a = advance(snapped.a, lives.a, dt * rateOf(decks.a, dt) * drive, bpm)
      const b = advance(snapped.b, lives.b, dt * rateOf(decks.b, dt) * drive, bpm)
      if (heard && dt > 0) {
        react(a, lives.a, heard, reacts, dt)
        react(b, lives.b, heard, reacts, dt)
      }
      if (fader <= 0) renderer.draw(a, lives.a)
      else if (fader >= 1) renderer.draw(b, lives.b)
      else {
        const { scene, toward } = morph(a, b, fader, edge, lives.b)
        renderer.draw(scene, lives.a, toward)
      }
      if (frame++ % 4 === 0) onLive(side === 'a' ? a : b)
      raf = requestAnimationFrame(tick)
    })
    return () => {
      cancelAnimationFrame(raf)
      fit.disconnect()
    }
  }, [lives, decks])
  return <canvas ref={canvas} className="picture" onDoubleClick={props.onDoubleClick} />
}

// The player, for a phone: the picture alone with the walk playing, and over it a few big buttons (back, nudge,
// next look, pause; the walk's pace, each look's span, full screen) and the look's name, which fade
// a few seconds after a touch.
import { useEffect, useState } from 'react'
import { PACE_NAMES, PACES, SPANS, span } from '../walk'

const SHOWN = 4000 // how long the controls stay after a touch, in ms

type Props = {
  title: string
  running: boolean
  pace: number
  span: number // its place in SPANS
  changing: boolean // a change of look fading across: next waits for it
  canBack: boolean
  onBack: () => void
  onNudge: () => void
  onNext: () => void
  onPause: () => void
  onPace: () => void
  onSpan: () => void
  onFullscreen?: () => void // where the browser has full screen
  listening: boolean
  onListen: () => void // the phone's microphone on or off, the picture moving to what it hears
}

export function Player(p: Props) {
  const [shown, setShown] = useState(true)
  const [touched, setTouched] = useState(0)
  useEffect(() => {
    if (!shown || !p.running) return
    const t = setTimeout(() => setShown(false), SHOWN)
    return () => clearTimeout(t)
  }, [shown, touched, p.running])
  // a touch shows the controls, and a button's touch keeps them a while longer
  const poke = () => {
    setShown(true)
    setTouched((n) => n + 1)
  }
  const button = (label: string, title: string, on: () => void, disabled = false) => (
    <button
      aria-label={title}
      title={title}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation()
        poke()
        on()
      }}
    >
      {label}
    </button>
  )
  return (
    <div className={`player-over${shown ? ' shown' : ''}`} onClick={poke}>
      <div className="player-title">{p.title}</div>
      <div className="player-buttons">
        {button('↶', 'back', p.onBack, !p.canBack)}
        {button('✦', 'nudge', p.onNudge)}
        {button('⏭', 'next look', p.onNext, p.changing)}
        {button(p.running ? '❚❚' : '▶', p.running ? 'pause' : 'play', p.onPause)}
      </div>
      <div className="player-extra">
        {button(`${PACE_NAMES[p.pace]} · ${PACES[p.pace]}s`, "the walk's pace", p.onPace)}
        {button(`looks ${span(SPANS[p.span])}`, "each look's span: alone this long, then fading as long", p.onSpan)}
        {button(p.listening ? '♪ on' : '♪', p.listening ? 'stop listening' : 'listen: move to the music', p.onListen)}
        {p.onFullscreen && button('⛶', 'full screen', p.onFullscreen)}
      </div>
    </div>
  )
}
